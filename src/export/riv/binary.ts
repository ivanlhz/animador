// Primitivos binarios del formato .riv (little endian), como los lee
// rive-runtime en src/core/binary_reader.cpp y src/core/field_types/*.cpp.
// Ojo: la doc del formato dice que la longitud de un string es un "unsigned
// integer"; el lector real (BinaryReader::readLength) la lee como varuint.

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

export class RivWriter {
  private buffer = new Uint8Array(256);
  private view = new DataView(this.buffer.buffer);
  private length = 0;

  private reserve(bytes: number): void {
    if (this.length + bytes <= this.buffer.length) return;
    let size = this.buffer.length * 2;
    while (size < this.length + bytes) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buffer.subarray(0, this.length));
    this.buffer = next;
    this.view = new DataView(next.buffer);
  }

  byte(value: number): void {
    this.reserve(1);
    this.buffer[this.length++] = value & 0xff;
  }

  /** LEB128 sin signo. Admite enteros seguros de JS (hasta 2^53 - 1). */
  varuint(value: number): void {
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`varuint fuera de rango: ${value}`);
    let rest = value;
    do {
      let byte = rest % 128;
      rest = Math.floor(rest / 128);
      if (rest > 0) byte |= 0x80;
      this.byte(byte);
    } while (rest > 0);
  }

  /** CoreIntType: zigzag sobre varuint de 32 bits. */
  int(value: number): void {
    if (!Number.isInteger(value) || value < -(2 ** 31) || value >= 2 ** 31) throw new RangeError(`int fuera de rango: ${value}`);
    this.varuint(value >= 0 ? value * 2 : -value * 2 - 1);
  }

  bool(value: boolean): void {
    this.byte(value ? 1 : 0);
  }

  float32(value: number): void {
    this.reserve(4);
    this.view.setFloat32(this.length, value, true);
    this.length += 4;
  }

  uint32(value: number): void {
    this.reserve(4);
    this.view.setUint32(this.length, value >>> 0, true);
    this.length += 4;
  }

  /** CoreColorType: uint32 0xAARRGGBB. */
  color(argb: number): void {
    this.uint32(argb);
  }

  bytes(data: Uint8Array): void {
    this.varuint(data.length);
    this.raw(data);
  }

  string(value: string): void {
    this.bytes(textEncoder.encode(value));
  }

  raw(data: Uint8Array): void {
    this.reserve(data.length);
    this.buffer.set(data, this.length);
    this.length += data.length;
  }

  toBytes(): Uint8Array<ArrayBuffer> {
    return this.buffer.slice(0, this.length);
  }
}

export class RivReader {
  private readonly view: DataView;
  position = 0;

  constructor(private readonly data: Uint8Array) {
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }

  get atEnd(): boolean {
    return this.position >= this.data.length;
  }

  byte(): number {
    if (this.position >= this.data.length) throw new RangeError('Fin de datos');
    return this.data[this.position++];
  }

  varuint(): number {
    let value = 0;
    let scale = 1;
    for (;;) {
      const byte = this.byte();
      value += (byte & 0x7f) * scale;
      if (!Number.isSafeInteger(value)) throw new RangeError('varuint demasiado grande');
      if ((byte & 0x80) === 0) return value;
      scale *= 128;
    }
  }

  int(): number {
    const raw = this.varuint();
    return raw % 2 === 0 ? raw / 2 : -(raw + 1) / 2;
  }

  bool(): boolean {
    return this.byte() === 1;
  }

  float32(): number {
    const value = this.view.getFloat32(this.position, true);
    this.position += 4;
    return value;
  }

  uint32(): number {
    const value = this.view.getUint32(this.position, true);
    this.position += 4;
    return value;
  }

  color(): number {
    return this.uint32();
  }

  bytes(): Uint8Array {
    const length = this.varuint();
    if (this.position + length > this.data.length) throw new RangeError('Longitud fuera de los datos');
    const value = this.data.slice(this.position, this.position + length);
    this.position += length;
    return value;
  }

  string(): string {
    return textDecoder.decode(this.bytes());
  }
}

/** Rgba en 0..1 a 0xAARRGGBB, redondeando cada canal a 8 bits. */
export function rgbaToArgb([r, g, b, a]: readonly number[]): number {
  const channel = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 255);
  return ((channel(a) << 24) | (channel(r) << 16) | (channel(g) << 8) | channel(b)) >>> 0;
}
