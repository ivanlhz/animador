import { describe, expect, it } from 'vitest';
import { RivReader, RivWriter, rgbaToArgb } from './binary';

const bytesOf = (write: (w: RivWriter) => void) => {
  const writer = new RivWriter();
  write(writer);
  return [...writer.toBytes()];
};

describe('RivWriter / RivReader', () => {
  it('varuint LEB128 con los ejemplos de la especificación', () => {
    expect(bytesOf((w) => w.varuint(0))).toEqual([0]);
    expect(bytesOf((w) => w.varuint(127))).toEqual([0x7f]);
    expect(bytesOf((w) => w.varuint(128))).toEqual([0x80, 0x01]);
    expect(bytesOf((w) => w.varuint(624485))).toEqual([0xe5, 0x8e, 0x26]);
  });

  it('varuint ida y vuelta, incluidos valores de más de 32 bits', () => {
    const values = [0, 1, 127, 128, 300, 16383, 16384, 2 ** 31, 2 ** 32 + 5, Number.MAX_SAFE_INTEGER];
    const writer = new RivWriter();
    values.forEach((v) => writer.varuint(v));
    const reader = new RivReader(writer.toBytes());
    expect(values.map(() => reader.varuint())).toEqual(values);
    expect(reader.atEnd).toBe(true);
  });

  it('varuint rechaza negativos y decimales', () => {
    expect(() => new RivWriter().varuint(-1)).toThrow(RangeError);
    expect(() => new RivWriter().varuint(1.5)).toThrow(RangeError);
  });

  it('int en zigzag', () => {
    expect(bytesOf((w) => w.int(0))).toEqual([0]);
    expect(bytesOf((w) => w.int(-1))).toEqual([1]);
    expect(bytesOf((w) => w.int(1))).toEqual([2]);
    const values = [0, -1, 1, -64, 64, 2 ** 31 - 1, -(2 ** 31)];
    const writer = new RivWriter();
    values.forEach((v) => writer.int(v));
    const reader = new RivReader(writer.toBytes());
    expect(values.map(() => reader.int())).toEqual(values);
  });

  it('float32 little endian', () => {
    expect(bytesOf((w) => w.float32(1))).toEqual([0x00, 0x00, 0x80, 0x3f]);
    const values = [0, -2.5, 100.25, Math.fround(0.1), 1e-30];
    const writer = new RivWriter();
    values.forEach((v) => writer.float32(v));
    const reader = new RivReader(writer.toBytes());
    expect(values.map(() => reader.float32())).toEqual(values.map(Math.fround));
  });

  it('string con longitud varuint y UTF-8', () => {
    expect(bytesOf((w) => w.string('RIVE'))).toEqual([4, 0x52, 0x49, 0x56, 0x45]);
    const values = ['', 'Idle', 'Corazón ñ ✓', 'x'.repeat(200)];
    const writer = new RivWriter();
    values.forEach((v) => writer.string(v));
    const reader = new RivReader(writer.toBytes());
    expect(values.map(() => reader.string())).toEqual(values);
  });

  it('color uint32 0xAARRGGBB little endian', () => {
    expect(bytesOf((w) => w.color(0xff747474))).toEqual([0x74, 0x74, 0x74, 0xff]);
    const writer = new RivWriter();
    writer.color(0x80ff0000);
    expect(new RivReader(writer.toBytes()).color()).toBe(0x80ff0000);
  });

  it('bytes y bool', () => {
    const writer = new RivWriter();
    writer.bytes(new Uint8Array([1, 2, 3]));
    writer.bool(true);
    writer.bool(false);
    expect([...writer.toBytes()]).toEqual([3, 1, 2, 3, 1, 0]);
    const reader = new RivReader(writer.toBytes());
    expect([...reader.bytes()]).toEqual([1, 2, 3]);
    expect([reader.bool(), reader.bool()]).toEqual([true, false]);
  });

  it('crece más allá del búfer inicial', () => {
    const writer = new RivWriter();
    for (let i = 0; i < 1000; i++) writer.float32(i);
    const reader = new RivReader(writer.toBytes());
    for (let i = 0; i < 1000; i++) expect(reader.float32()).toBe(i);
  });

  it('el lector falla al pasarse del final', () => {
    expect(() => new RivReader(new Uint8Array([0x80])).varuint()).toThrow(RangeError);
    expect(() => new RivReader(new Uint8Array([5, 1])).bytes()).toThrow(RangeError);
  });
});

describe('rgbaToArgb', () => {
  it('convierte 0..1 a ARGB de 8 bits', () => {
    expect(rgbaToArgb([1, 0, 0, 1])).toBe(0xffff0000);
    expect(rgbaToArgb([0, 0, 1, 0.5])).toBe(0x800000ff);
    expect(rgbaToArgb([2, -1, 0.5, 0])).toBe(0x00ff0080);
  });
});
