// Fuentes: las incluidas en el repositorio (OFL, en src/text/fonts) y las que el
// usuario embebe en el documento. Todo se lee con opentype.js de forma síncrona,
// así el Stage, el hit-test y el exportador miden con los mismos datos y sin red.
import { parse, type Font, type Glyph } from 'opentype.js/dist/opentype.mjs';
import type { FontAsset, FontFormat } from '../model/types';
import { gposKerning } from './kerning';

export interface FontFace {
  /** Identifica la fuente concreta en las cachés de layout. */
  key: string;
  family: string;
  weight: number;
  font: Font;
  /** Archivo de la fuente tal cual (.ttf, .otf o .woff): el exportador .riv lo embebe. */
  bytes: ArrayBuffer;
  /** Kerning del par en unidades de la fuente (GPOS, también por clases y en Extension). */
  kerning: (left: Glyph, right: Glyph) => number;
}

export interface FontFamily {
  family: string;
  weights: number[];
  /** true si viene de una fuente cargada por el usuario. */
  embedded: boolean;
}

export const DEFAULT_FONT_FAMILY = 'Inter';

// Subconjunto latino de Fontsource 5.3.0 (español completo). Van como archivos aparte
// (no en el JS): el navegador las descarga con loadBundledFonts antes del primer
// layout; en Node (Vitest, vite-node) las registra scripts/register-fonts-node.ts.
const BUNDLED_URLS = import.meta.glob<string>('./fonts/*.woff', { query: '?url', import: 'default', eager: true });

export const BUNDLED_FONTS = [
  { family: 'Inter', weight: 400, file: 'inter-latin-400-normal.woff' },
  { family: 'Inter', weight: 500, file: 'inter-latin-500-normal.woff' },
  { family: 'Inter', weight: 600, file: 'inter-latin-600-normal.woff' },
  { family: 'Inter', weight: 700, file: 'inter-latin-700-normal.woff' },
  { family: 'Space Grotesk', weight: 400, file: 'space-grotesk-latin-400-normal.woff' },
  { family: 'Space Grotesk', weight: 500, file: 'space-grotesk-latin-500-normal.woff' },
  { family: 'Space Grotesk', weight: 700, file: 'space-grotesk-latin-700-normal.woff' },
] as const;

export function bytesToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}

