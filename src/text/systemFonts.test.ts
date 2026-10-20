// La Local Font Access API (window.queryLocalFonts) pide un permiso real al usuario y no se puede ejercitar
// en un navegador sin interfaz: aquí se simula con un mock que devuelve FontData construidos con las fuentes
// del repositorio y con fuentes sintéticas. Lo que se prueba es nuestro código: licencia, agrupación, caché y lecturas parciales.
import { beforeEach, describe, expect, it } from 'vitest';
import { toSfnt } from '../export/riv/font';
import { bundledFontBytes } from './fonts';
import { loadSystemFace, readFaceInfo, scanSystemFonts, systemFonts, systemFontsMessage, type LocalFontData } from './systemFonts';
import { relicensed, syntheticFont } from './testing/syntheticFont';

interface Reads {
  blobCalls: number;
  sliced: number;
}

function fontData(bytes: Uint8Array, family: string, style: string, postscriptName: string, reads: Reads = { blobCalls: 0, sliced: 0 }): LocalFontData & { reads: Reads; size: number } {
  const blob = {
    size: bytes.length,
    slice: (start: number, end: number) => {
      const part = bytes.slice(start, end);
      reads.sliced += part.length;
      return { arrayBuffer: async () => part.buffer.slice(part.byteOffset, part.byteOffset + part.byteLength) };
    },
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  };
  return {
    family,
    fullName: `${family} ${style}`,
    postscriptName,
    style,
    reads,
    size: bytes.length,
    blob: async () => {
      reads.blobCalls++;
      return blob as unknown as Blob;
    },
  };
}

const interRegular = toSfnt(bundledFontBytes('inter-latin-400-normal.woff'));
const interBold = toSfnt(bundledFontBytes('inter-latin-700-normal.woff'));
const grotesk = toSfnt(bundledFontBytes('space-grotesk-latin-500-normal.woff'));

beforeEach(() => systemFonts.reset());

describe('escaneo de fuentes del sistema (con queryLocalFonts simulada)', () => {
  it('solo quedan las OFL, agrupadas por familia y ordenadas por peso; las demás y las que no se pueden embeber se descartan', async () => {
    const fonts = [
      fontData(interBold, 'Inter', 'Bold', 'Inter-Bold'),
      fontData(interRegular, 'Inter', 'Regular', 'Inter-Regular'),
      fontData(grotesk, 'Space Grotesk', 'Medium', 'SpaceGrotesk-Medium'),
      fontData(relicensed(interRegular, 'Pagada', 'Commercial license, desktop use only'), 'Pagada', 'Regular', 'Pagada-Regular'),
      fontData(syntheticFont({ license: 'SIL Open Font License', signature: 'ttcf' }), 'Coleccion', 'Regular', 'Coleccion-Regular'),
      fontData(new Uint8Array(bundledFontBytes('inter-latin-400-normal.woff')), 'Web', 'Regular', 'Web-Regular'),
    ];
    const result = await scanSystemFonts(async () => fonts);
    expect(result.status).toBe('ready');
    if (result.status !== 'ready') return;
    expect(result.families.map((f) => f.family)).toEqual(['Inter', 'Space Grotesk']);
    expect(result.families[0].faces.map((f) => [f.postscriptName, f.weight])).toEqual([['Inter-Regular', 400], ['Inter-Bold', 700]]);
    expect(result.families[1].faces[0].weight).toBe(500);
  });

  it('lee solo el directorio de tablas, name y OS/2 de cada archivo, no el archivo entero', async () => {
    const reads: Reads = { blobCalls: 0, sliced: 0 };
    const data = fontData(interRegular, 'Inter', 'Regular', 'Inter-Regular', reads);
    const info = await readFaceInfo(data);
    expect(info).toEqual({ ofl: true, weight: 400 });
    expect(reads.sliced).toBeLessThan(data.size / 4);
  });

  it('cachea por postscriptName durante la sesión: un segundo escaneo no vuelve a leer los archivos', async () => {
    const reads: Reads = { blobCalls: 0, sliced: 0 };
    const fonts = [fontData(interRegular, 'Inter', 'Regular', 'Inter-Regular', reads), fontData(grotesk, 'Space Grotesk', 'Medium', 'SpaceGrotesk-Medium')];
    await scanSystemFonts(async () => fonts);
    expect(reads.blobCalls).toBe(1);
    await scanSystemFonts(async () => fonts);
    expect(reads.blobCalls).toBe(1);
  });

  it('con cientos de fuentes cede el hilo entre tandas y avisa del progreso', async () => {
    const fonts = Array.from({ length: 240 }, (_, i) => fontData(i % 2 ? interRegular : relicensed(interRegular, 'X', 'Commercial'), `Familia ${i % 20}`, 'Regular', `F-${i}`));
    const progress: number[] = [];
    let ticks = 0;
    const timer = setInterval(() => ticks++, 0);
    const result = await scanSystemFonts(async () => fonts, (done) => progress.push(done));
    clearInterval(timer);
    expect(result.status === 'ready' && result.families.length).toBe(10);
    expect(progress.length).toBeGreaterThan(20);
    expect(progress.at(-1)).toBe(240);
    // Mientras escaneaba, el bucle de eventos siguió girando (la interfaz no se bloquea).
    expect(ticks).toBeGreaterThan(0);
  });

  it('sin la API, con el permiso denegado o por política: mensaje claro que remite a Assets > Load font…', async () => {
    const unsupported = await scanSystemFonts(undefined);
    expect(unsupported.status).toBe('unsupported');
    expect(systemFontsMessage(unsupported)).toContain('Assets > Load font…');
    for (const name of ['NotAllowedError', 'SecurityError']) {
      const denied = await scanSystemFonts(async () => {
        throw Object.assign(new Error('denegado'), { name });
      });
      expect(denied.status).toBe('denied');
      expect(systemFontsMessage(denied)).toContain('Assets > Load font…');
    }
  });

  it('sin fuentes OFL en el sistema lo dice y remite a Load font…', async () => {
    const result = await scanSystemFonts(async () => [fontData(relicensed(interRegular, 'Pagada', 'Commercial'), 'Pagada', 'Regular', 'P')]);
    expect(result.status).toBe('ready');
    expect(systemFontsMessage(result)).toContain('No hay fuentes con licencia OFL');
  });

  it('el estado de la sesión pasa por scanning y acaba en ready; los bytes de una cara se leen al elegirla', async () => {
    const data = fontData(interRegular, 'Inter', 'Regular', 'Inter-Regular');
    const states: string[] = [];
    const unsubscribe = systemFonts.subscribe(() => states.push(systemFonts.getState().status));
    const result = await systemFonts.scan(async () => [data]);
    unsubscribe();
    expect(states[0]).toBe('scanning');
    expect(states.at(-1)).toBe('ready');
    if (result.status !== 'ready') throw new Error('debería haber fuentes');
    const bytes = await loadSystemFace(result.families[0].faces[0]);
    expect(bytes.byteLength).toBe(interRegular.length);
  });
});

describe('lectura de una fuente que falla', () => {
  it('un error de lectura no se cachea: el siguiente intento la vuelve a leer', async () => {
    const good = fontData(interRegular, 'Reintento', 'Regular', 'Reintento-Regular');
    let failures = 1;
    const flaky: LocalFontData = {
      ...good,
      blob: async () => {
        if (failures-- > 0) throw new Error('lectura interrumpida');
        return good.blob();
      },
    };
    expect(await readFaceInfo(flaky)).toBeNull();
    expect(await readFaceInfo(flaky)).not.toBeNull();
  });
});
