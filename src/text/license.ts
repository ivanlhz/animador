// Licencia de una fuente leída de su tabla `name`: nameID 13 (descripción de la licencia) y 14 (URL).
// Una fuente es "OFL" si declara la SIL Open Font License; una que no la declara no se bloquea en ningún
// sitio, pero se avisa de que puede que su licencia no permita distribuirla (en un Lottie o un .riv).
import { isContainer } from '../model/tree';
import type { AnimDocument, Artboard, FontAsset, SceneNode } from '../model/types';
import { readTable } from './kerning';
import { resolveFont } from './fonts';

export interface FontLicense {
  /** Declara la SIL Open Font License. */
  ofl: boolean;
  description: string;
  url: string;
}

/** Señales fiables de la OFL: su nombre completo y las URL de la licencia. */
const OFL_PATTERN = /SIL Open Font License|scripts\.sil\.org\/OFL|openfontlicense\.org/i;
/** La sigla suelta solo cuenta si la frase no la niega ("not under the OFL"). */
const OFL_ACRONYM = /\bOFL\b/i;
const NEGATION = /\b(not|no|without|except)\b/i;

export function isOpenFontLicense(...texts: string[]): boolean {
  return texts.some((text) => OFL_PATTERN.test(text) || (OFL_ACRONYM.test(text) && !NEGATION.test(text)));
}

const LICENSE_DESCRIPTION = 13;
const LICENSE_URL = 14;

/** Los nameID pedidos de una tabla `name`; si hay varios idiomas, el inglés de Windows (0x409) o, si no, el primero. */
export function readNameRecords(table: DataView, wanted: readonly number[]): Map<number, string> {
  const found = new Map<number, { text: string; english: boolean }>();
  if (table.byteLength < 6) return new Map();
  const count = table.getUint16(2);
  const stringOffset = table.getUint16(4);
  for (let i = 0; i < count; i++) {
    const record = 6 + i * 12;
    if (record + 12 > table.byteLength) break;
    const platform = table.getUint16(record);
    const language = table.getUint16(record + 4);
    const id = table.getUint16(record + 6);
    if (!wanted.includes(id)) continue;
    const length = table.getUint16(record + 8);
    const start = stringOffset + table.getUint16(record + 10);
    if (start + length > table.byteLength) continue;
    let text = '';
    if (platform === 0 || platform === 3) {
      for (let k = 0; k + 1 < length; k += 2) text += String.fromCharCode(table.getUint16(start + k));
    } else {
      for (let k = 0; k < length; k++) text += String.fromCharCode(table.getUint8(start + k));
    }
    const english = platform === 3 && language === 0x409;
    const previous = found.get(id);
    if (!previous || (english && !previous.english)) found.set(id, { text: text.trim(), english });
  }
  return new Map([...found].map(([id, { text }]) => [id, text]));
}

/** Licencia a partir de la tabla `name` (null si la fuente no la tiene). */
export function licenseFromNameTable(table: DataView | null): FontLicense {
  const names = table ? readNameRecords(table, [LICENSE_DESCRIPTION, LICENSE_URL]) : new Map<number, string>();
  const description = names.get(LICENSE_DESCRIPTION) ?? '';
  const url = names.get(LICENSE_URL) ?? '';
  return { ofl: isOpenFontLicense(description, url), description, url };
}

/** Licencia de un archivo de fuente completo (.ttf, .otf o .woff). */
export function fontLicense(buffer: ArrayBuffer): FontLicense {
  return licenseFromNameTable(readTable(buffer, 'name'));
}

// ---- avisos al distribuir ----

const assetLicenses = new Map<string, { size: number; license: FontLicense }>();

function assetLicense(asset: FontAsset): FontLicense {
  const cached = assetLicenses.get(asset.id);
  if (cached && cached.size === asset.data.length) return cached.license;
  let license: FontLicense = { ofl: false, description: '', url: '' };
  try {
    const binary = atob(asset.data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    license = fontLicense(bytes.buffer);
  } catch {
    // Una fuente ilegible tampoco declara licencia.
  }
  assetLicenses.set(asset.id, { size: asset.data.length, license });
  return license;
}

/**
 * Avisos de las fuentes embebidas en el documento que usan los textos de esos artboards y no declaran la OFL:
 * su licencia puede no permitir distribuirlas dentro de lo exportado. No bloquean nada.
 */
export function licenseWarnings(document: AnimDocument, artboards: readonly Artboard[], target: string): string[] {
  const assets = new Map((document.fonts ?? []).map((asset) => [`asset:${asset.id}`, asset]));
  if (assets.size === 0) return [];
  const used = new Map<string, FontAsset>();
  const visit = (nodes: SceneNode[]) => {
    for (const node of nodes) {
      if (isContainer(node)) visit(node.children);
      else if (node.type === 'shape' && node.geometry.kind === 'text') {
        const asset = assets.get(resolveFont(node.geometry.fontFamily, node.geometry.fontWeight).key);
        if (asset) used.set(asset.id, asset);
      }
    }
  };
  for (const artboard of artboards) visit(artboard.children);
  return [...used.values()].filter((asset) => !assetLicense(asset).ofl).map((asset) => nonOflWarning(`${asset.family} ${asset.weight}`, target));
}

export function nonOflWarning(font: string, target = 'el archivo'): string {
  return `La fuente ${font} no declara la licencia SIL OFL: puede que su licencia no permita distribuirla dentro de ${target}.`;
}
