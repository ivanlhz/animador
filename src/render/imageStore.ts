// Bitmaps decodificados de los assets del documento. El Stage y el Preview pintan de forma síncrona,
// así que cada asset se decodifica una vez (en cuanto aparece en el documento) y se guarda aquí con
// una máscara de los píxeles opacos, que usa el hit-test de las imágenes. Mientras no está listo, la
// imagen no se pinta; si el asset está dañado, se pinta un marcador (isImageDamaged).
import { IMAGE_ALPHA_HIT } from '../geometry/hitTest';
import { IMAGE_MIME, imageDamageMessage, inspectImageAsset, markImageDamaged } from '../importers/imageFile';
import { base64ToBytes } from '../text/fonts';
import type { ImageAsset } from '../model/types';

export interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  /**
   * Un bit por píxel (por filas desde la esquina superior izquierda, el bit bajo primero): 1 si su alfa llega a
   * IMAGE_ALPHA_HIT. Es todo lo que necesita el hit-test, a 1/8 de lo que ocupa un byte de alfa por píxel
   * (2 MB en vez de 16 MB para 4096 × 4096) y con exactamente el mismo resultado.
   */
  solid: Uint8Array;
}

const decoded = new Map<string, DecodedImage>();
const pending = new Map<string, Promise<void>>();
/** Los assets que el store conoce (los del documento abierto). Un trabajo que termina para uno que ya no está se descarta. */
const known = new Map<string, ImageAsset>();
const listeners = new Set<() => void>();
const errorListeners = new Set<(message: string) => void>();

/** Se avisa cuando un asset termina de decodificarse o se descubre dañado (para repintar). */
export function subscribeImages(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Se avisa, una sola vez por asset, de que el navegador no ha podido decodificar uno cuya cabecera parecía buena. */
export function subscribeImageErrors(listener: (message: string) => void): () => void {
  errorListeners.add(listener);
  return () => errorListeners.delete(listener);
}

export function getDecodedImage(assetId: string): DecodedImage | undefined {
  return decoded.get(assetId);
}

/** ¿Está dañado el asset (contenido ilegible, formato o tamaño que no cuadran, decodificación fallida)? El renderer pinta un marcador. */
export function isImageDamaged(assetId: string): boolean {
  const asset = known.get(assetId);
  return asset !== undefined && inspectImageAsset(asset) !== null;
}

/** Registra un bitmap ya decodificado (los tests y los checks no tienen siempre decodificador). */
export function registerDecodedImage(assetId: string, image: DecodedImage): void {
  decoded.set(assetId, image);
}

/** Un ImageBitmap guarda los píxeles decodificados fuera del heap de JS: hay que cerrarlo para devolverlos. */
const closeImage = (image: DecodedImage) => (image.source as { close?: () => void }).close?.();

/** Un asset deja el documento: se cierra su bitmap y se olvida. */
export function releaseDecodedImage(assetId: string): void {
  const image = decoded.get(assetId);
  if (image) closeImage(image);
  decoded.delete(assetId);
  known.delete(assetId);
  pending.delete(assetId);
}

/** Se cambia de documento (New, Open): nada de lo decodificado para el anterior se queda en memoria. */
export function forgetDecodedImages(): void {
  decoded.forEach(closeImage);
  decoded.clear();
  pending.clear();
  known.clear();
}

/** Ceder el hilo principal entre trozos para que la interfaz siga respondiendo mientras se lee un bitmap grande. */
const yieldToMain = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
/** Píxeles por trozo: ~4 MB de RGBA, unos pocos milisegundos de hilo principal cada uno. */
const BAND_PIXELS = 1 << 20;

/**
 * Máscara de los píxeles opacos, leída por franjas de filas: un canvas de una franja en vez de uno del tamaño de la
 * imagen (un getImageData de 4096 × 4096 son 64 MB y ~400 ms seguidos de hilo bloqueado).
 */
async function solidMaskOf(source: ImageBitmap): Promise<Uint8Array> {
  const { width, height } = source;
  const rows = Math.min(height, Math.max(1, Math.floor(BAND_PIXELS / width)));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = rows;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.globalCompositeOperation = 'copy';
  const solid = new Uint8Array(Math.ceil((width * height) / 8));
  for (let top = 0; top < height; top += rows) {
    const band = Math.min(rows, height - top);
    context.drawImage(source, 0, top, width, band, 0, 0, width, band);
    const rgba = context.getImageData(0, 0, width, band).data;
    let pixel = top * width;
    for (let i = 3; i < rgba.length; i += 4, pixel++) {
      if (rgba[i] >= IMAGE_ALPHA_HIT) solid[pixel >> 3] |= 1 << (pixel & 7);
    }
    if (top + band < height) await yieldToMain();
  }
  return solid;
}

async function decode(asset: ImageAsset): Promise<void> {
  if (typeof createImageBitmap !== 'function') return;
  let source: ImageBitmap | undefined;
  try {
    // Sin conversión de perfil de color ni giro por EXIF: Rive tampoco los aplica, y así los píxeles y el tamaño coinciden con lo que lee readImageInfo.
    source = await createImageBitmap(new Blob([base64ToBytes(asset.data)], { type: IMAGE_MIME[asset.format] }), { colorSpaceConversion: 'none', imageOrientation: 'none' });
    const image: DecodedImage = { source, width: source.width, height: source.height, solid: await solidMaskOf(source) };
    // Quitar el asset y deshacer mientras se decodifica lanza una segunda decodificación del mismo asset: la que llega
    // después no sustituye a la ya guardada (el renderer puede estar usándola), se cierra.
    if (known.get(asset.id) !== asset || decoded.has(asset.id)) {
      source.close();
      return;
    }
    decoded.set(asset.id, image);
  } catch {
    source?.close();
    if (known.get(asset.id) !== asset) return;
    const reason = 'el navegador no ha podido decodificarla (el archivo está truncado o corrupto)';
    markImageDamaged(asset, reason);
    errorListeners.forEach((listener) => listener(`${imageDamageMessage(asset, reason)}. Se ve como un marcador; quítala de Assets o impórtala otra vez.`));
  }
  listeners.forEach((listener) => listener());
}

/** Empieza a decodificar los assets que aún no lo están. Devuelve cuando todos han terminado. */
export function syncImages(assets: readonly ImageAsset[] | undefined): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const asset of assets ?? []) {
    known.set(asset.id, asset);
    // Un asset dañado no se decodifica (ni se reintenta): se pinta como marcador.
    if (decoded.has(asset.id) || inspectImageAsset(asset) !== null) continue;
    let job = pending.get(asset.id);
    if (!job) {
      const started: Promise<void> = decode(asset).finally(() => {
        if (pending.get(asset.id) === started) pending.delete(asset.id);
      });
      job = started;
      pending.set(asset.id, job);
    }
    jobs.push(job);
  }
  return Promise.all(jobs).then(() => undefined);
}
