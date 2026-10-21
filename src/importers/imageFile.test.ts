import { describe, expect, it } from 'vitest';
import { readImageInfo } from './imageFile';
import { makePng, makeTestPng } from './testing/pngFixture';

describe('readImageInfo', () => {
  it('lee el tamaño de un PNG con transparencia', () => {
    expect(readImageInfo(makeTestPng(48, 40))).toEqual({ format: 'png', width: 48, height: 40 });
    expect(readImageInfo(makePng(1, 300, () => [0, 0, 0, 0]))).toEqual({ format: 'png', width: 1, height: 300 });
  });

  it('lee el tamaño de un JPEG por su marcador SOF, saltando otros segmentos', () => {
    const jpeg = new Uint8Array([
      0xff, 0xd8, // SOI
      0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, // APP0 de 4 bytes de longitud
      0xff, 0xc4, 0x00, 0x03, 0x00, // DHT: no es un SOF aunque esté en el rango C0..CF
      0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x40, 0x00, 0x90, 0x01, 0x01, 0x11, 0x00, // SOF0: 8 bits, alto 64, ancho 144
    ]);
    expect(readImageInfo(jpeg)).toEqual({ format: 'jpeg', width: 144, height: 64 });
  });

  it('lee el tamaño de los tres tipos de WebP (VP8X, VP8L y VP8)', () => {
    const riff = (chunk: string, body: number[]) => new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, ...[...chunk].map((c) => c.charCodeAt(0)), 0, 0, 0, 0, ...body, 0, 0, 0, 0, 0, 0, 0, 0]);
    // VP8X: flags (4 bytes), ancho-1 y alto-1 en 24 bits little endian.
    expect(readImageInfo(riff('VP8X', [0, 0, 0, 0, 99, 0, 0, 49, 0, 0]))).toEqual({ format: 'webp', width: 100, height: 50 });
    // VP8L: firma 0x2f y 14 bits de ancho-1 y 14 de alto-1.
    const bits = (199 | (119 << 14)) >>> 0;
    expect(readImageInfo(riff('VP8L', [0x2f, bits & 255, (bits >>> 8) & 255, (bits >>> 16) & 255, (bits >>> 24) & 255]))).toEqual({ format: 'webp', width: 200, height: 120 });
    // VP8: 3 bytes de cabecera de fotograma, firma 9d 01 2a, ancho y alto en 14 bits.
    expect(readImageInfo(riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, 64, 0, 32, 0]))).toEqual({ format: 'webp', width: 64, height: 32 });
  });

  it('rechaza lo que no es una imagen con un mensaje legible', () => {
    expect(() => readImageInfo(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toThrow('PNG, JPG o WebP');
    expect(() => readImageInfo(new Uint8Array([0x89, 0x50]))).toThrow('PNG, JPG o WebP');
    expect(() => readImageInfo(makePng(0, 4, () => [0, 0, 0, 0]))).toThrow('tamaño válido');
  });
});
