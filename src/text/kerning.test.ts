import { describe, expect, it } from 'vitest';
import { parse } from 'opentype.js/dist/opentype.mjs';
import { bundledFontBytes } from './fonts';
import { gposKerning, readTable } from './kerning';

const kerningOf = (file: string) => {
  const bytes = bundledFontBytes(file);
  const font = parse(bytes);
  const kern = gposKerning(bytes)!;
  return { font, pair: (a: string, b: string) => kern(font.charToGlyph(a).index, font.charToGlyph(b).index) };
};

describe('kerning GPOS', () => {
  it('lee la tabla GPOS de un .woff (comprimida con zlib)', () => {
    const gpos = readTable(bundledFontBytes('inter-latin-400-normal.woff'), 'GPOS')!;
    expect(gpos.getUint16(0)).toBe(1);
  });

  it('Inter: el kerning por clases dentro de Extension (que opentype.js no lee) da AV, To, Yo y Wa negativos', () => {
    const { font, pair } = kerningOf('inter-latin-400-normal.woff');
    for (const [a, b] of [['A', 'V'], ['T', 'o'], ['Y', 'o'], ['W', 'a']]) {
      expect(pair(a, b), a + b).toBeLessThan(-50);
      expect(font.getKerningValue(font.charToGlyph(a), font.charToGlyph(b)), `${a}${b} con opentype.js`).toBe(0);
    }
    expect(pair('o', 'o')).toBe(0);
  });

  it('Space Grotesk: coincide con opentype.js donde opentype.js sí lo lee', () => {
    const { font, pair } = kerningOf('space-grotesk-latin-500-normal.woff');
    for (const [a, b] of [['A', 'V'], ['T', 'o'], ['L', 'T'], ['n', 'n']]) {
      expect(pair(a, b), a + b).toBe(font.getKerningValue(font.charToGlyph(a), font.charToGlyph(b)));
    }
  });

  it('sin tabla GPOS no hay kerning GPOS', () => {
    expect(gposKerning(new Uint8Array(64).buffer)).toBeNull();
  });
});
