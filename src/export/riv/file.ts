// Codificación de un .riv a partir de una lista plana de objetos:
// cabecera "RIVE" + versión + id de fichero + tabla de contenidos, y después
// cada objeto como typeKey, pares (propertyKey, valor) y un 0 de cierre.
// La lectura (decodeRiv) existe para los tests y para inspeccionar ficheros.
import { RivReader, RivWriter } from './binary';
import { backingType, classDef, findProperty, type RivClassName, type RivField, type RivPropertyName } from './defs';

/** Versión del formato que lee rive-runtime (File::majorVersion / minorVersion en include/rive/file.hpp). */
export const RIV_MAJOR_VERSION = 7;
export const RIV_MINOR_VERSION = 0;

export type RivValue = number | string | boolean | Uint8Array;

export interface RivObject<C extends RivClassName = RivClassName> {
  type: C;
  properties: Partial<Record<RivPropertyName<C>, RivValue>>;
}

export function rivObject<C extends RivClassName>(type: C, properties: RivObject<C>['properties'] = {}): RivObject<C> {
  return { type, properties };
}

function writeValue(writer: RivWriter, field: RivField, value: RivValue, where: string): void {
  const expect = (ok: boolean) => {
    if (!ok) throw new TypeError(`${where}: valor ${String(value)} no válido para ${field}`);
  };
  switch (field) {
    case 'uint':
      expect(typeof value === 'number');
      return writer.varuint(value as number);
    case 'int':
      expect(typeof value === 'number');
      return writer.int(value as number);
    case 'bool':
      expect(typeof value === 'boolean');
      return writer.bool(value as boolean);
    case 'float':
      expect(typeof value === 'number' && Number.isFinite(value));
      return writer.float32(value as number);
    case 'color':
      expect(typeof value === 'number');
      return writer.color(value as number);
    case 'string':
      expect(typeof value === 'string');
      return writer.string(value as string);
    case 'bytes':
      expect(value instanceof Uint8Array);
      return writer.bytes(value as Uint8Array);
  }
}

export function encodeRiv(objects: RivObject[], fileId = 0): Uint8Array<ArrayBuffer> {
  const toc = new Map<number, RivField>();
  const body = new RivWriter();
  for (const object of objects) {
    body.varuint(classDef(object.type).typeKey);
    for (const [name, value] of Object.entries(object.properties) as [string, RivValue | undefined][]) {
      if (value === undefined) continue;
      const property = findProperty(object.type, name);
      body.varuint(property.key);
      writeValue(body, property.field, value, `${object.type}.${name}`);
      toc.set(property.key, property.field);
    }
    body.varuint(0);
  }

  const out = new RivWriter();
  for (const char of 'RIVE') out.byte(char.charCodeAt(0));
  out.varuint(RIV_MAJOR_VERSION);
  out.varuint(RIV_MINOR_VERSION);
  out.varuint(fileId);
  // Tabla de contenidos: claves terminadas en 0 y luego 2 bits por clave,
  // cuatro claves por uint32 (RuntimeHeader::read solo usa los 8 bits bajos).
  const keys = [...toc.keys()];
  keys.forEach((key) => out.varuint(key));
  out.varuint(0);
  for (let i = 0; i < keys.length; i += 4) {
    let word = 0;
    keys.slice(i, i + 4).forEach((key, bit) => (word |= backingType(toc.get(key)!) << (bit * 2)));
    out.uint32(word);
  }
  out.raw(body.toBytes());
  return out.toBytes();
}

export interface DecodedObject {
  typeKey: number;
  /** Valores por clave de propiedad, leídos con el tipo de respaldo de la tabla de contenidos. */
  properties: Map<number, number | string>;
}

export interface DecodedRiv {
  major: number;
  minor: number;
  fileId: number;
  toc: Map<number, number>;
  objects: DecodedObject[];
}

/** Un valor de tipo cadena: texto UTF-8 y, si son bytes binarios (una fuente, una ruta), un carácter por byte. */
function textOrBytes(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // TextDecoder('latin1') es windows-1252 y cambia los bytes 0x80..0x9f: aquí un carácter es exactamente un byte.
    return Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
  }
}

/** Lee un .riv usando solo su tabla de contenidos (no necesita conocer las clases). */
export function decodeRiv(data: Uint8Array): DecodedRiv {
  const reader = new RivReader(data);
  const fingerprint = String.fromCharCode(reader.byte(), reader.byte(), reader.byte(), reader.byte());
  if (fingerprint !== 'RIVE') throw new Error(`Cabecera desconocida: ${fingerprint}`);
  const major = reader.varuint();
  const minor = reader.varuint();
  const fileId = reader.varuint();
  const keys: number[] = [];
  for (let key = reader.varuint(); key !== 0; key = reader.varuint()) keys.push(key);
  const toc = new Map<number, number>();
  let word = 0;
  keys.forEach((key, i) => {
    if (i % 4 === 0) word = reader.uint32();
    toc.set(key, (word >> ((i % 4) * 2)) & 3);
  });
  const objects: DecodedObject[] = [];
  while (!reader.atEnd) {
    const typeKey = reader.varuint();
    const properties = new Map<number, number | string>();
    for (let key = reader.varuint(); key !== 0; key = reader.varuint()) {
      const backing = toc.get(key);
      if (backing === undefined) throw new Error(`Propiedad ${key} sin entrada en la tabla de contenidos`);
      properties.set(key, [() => reader.varuint(), () => textOrBytes(reader.bytes()), () => reader.float32(), () => reader.color()][backing]());
    }
    objects.push({ typeKey, properties });
  }
  return { major, minor, fileId, toc, objects };
}
