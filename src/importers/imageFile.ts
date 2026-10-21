// Lee del propio archivo (sin decodificarlo) el formato y el tamaño de una imagen. El bitmap se
// guarda tal cual en el documento y Rive lo decodifica con sus decodificadores; aquí solo hace falta
// saber cuánto mide y de qué tipo es.
import { base64ToBytes } from '../text/fonts';
import type { ImageAsset, ImageFormat } from '../model/types';

export interface ImageInfo {
  format: ImageFormat;
  width: number;
  height: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const ascii = (bytes: Uint8Array, offset: number, length: number) => String.fromCharCode(...bytes.subarray(offset, offset + length));
const u16be = (bytes: Uint8Array, offset: number) => (bytes[offset] << 8) | bytes[offset + 1];
const u32be = (bytes: Uint8Array, offset: number) => ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
const u24le = (bytes: Uint8Array, offset: number) => bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);

function pngInfo(bytes: Uint8Array): ImageInfo | null {
  if (bytes.length < 24 || !PNG_SIGNATURE.every((b, i) => bytes[i] === b) || ascii(bytes, 12, 4) !== 'IHDR') return null;
  return { format: 'png', width: u32be(bytes, 16), height: u32be(bytes, 20) };
}

/** JPEG: el primer marcador SOFn (C0..CF salvo C4, C8 y CC) lleva alto y ancho. */
function jpegInfo(bytes: Uint8Array): ImageInfo | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = bytes[offset + 1];
    if (marker === 0xff) {
      offset++;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = u16be(bytes, offset + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return offset + 9 <= bytes.length ? { format: 'jpeg', height: u16be(bytes, offset + 5), width: u16be(bytes, offset + 7) } : null;
    }
    offset += 2 + length;
  }
  return null;
}

/** WebP: contenedor RIFF con un trozo VP8 (con pérdida), VP8L (sin pérdida) o VP8X (extendido). */
function webpInfo(bytes: Uint8Array): ImageInfo | null {
  if (bytes.length < 30 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') return null;
  const chunk = ascii(bytes, 12, 4);
  if (chunk === 'VP8X') return { format: 'webp', width: u24le(bytes, 24) + 1, height: u24le(bytes, 27) + 1 };
  if (chunk === 'VP8L') {
    const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
    return { format: 'webp', width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8 ') return { format: 'webp', width: (bytes[26] | (bytes[27] << 8)) & 0x3fff, height: (bytes[28] | (bytes[29] << 8)) & 0x3fff };
  return null;
}

export const IMAGE_MIME: Record<ImageFormat, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };

/** Formato y tamaño de un PNG, JPEG o WebP; lanza un Error legible si no lo es o está truncado. */
export function readImageInfo(bytes: Uint8Array): ImageInfo {
  const info = pngInfo(bytes) ?? jpegInfo(bytes) ?? webpInfo(bytes);
  if (!info) throw new Error('No es una imagen que animador pueda importar: usa PNG, JPG o WebP');
  if (!(info.width > 0 && info.height > 0)) throw new Error('La imagen no tiene un tamaño válido');
  return info;
}

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
/** La cabecera casi siempre cabe en los primeros 48 KB; si no (un JPEG con mucho EXIF), se decodifica entero. */
const HEADER_CHARS = 64 * 1024;

const decodeBase64 = (data: string) => new Uint8Array(base64ToBytes(data));

/** Base64 completo y sin caracteres ajenos. Con el decodificador nativo (Chrome 140+) es 4 veces más rápido que la expresión regular en un PNG de 13 MB. */
function isBase64(data: string): boolean {
  if (data.length % 4 !== 0) return false;
  const native = (Uint8Array as unknown as { fromBase64?: (text: string) => Uint8Array }).fromBase64;
  if (typeof native !== 'function') return BASE64.test(data);
  try {
    native(data);
    return true;
  } catch {
    return false;
  }
}

function headerOf(data: string): ImageInfo {
  if (data.length > HEADER_CHARS) {
    try {
      return readImageInfo(decodeBase64(data.slice(0, HEADER_CHARS)));
    } catch {
      // Cabecera más allá del primer trozo: se vuelve a leer con todo el contenido.
    }
  }
  return readImageInfo(decodeBase64(data));
}

function judge(asset: ImageAsset): string | null {
  const { data } = asset;
  if (data === '') return 'no tiene contenido';
  if (!isBase64(data)) return 'su contenido no es base64 válido (está incompleto o alterado)';
  let info: ImageInfo;
  try {
    info = headerOf(data);
  } catch (error) {
    return error instanceof Error && error.message.includes('tamaño') ? error.message.toLowerCase() : 'sus bytes no son un PNG, JPG o WebP válido (cabecera ausente o truncada)';
  }
  if (info.format !== asset.format) return `el contenido es ${info.format.toUpperCase()} pero el proyecto lo declara como ${asset.format.toUpperCase()}`;
  if (info.width !== asset.width || info.height !== asset.height) return `la cabecera dice ${info.width}×${info.height} px y el proyecto ${asset.width}×${asset.height} px`;
  return null;
}

const verdicts = new WeakMap<ImageAsset, string | null>();

/**
 * Por qué un asset no es utilizable (null si lo es): base64 válido, cabecera de PNG, JPEG o WebP legible y
 * formato y tamaño que coinciden con los del asset. Es barato (solo mira la cabecera) y el veredicto se recuerda
 * por asset, que es inmutable; también guarda lo que el Stage descubre al decodificar (markImageDamaged).
 */
export function inspectImageAsset(asset: ImageAsset): string | null {
  if (!verdicts.has(asset)) verdicts.set(asset, judge(asset));
  return verdicts.get(asset)!;
}

/** El decodificador del navegador rechazó un asset cuya cabecera parecía buena (cuerpo truncado o corrupto). */
export function markImageDamaged(asset: ImageAsset, reason: string): void {
  verdicts.set(asset, reason);
}

/** Frase para avisar al usuario: qué imagen y qué le pasa. */
export function imageDamageMessage(asset: ImageAsset, reason: string): string {
  return `La imagen "${asset.name}" está dañada: ${reason}`;
}
