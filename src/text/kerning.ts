// Kerning de pares leído del GPOS de la fuente: lookups PairPos (tipo 2), también
// dentro de Extension (tipo 9), en formato 1 (pares de glifos) y 2 (por clases).
// opentype.js 2.0.0 no lee las Extension, que es como Inter guarda todo su kerning,
// así que se lee aquí directamente de los bytes de la tabla.
import inflate from 'tiny-inflate';

const tag = (view: DataView, offset: number) => String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));

/** Bytes de una tabla de un .ttf, .otf o .woff (las del .woff van con zlib). */
export function readTable(buffer: ArrayBuffer, name: string): DataView | null {
  const view = new DataView(buffer);
  if (buffer.byteLength < 12) return null;
  const woff = tag(view, 0) === 'wOFF';
  const numTables = view.getUint16(woff ? 12 : 4);
  const recordSize = woff ? 20 : 16;
  for (let i = 0; i < numTables; i++) {
    const record = (woff ? 44 : 12) + i * recordSize;
    if (tag(view, record) !== name) continue;
    if (!woff) return new DataView(buffer, view.getUint32(record + 8), view.getUint32(record + 12));
    const offset = view.getUint32(record + 4);
    const compressed = view.getUint32(record + 8);
    const original = view.getUint32(record + 12);
    if (compressed === original) return new DataView(buffer, offset, original);
    // zlib: 2 bytes de cabecera antes del deflate.
    const data = inflate(new Uint8Array(buffer, offset + 2, compressed - 2), new Uint8Array(original));
    return new DataView(data.buffer, data.byteOffset, original);
  }
  return null;
}

/** Posición del glifo en una Coverage, o -1. */
function coverageIndex(view: DataView, offset: number, glyph: number): number {
  const format = view.getUint16(offset);
  const count = view.getUint16(offset + 2);
  if (format === 1) {
    let low = 0;
    let high = count - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      const value = view.getUint16(offset + 4 + mid * 2);
      if (value === glyph) return mid;
      if (value < glyph) low = mid + 1;
      else high = mid - 1;
    }
    return -1;
  }
  for (let i = 0; i < count; i++) {
    const range = offset + 4 + i * 6;
    const start = view.getUint16(range);
    if (glyph >= start && glyph <= view.getUint16(range + 2)) return view.getUint16(range + 4) + glyph - start;
  }
  return -1;
}

function classOf(view: DataView, offset: number, glyph: number): number {
  const format = view.getUint16(offset);
  if (format === 1) {
    const start = view.getUint16(offset + 2);
    const count = view.getUint16(offset + 4);
    return glyph >= start && glyph < start + count ? view.getUint16(offset + 6 + (glyph - start) * 2) : 0;
  }
  const count = view.getUint16(offset + 2);
  for (let i = 0; i < count; i++) {
    const range = offset + 4 + i * 6;
    if (glyph >= view.getUint16(range) && glyph <= view.getUint16(range + 2)) return view.getUint16(range + 4);
  }
  return 0;
}

const bits = (value: number) => {
  let count = 0;
  for (let v = value; v; v >>= 1) count += v & 1;
  return count;
};

/** XAdvance (bit 0x0004) del ValueRecord en `offset`, o 0 si el formato no lo trae. */
function xAdvance(view: DataView, offset: number, valueFormat: number): number {
  return valueFormat & 0x0004 ? view.getInt16(offset + bits(valueFormat & 0x0003) * 2) : 0;
}

/** Ajuste del subtable PairPos para el par, o null si el subtable no lo cubre. */
function pairAdjustment(view: DataView, offset: number, left: number, right: number): number | null {
  const format = view.getUint16(offset);
  const covered = coverageIndex(view, offset + view.getUint16(offset + 2), left);
  if (covered < 0) return null;
  const format1 = view.getUint16(offset + 4);
  const format2 = view.getUint16(offset + 6);
  const size1 = bits(format1) * 2;
  const size2 = bits(format2) * 2;
  if (format === 1) {
    const set = offset + view.getUint16(offset + 10 + covered * 2);
    const count = view.getUint16(set);
    for (let i = 0; i < count; i++) {
      const record = set + 2 + i * (2 + size1 + size2);
      if (view.getUint16(record) === right) return xAdvance(view, record + 2, format1);
    }
    return null;
  }
  const class1 = classOf(view, offset + view.getUint16(offset + 8), left);
  const class2 = classOf(view, offset + view.getUint16(offset + 10), right);
  const class2Count = view.getUint16(offset + 14);
  return xAdvance(view, offset + 16 + (class1 * class2Count + class2) * (size1 + size2), format1);
}

/** Subtables PairPos de los lookups de la feature kern, en el orden de la lista de lookups. */
function kernSubtables(gpos: DataView): number[][] {
  const featureList = gpos.getUint16(6);
  const lookupList = gpos.getUint16(8);
  const indexes = new Set<number>();
  const featureCount = gpos.getUint16(featureList);
  for (let i = 0; i < featureCount; i++) {
    const record = featureList + 2 + i * 6;
    if (tag(gpos, record) !== 'kern') continue;
    const feature = featureList + gpos.getUint16(record + 4);
    const count = gpos.getUint16(feature + 2);
    for (let j = 0; j < count; j++) indexes.add(gpos.getUint16(feature + 4 + j * 2));
  }
  return [...indexes]
    .sort((a, b) => a - b)
    .map((index) => {
      const lookup = lookupList + gpos.getUint16(lookupList + 2 + index * 2);
      const type = gpos.getUint16(lookup);
      const count = gpos.getUint16(lookup + 4);
      const subtables: number[] = [];
      for (let i = 0; i < count; i++) {
        const subtable = lookup + gpos.getUint16(lookup + 6 + i * 2);
        if (type === 2) subtables.push(subtable);
        else if (type === 9 && gpos.getUint16(subtable + 2) === 2) subtables.push(subtable + gpos.getUint32(subtable + 4));
      }
      return subtables;
    })
    .filter((subtables) => subtables.length > 0);
}

/**
 * Kerning por pares de índices de glifo, en unidades de la fuente. null si la fuente
 * no tiene kerning GPOS legible (se usa entonces el de opentype.js, tabla kern).
 */
export function gposKerning(buffer: ArrayBuffer): ((left: number, right: number) => number) | null {
  let gpos: DataView | null;
  let lookups: number[][];
  try {
    gpos = readTable(buffer, 'GPOS');
    lookups = gpos ? kernSubtables(gpos) : [];
  } catch {
    return null;
  }
  if (!gpos || lookups.length === 0) return null;
  const table = gpos;
  const cache = new Map<number, number>();
  return (left, right) => {
    const key = left * 65536 + right;
    let value = cache.get(key);
    if (value === undefined) {
      value = 0;
      try {
        for (const subtables of lookups) {
          for (const subtable of subtables) {
            const adjustment = pairAdjustment(table, subtable, left, right);
            if (adjustment !== null) {
              value += adjustment;
              break;
            }
          }
        }
      } catch {
        // Una tabla mal formada no rompe el layout: ese par queda sin kerning.
        value = 0;
      }
      cache.set(key, value);
    }
    return value;
  };
}