export function base64ToBytes(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function formatOf(buffer: ArrayBuffer): FontFormat | 'woff2' | null {
  if (buffer.byteLength < 4) return null;
  const tag = String.fromCharCode(...new Uint8Array(buffer, 0, 4));
  if (tag === 'wOFF') return 'woff';
  if (tag === 'wOF2') return 'woff2';
  if (tag === 'OTTO') return 'otf';
  if (tag === '\0\x01\0\0' || tag === 'true') return 'ttf';
  return null;
}

function englishName(font: Font, key: string): string | undefined {
  for (const platform of ['windows', 'macintosh', 'unicode'] as const) {
    const names = font.names[platform]?.[key];
    const value = names?.en ?? (names ? Object.values(names)[0] : undefined);
    if (value?.trim()) return value.trim();
  }
  return undefined;
}

function parseFont(buffer: ArrayBuffer): Font {
  const format = formatOf(buffer);
  if (format === 'woff2') throw new Error('No se puede leer la fuente: WOFF2 no está soportado, conviértela a .woff, .ttf u .otf');
  if (!format) throw new Error('No se puede leer la fuente: el archivo no es .ttf, .otf ni .woff');
  try {
    return parse(buffer);
  } catch (error) {
    throw new Error(`No se puede leer la fuente: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Nombre de peso al final de una familia "de estilo" (Inter SemiBold, Roboto Medium). */
const WEIGHT_SUFFIX = /\s+(Thin|Hairline|Extra ?Light|Ultra ?Light|Light|Regular|Book|Medium|Semi ?Bold|Demi ?Bold|Extra ?Bold|Ultra ?Bold|Bold|Black|Heavy)$/i;

/**
 * Familia, peso y formato de un archivo de fuente. Lanza un Error legible si no se puede leer.
 * Sin familia tipográfica (nameID 16), la de estilo pierde el nombre del peso para agrupar los pesos.
 */
export function readFontFile(buffer: ArrayBuffer): { family: string; weight: number; format: FontFormat } {
  const font = parseFont(buffer);
  const typographic = englishName(font, 'typographicFamily') ?? englishName(font, 'preferredFamily');
  const family = typographic ?? englishName(font, 'fontFamily')?.replace(WEIGHT_SUFFIX, '');
  if (!family) throw new Error('No se puede leer la fuente: no tiene nombre de familia');
  const weight = Math.min(900, Math.max(100, font.tables.os2?.usWeightClass ?? 400));
  return { family, weight, format: formatOf(buffer) as FontFormat };
}

// ---- registro ----

const bundledBytes = new Map<string, ArrayBuffer>();

export function registerBundledFont(file: string, bytes: ArrayBuffer): void {
  bundledBytes.set(file, bytes);
}

/** Descarga las fuentes incluidas (mismo origen, sin red externa). La app la espera antes de pintar. */
export async function loadBundledFonts(): Promise<void> {
  await Promise.all(
    BUNDLED_FONTS.filter((entry) => !bundledBytes.has(entry.file)).map(async (entry) => {
      const response = await fetch(BUNDLED_URLS[`./fonts/${entry.file}`]);
      if (!response.ok) throw new Error(`No se pudo cargar la fuente ${entry.file}: ${response.status}`);
      registerBundledFont(entry.file, await response.arrayBuffer());
    }),
  );
}

/** Bytes de una de las fuentes incluidas (por nombre de archivo), ya cargada. */
export function bundledFontBytes(file: string): ArrayBuffer {
  const bytes = bundledBytes.get(file);
  if (!bytes) throw new Error(`La fuente incluida ${file} no está cargada: falta loadBundledFonts (o registerBundledFont en Node)`);
  return bytes;
}

function createFace(key: string, family: string, weight: number, bytes: ArrayBuffer, font: Font = parse(bytes)): FontFace {
  const gpos = gposKerning(bytes);
  return { key, family, weight, font, bytes, kerning: gpos ? (left, right) => gpos(left.index, right.index) : (left, right) => font.getKerningValue(left, right) };
}

const bundledFaces = new Map<string, FontFace>();

function bundledFace(entry: (typeof BUNDLED_FONTS)[number]): FontFace {
  const key = `bundled:${entry.file}`;
  let face = bundledFaces.get(key);
  if (!face) {
    face = createFace(key, entry.family, entry.weight, bundledFontBytes(entry.file));
    bundledFaces.set(key, face);
  }
  return face;
}

/** Fuentes del documento abierto, ya leídas. Las mantiene al día syncDocumentFonts. */
let documentFaces: FontFace[] = [];
const assetCache = new Map<string, { data: string; face: FontFace }>();

/**
 * Registra las fuentes embebidas del documento (y olvida las que ya no están).
 * El store la llama en cada cambio de documento; las que no se pueden leer se ignoran.
 */
export function syncDocumentFonts(assets: readonly FontAsset[] | undefined): void {
  const faces: FontFace[] = [];
  for (const asset of assets ?? []) {
    let cached = assetCache.get(asset.id);
    if (!cached || cached.data !== asset.data) {
      try {
        const bytes = base64ToBytes(asset.data);
        cached = { data: asset.data, face: createFace(`asset:${asset.id}`, asset.family, asset.weight, bytes, parseFont(bytes)) };
      } catch {
        continue;
      }
      assetCache.set(asset.id, cached);
    }
    faces.push({ ...cached.face, family: asset.family, weight: asset.weight });
  }
  documentFaces = faces;
}

function nearest(faces: FontFace[], weight: number): FontFace {
  return faces.reduce((best, face) => (Math.abs(face.weight - weight) < Math.abs(best.weight - weight) ? face : best));
}

/**
 * Fuente para una familia y un peso: el peso más cercano entre las del documento y las
 * incluidas de esa familia (a igual distancia gana la del documento); si la familia no está, Inter.
 */
export function resolveFont(family: string, weight: number): FontFace {
  const candidates = [
    ...documentFaces.filter((face) => face.family === family),
    ...BUNDLED_FONTS.filter((entry) => entry.family === family).map(bundledFace),
  ];
  return nearest(candidates.length ? candidates : BUNDLED_FONTS.filter((entry) => entry.family === DEFAULT_FONT_FAMILY).map(bundledFace), weight);
}

/** Familias disponibles para el Inspector: las incluidas y las embebidas en el documento. */
export function fontFamilies(assets: readonly FontAsset[] | undefined): FontFamily[] {
  const families: FontFamily[] = [];
  const add = (family: string, weight: number, embedded: boolean) => {
    let entry = families.find((f) => f.family === family && f.embedded === embedded);
    if (!entry) families.push((entry = { family, weights: [], embedded }));
    if (!entry.weights.includes(weight)) entry.weights = [...entry.weights, weight].sort((a, b) => a - b);
  };
  for (const entry of BUNDLED_FONTS) add(entry.family, entry.weight, false);
  for (const asset of assets ?? []) add(asset.family, asset.weight, true);
  return families;
}
