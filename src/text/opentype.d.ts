// Tipos mínimos de opentype.js 2.0.0 (sin tipos propios): solo lo que usa src/text.
// Se importa la build ESM directamente porque el paquete no declara "exports"
// y Node resolvería la UMD, que no expone exportaciones con nombre.
declare module 'opentype.js/dist/opentype.mjs' {
  export interface PathCommand {
    type: 'M' | 'L' | 'Q' | 'C' | 'Z';
    x?: number;
    y?: number;
    x1?: number;
    y1?: number;
    x2?: number;
    y2?: number;
  }

  export interface Path {
    commands: PathCommand[];
  }

  export interface Glyph {
    index: number;
    name: string | null;
    advanceWidth?: number;
    getPath(x: number, y: number, fontSize: number): Path;
  }

  type LocalizedNames = Partial<Record<string, Record<string, string>>>;

  export interface Font {
    unitsPerEm: number;
    ascender: number;
    descender: number;
    names: Partial<Record<'windows' | 'macintosh' | 'unicode', LocalizedNames>>;
    tables: {
      os2?: { usWeightClass?: number };
      hhea?: { lineGap?: number };
    };
    charToGlyph(char: string): Glyph;
    getKerningValue(left: Glyph, right: Glyph): number;
  }

  export function parse(buffer: ArrayBuffer): Font;
}
