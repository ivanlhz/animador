import { afterEach, describe, expect, it } from 'vitest';
import type { ImageAsset } from '../model/types';
import { bytesToBase64 } from '../text/fonts';
import { inspectImageAsset, readImageInfo } from './imageFile';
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

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const WHITESPACE = [' ', '\t', '\n', '\f', '\r'];

/** Uint8Array.fromBase64 según la especificación (alfabeto base64, lastChunkHandling "loose"): ignora el espacio en blanco ASCII. */
function specFromBase64(text: string): Uint8Array {
  const out: number[] = [];
  const chars = [...text].filter((c) => !WHITESPACE.includes(c));
  for (let i = 0; i < chars.length; i += 4) {
    const chunk = chars.slice(i, i + 4);
    let padding = 0;
    while (chunk.length > 0 && chunk[chunk.length - 1] === '=') {
      chunk.pop();
      padding++;
    }
    const last = i + 4 >= chars.length;
    if (chunk.some((c) => !ALPHABET.includes(c)) || padding > 2 || (padding > 0 && !last) || chunk.length < 2 || (padding > 0 && chunk.length + padding !== 4)) {
      throw new SyntaxError('base64 no válido');
    }
    const bits = chunk.reduce((acc, c) => acc * 64 + ALPHABET.indexOf(c), 0) * 64 ** (4 - chunk.length);
    for (let b = 0; b < chunk.length - 1; b++) out.push(Math.floor(bits / 256 ** (2 - b)) % 256);
  }
  return new Uint8Array(out);
}

type Native = { fromBase64?: unknown };

describe('validación del base64 de una imagen: igual con y sin decodificador nativo', () => {
  const original = (Uint8Array as unknown as Native).fromBase64;
  afterEach(() => {
    (Uint8Array as unknown as Native).fromBase64 = original;
  });

  /** PNG con bytes de cola hasta que su longitud deje `padding` signos = en el base64. */
  const pngWithPadding = (padding: number) => {
    const png = Array.from(makeTestPng(8, 8));
    while (png.length % 3 !== (3 - padding) % 3) png.push(0);
    return Uint8Array.from(png);
  };
  const assetOf = (data: string): ImageAsset => ({ id: 'a', name: 'a.png', format: 'png', width: 8, height: 8, data });
  const verdict = (data: string) => inspectImageAsset(assetOf(data));

  const valid: Record<string, string> = {
    'sin relleno': bytesToBase64(pngWithPadding(0)),
    'con un =': bytesToBase64(pngWithPadding(1)),
    'con ==': bytesToBase64(pngWithPadding(2)),
  };
  // Los bits sobrantes del último carácter no cuentan: otra letra con los mismos bits altos decodifica igual.
  const withPadding2 = valid['con =='];
  valid['bits sobrantes distintos de cero'] = withPadding2.slice(0, -3) + ALPHABET[ALPHABET.indexOf(withPadding2.at(-3)!) ^ 1] + '==';

  const good = bytesToBase64(pngWithPadding(0));
  const invalid: Record<string, string> = {
    'espacio en medio': good.slice(0, 4) + ' ' + good.slice(5) + 'A',
    'espacio que conserva la longitud múltiplo de 4': good.slice(0, 8) + ' A' + good.slice(10),
    'salto de línea': good.slice(0, 8) + '\n' + good.slice(9),
    'tabulador': good.slice(0, 8) + '\t' + good.slice(9),
    'espacio al final': good.slice(0, -1) + ' ',
    'longitud que no es múltiplo de 4': good.slice(0, -1),
    'carácter ajeno': good.slice(0, 8) + '*' + good.slice(9),
    'base64url': good.slice(0, 8) + '-' + good.slice(9),
    'tres signos =': good.slice(0, -3) + '===',
    '= en medio': good.slice(0, 8) + '=' + good.slice(9),
  };

  for (const [mode, native] of [['nativo (polyfill según la especificación)', specFromBase64], ['de reserva (regex y atob)', undefined]] as const) {
    describe(mode, () => {
      const install = () => {
        (Uint8Array as unknown as Native).fromBase64 = native;
      };
      for (const [name, data] of Object.entries(valid)) {
        it(`acepta ${name}`, () => {
          install();
          expect(verdict(data)).toBeNull();
        });
      }
      for (const [name, data] of Object.entries(invalid)) {
        it(`rechaza ${name}`, () => {
          install();
          expect(verdict(data)).toContain('base64');
        });
      }
    });
  }

  it('el polyfill de la especificación sí ignora los espacios (por eso se rechazan aparte)', () => {
    expect(specFromBase64('AA A')).toEqual(new Uint8Array([0, 0]));
  });
});
