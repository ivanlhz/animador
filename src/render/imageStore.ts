// Bitmaps decodificados de los assets del documento. El Stage y el Preview pintan de forma síncrona,
// así que cada asset se decodifica una vez (en cuanto aparece en el documento) y se guarda aquí con
// su canal alfa, que usa el hit-test de las imágenes. Mientras no está listo, la imagen no se pinta.
import { base64ToBytes } from '../text/fonts';
import { IMAGE_MIME } from '../importers/imageFile';
import type { ImageAsset } from '../model/types';

export interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  /** Alfa de cada píxel (0..255), por filas desde la esquina superior izquierda. */
  alpha: Uint8Array;
}

const decoded = new Map<string, DecodedImage>();
const pending = new Map<string, Promise<DecodedImage | null>>();
const listeners = new Set<() => void>();

/** Se avisa cuando un asset termina de decodificarse (para repintar). */
export function subscribeImages(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getDecodedImage(assetId: string): DecodedImage | undefined {
  return decoded.get(assetId);
}

/** Registra un bitmap ya decodificado (los tests y los checks no tienen siempre decodificador). */
export function registerDecodedImage(assetId: string, image: DecodedImage): void {
  decoded.set(assetId, image);
}

export function forgetDecodedImages(): void {
  decoded.clear();
  pending.clear();
}

function alphaOf(source: ImageBitmap): Uint8Array {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(source, 0, 0);
  const rgba = context.getImageData(0, 0, source.width, source.height).data;
  const alpha = new Uint8Array(source.width * source.height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
  return alpha;
}

async function decode(asset: ImageAsset): Promise<DecodedImage | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    const bytes = new Uint8Array(base64ToBytes(asset.data));
    // Sin conversión de perfil de color ni giro por EXIF: Rive tampoco los aplica, y así los píxeles y el tamaño coinciden con lo que lee readImageInfo.
    const source = await createImageBitmap(new Blob([bytes], { type: IMAGE_MIME[asset.format] }), { colorSpaceConversion: 'none', imageOrientation: 'none' });
    const image: DecodedImage = { source, width: source.width, height: source.height, alpha: alphaOf(source) };
    decoded.set(asset.id, image);
    listeners.forEach((listener) => listener());
    return image;
  } catch {
    return null;
  }
}

/** Empieza a decodificar los assets que aún no lo están. Devuelve cuando todos han terminado. */
export function syncImages(assets: readonly ImageAsset[] | undefined): Promise<void> {
  const jobs = (assets ?? []).filter((asset) => !decoded.has(asset.id)).map((asset) => {
    let job = pending.get(asset.id);
    if (!job) {
      job = decode(asset).finally(() => pending.delete(asset.id));
      pending.set(asset.id, job);
    }
    return job;
  });
  return Promise.all(jobs).then(() => undefined);
}
