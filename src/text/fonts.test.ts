import { afterEach, describe, expect, it } from 'vitest';
import type { FontAsset } from '../model/types';
import { CATALOG } from './catalog';
import { BUNDLED_FONTS, bundledFontBytes as fontBytes, bytesToBase64, fontFamilies, readFontFile, resolveFont, syncDocumentFonts } from './fonts';
import interLicense from './fonts/OFL-Inter.txt?raw';
import spaceGroteskLicense from './fonts/OFL-SpaceGrotesk.txt?raw';

/** Una fuente "local": un .woff incluido, como si el usuario lo cargase con otro nombre de familia en el asset. */
function asset(overrides: Partial<FontAsset> = {}): FontAsset {
  const bytes = fontBytes('space-grotesk-latin-700-normal.woff');
  return { id: 'font_local', name: 'Mi Display.woff', family: 'Mi Display', weight: 700, format: 'woff', data: bytesToBase64(bytes), ...overrides };
}

afterEach(() => syncDocumentFonts(undefined));

describe('fuentes incluidas', () => {
  it('Inter en 4 pesos y Space Grotesk en 3, con su licencia OFL al lado', () => {
    expect(BUNDLED_FONTS.map((f) => `${f.family} ${f.weight}`)).toEqual([
      'Inter 400',
      'Inter 500',
      'Inter 600',
      'Inter 700',
      'Space Grotesk 400',
      'Space Grotesk 500',
      'Space Grotesk 700',
    ]);
    for (const license of [interLicense, spaceGroteskLicense]) expect(license).toContain('SIL Open Font License, Version 1.1');
  });

  it('se leen sin red: la fuente resuelta tiene glifos y métricas', () => {
    const face = resolveFont('Inter', 400);
    expect(face.family).toBe('Inter');
    expect(face.weight).toBe(400);
    expect(face.font.unitsPerEm).toBe(2048);
    expect(face.font.charToGlyph('A').advanceWidth).toBeGreaterThan(0);
  });

  it('un peso que no existe se resuelve al más cercano y una familia desconocida cae en Inter', () => {
    expect(resolveFont('Inter', 800).weight).toBe(700);
    expect(resolveFont('Space Grotesk', 600).weight).toBe(500);
    expect(resolveFont('Space Grotesk', 300).weight).toBe(400);
    const missing = resolveFont('Comic Sans', 500);
    expect(missing.family).toBe('Inter');
    expect(missing.weight).toBe(500);
  });
});

describe('fuente local', () => {
  it('readFontFile lee familia, peso y formato del archivo', () => {
    expect(readFontFile(fontBytes('inter-latin-600-normal.woff'))).toEqual({ family: 'Inter', weight: 600, format: 'woff' });
    // Sin nameID 16 la familia de estilo es "Space Grotesk Medium": se le quita el peso.
    expect(readFontFile(fontBytes('space-grotesk-latin-500-normal.woff'))).toMatchObject({ family: 'Space Grotesk', weight: 500 });
  });

  it('un archivo que no es una fuente da un error legible', () => {
    const notAFont = new TextEncoder().encode('esto no es una fuente').buffer as ArrayBuffer;
    expect(() => readFontFile(notAFont)).toThrow('No se puede leer la fuente');
    const woff2 = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0, 0, 0, 0]).buffer;
    expect(() => readFontFile(woff2)).toThrow('WOFF2');
  });

  it('las fuentes del documento se registran, ganan a las incluidas y se olvidan al quitarlas', () => {
    expect(resolveFont('Mi Display', 700).family).toBe('Inter');
    syncDocumentFonts([asset()]);
    const face = resolveFont('Mi Display', 400);
    expect(face.family).toBe('Mi Display');
    expect(face.weight).toBe(700);
    expect(face.key).toBe('asset:font_local');
    syncDocumentFonts([]);
    expect(resolveFont('Mi Display', 700).family).toBe('Inter');
  });

  it('una fuente local de una familia incluida suma su peso sin tapar los demás', () => {
    syncDocumentFonts([asset({ id: 'font_inter', family: 'Inter', weight: 600 })]);
    expect(resolveFont('Inter', 600).key).toBe('asset:font_inter');
    expect(resolveFont('Inter', 400).key).toBe('bundled:inter-latin-400-normal.woff');
  });

  it('fontFamilies junta las incluidas, las del catálogo y las del documento con sus pesos', () => {
    const families = fontFamilies([asset(), asset({ id: 'font_b', weight: 400 })]);
    expect(families.map((f) => f.family)).toEqual(['Inter', 'Space Grotesk', ...CATALOG.map((c) => c.family), 'Mi Display']);
    expect(families[0]).toEqual({ family: 'Inter', weights: [400, 500, 600, 700], embedded: false, category: 'sans' });
    expect(families[families.length - 1]).toEqual({ family: 'Mi Display', weights: [400, 700], embedded: true });
  });
});
