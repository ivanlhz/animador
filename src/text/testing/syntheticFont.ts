// Fuentes para las pruebas de licencia.
//
// syntheticFont: un .ttf mínimo con solo las tablas name y OS/2 (no se puede pintar, pero sí leer su licencia y su peso).
// relicensed: una fuente real con su tabla name sustituida, que sí se puede pintar y embeber, con la licencia que se pida.

type NameRecord = [id: number, text: string];

function nameTable(records: NameRecord[]): Uint8Array {
  const encoded = records.map(([, text]) => {
    const bytes = new Uint8Array(text.length * 2);
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < text.length; i++) view.setUint16(i * 2, text.charCodeAt(i));
    return bytes;
  });
  const name = new Uint8Array(6 + records.length * 12 + encoded.reduce((sum, bytes) => sum + bytes.length, 0));
  const view = new DataView(name.buffer);
  view.setUint16(2, records.length);
  view.setUint16(4, 6 + records.length * 12);
  let offset = 0;
  records.forEach(([id], i) => {
    const record = 6 + i * 12;
    view.setUint16(record, 3);
    view.setUint16(record + 2, 1);
    view.setUint16(record + 4, 0x409);
    view.setUint16(record + 6, id);
    view.setUint16(record + 8, encoded[i].length);
    view.setUint16(record + 10, offset);
    name.set(encoded[i], 6 + records.length * 12 + offset);
    offset += encoded[i].length;
  });
  return name;
}

function assemble(signature: string, tables: [string, Uint8Array][]): Uint8Array {
  const headerSize = 12 + tables.length * 16;
  const total = tables.reduce((sum, [, data]) => sum + ((data.length + 3) & ~3), headerSize);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) out[i] = signature.charCodeAt(i);
  view.setUint16(4, tables.length);
  let position = headerSize;
  tables.forEach(([tag, data], i) => {
    const entry = 12 + i * 16;
    for (let k = 0; k < 4; k++) out[entry + k] = tag.charCodeAt(k);
    view.setUint32(entry + 8, position);
    view.setUint32(entry + 12, data.length);
    out.set(data, position);
    position += (data.length + 3) & ~3;
  });
  return out;
}

const licenseRecords = (license?: string, licenseUrl?: string): NameRecord[] => [
  ...(license !== undefined ? ([[13, license]] as NameRecord[]) : []),
  ...(licenseUrl !== undefined ? ([[14, licenseUrl]] as NameRecord[]) : []),
];

export function syntheticFont(options: { license?: string; licenseUrl?: string; weight?: number; signature?: string } = {}): Uint8Array {
  const os2 = new Uint8Array(96);
  new DataView(os2.buffer).setUint16(4, options.weight ?? 400);
  return assemble(options.signature ?? '\0\x01\0\0', [['OS/2', os2], ['name', nameTable(licenseRecords(options.license, options.licenseUrl))]]);
}

/** Una fuente .ttf/.otf real con la tabla name cambiada: familia propia y la licencia pedida (o ninguna). */
export function relicensed(sfnt: Uint8Array, family: string, license?: string, licenseUrl?: string): Uint8Array {
  const view = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
  const count = view.getUint16(4);
  const tables: [string, Uint8Array][] = [];
  for (let i = 0; i < count; i++) {
    const record = 12 + i * 16;
    const tag = String.fromCharCode(...sfnt.subarray(record, record + 4));
    const offset = view.getUint32(record + 8);
    const length = view.getUint32(record + 12);
    tables.push([tag, tag === 'name' ? nameTable([[1, family], [2, 'Regular'], ...licenseRecords(license, licenseUrl)]) : sfnt.slice(offset, offset + length)]);
  }
  return assemble(String.fromCharCode(...sfnt.subarray(0, 4)), tables);
}
