// WOFF -> SFNT (.ttf/.otf). El runtime de Rive lee las fuentes con HarfBuzz, que no entiende WOFF,
// y las fuentes que trae animador son .woff: se descomprime cada tabla y se recompone el contenedor.
import inflate from 'tiny-inflate';

const tag = (bytes: Uint8Array, offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4));

/** Bytes de un .ttf u .otf. Un .ttf/.otf se devuelve tal cual; un .woff se convierte. */
export function toSfnt(buffer: ArrayBuffer): Uint8Array {
  const bytes = new Uint8Array(buffer);
  if (tag(bytes, 0) !== 'wOFF') return bytes;
  const view = new DataView(buffer);
  const flavor = view.getUint32(4);
  const numTables = view.getUint16(12);
  const records: { tag: string; checksum: number; data: Uint8Array }[] = [];
  for (let i = 0; i < numTables; i++) {
    const record = 44 + i * 20;
    const offset = view.getUint32(record + 4);
    const compressed = view.getUint32(record + 8);
    const original = view.getUint32(record + 12);
    const data = compressed === original ? bytes.slice(offset, offset + original) : inflate(bytes.subarray(offset + 2, offset + compressed), new Uint8Array(original));
    records.push({ tag: tag(bytes, record), checksum: view.getUint32(record + 16), data });
  }
  const headerSize = 12 + numTables * 16;
  const padded = (n: number) => (n + 3) & ~3;
  const total = records.reduce((sum, r) => sum + padded(r.data.length), headerSize);
  const out = new Uint8Array(total);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, flavor);
  outView.setUint16(4, numTables);
  // searchRange, entrySelector y rangeShift de la cabecera SFNT.
  let entrySelector = 0;
  while (2 ** (entrySelector + 1) <= numTables) entrySelector++;
  const searchRange = 2 ** entrySelector * 16;
  outView.setUint16(6, searchRange);
  outView.setUint16(8, entrySelector);
  outView.setUint16(10, numTables * 16 - searchRange);
  let position = headerSize;
  records.forEach((r, i) => {
    const entry = 12 + i * 16;
    for (let k = 0; k < 4; k++) out[entry + k] = r.tag.charCodeAt(k);
    outView.setUint32(entry + 4, r.checksum);
    outView.setUint32(entry + 8, position);
    outView.setUint32(entry + 12, r.data.length);
    out.set(r.data, position);
    position += padded(r.data.length);
  });
  return out;
}
