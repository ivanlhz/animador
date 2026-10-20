import { describe, expect, it } from 'vitest';
import { pathsBounds } from '../geometry/pathOps';
import type { TextGeometry } from '../model/types';
import { resolveFont } from './fonts';
import { caretBox, createTextGeometry, indexAtPoint, layoutText, selectionBoxes, textBox, textPaths } from './layout';

const text = (overrides: Partial<TextGeometry> = {}): TextGeometry => ({ ...createTextGeometry('Hola'), fontSize: 100, ...overrides });

/** Avance de una cadena medido a mano: avances de opentype.js y kerning GPOS, sin letterSpacing. */
function measure(content: string, family = 'Inter', weight = 400, size = 100): number {
  const face = resolveFont(family, weight);
  const scale = size / face.font.unitsPerEm;
  const glyphs = Array.from(content).map((c) => face.font.charToGlyph(c));
  return glyphs.reduce((sum, glyph, i) => sum + (glyph.advanceWidth ?? 0) * scale + (i > 0 ? face.kerning(glyphs[i - 1], glyph) * scale : 0), 0);
}

describe('layoutText', () => {
  it('ancho Auto: la caja mide el avance de los glifos y una línea de interlineado de la fuente', () => {
    const layout = layoutText(text());
    const { font } = resolveFont('Inter', 400);
    const auto = ((font.ascender - font.descender) * 100) / font.unitsPerEm;
    expect(layout.width).toBeCloseTo(measure('Hola'), 6);
    expect(layout.lineHeight).toBeCloseTo(auto, 6);
    expect(layout.height).toBeCloseTo(auto, 6);
    expect(layout.lines).toHaveLength(1);
    // La línea base deja el ascendente arriba.
    expect(layout.lines[0].baseline).toBeCloseTo((font.ascender * 100) / font.unitsPerEm, 6);
  });

  it.each(['Inter', 'Space Grotesk'])('el kerning de %s cuenta: AV y To son más estrechos que sus letras sueltas', (fontFamily) => {
    for (const [a, b] of [['A', 'V'], ['T', 'o']]) {
      const together = layoutText(text({ text: a + b, fontFamily })).width;
      const apart = layoutText(text({ text: a, fontFamily })).width + layoutText(text({ text: b, fontFamily })).width;
      expect(together, a + b).toBeLessThan(apart - 1);
    }
  });

  it('varias líneas, interlineado fijo y espaciado entre letras', () => {
    const layout = layoutText(text({ text: 'Hola\nmundo', lineHeight: 140, letterSpacing: 10 }));
    expect(layout.lines.map((l) => [l.start, l.end])).toEqual([
      [0, 4],
      [5, 10],
    ]);
    expect(layout.height).toBe(280);
    expect(layout.lines[1].top).toBe(140);
    // 4 letras: 3 huecos de 10 px; el último glifo no suma espaciado.
    expect(layout.lines[0].width).toBeCloseTo(measure('Hola') + 30, 6);
    expect(layout.width).toBeCloseTo(Math.max(measure('Hola') + 30, measure('mundo') + 40), 6);
  });

  it('alineación: izquierda, centro y derecha dentro de la caja', () => {
    const content = 'Hola\nmundo entero';
    const left = layoutText(text({ text: content, align: 'left' }));
    const center = layoutText(text({ text: content, align: 'center' }));
    const right = layoutText(text({ text: content, align: 'right' }));
    const short = left.lines[0].width;
    expect(left.lines[0].x).toBe(0);
    expect(center.lines[0].x).toBeCloseTo((center.width - short) / 2, 6);
    expect(right.lines[0].x).toBeCloseTo(right.width - short, 6);
    expect(right.lines[1].x).toBeCloseTo(0, 6);
  });

  it('ancho fijo: ajusta por palabras, el espacio del corte no cuenta y una palabra larga se parte', () => {
    const width = measure('Hola mundo') - 1;
    const layout = layoutText(text({ text: 'Hola mundo', width }));
    expect(layout.width).toBe(width);
    expect(layout.lines.map((l) => [l.start, l.end])).toEqual([
      [0, 5],
      [5, 10],
    ]);
    expect(layout.lines[0].width).toBeCloseTo(measure('Hola'), 6);

    const narrow = layoutText(text({ text: 'abcdefgh', width: measure('abc') + 1 }));
    expect(narrow.lines.length).toBeGreaterThan(2);
    expect(narrow.lines.every((l) => l.width <= measure('abc') + 1)).toBe(true);
    expect([narrow.lines[0].start, narrow.lines[0].end]).toEqual([0, 3]);
    narrow.lines.slice(1).forEach((line, i) => expect(line.start).toBe(narrow.lines[i].end));
    expect(narrow.lines[narrow.lines.length - 1].end).toBe(8);
  });

  it('un texto vacío tiene una línea de alto y ancho 0', () => {
    const layout = layoutText(text({ text: '' }));
    expect(layout.lines).toHaveLength(1);
    expect(layout.width).toBe(0);
    expect(layout.height).toBeGreaterThan(0);
  });
});

describe('textPaths', () => {
  it('los contornos de los glifos son trazados cerrados dentro de la caja, por la línea base', () => {
    const geometry = text({ text: 'Ho' });
    const paths = textPaths(geometry);
    // H: 1 contorno; o: 2 (exterior e interior).
    expect(paths).toHaveLength(3);
    expect(paths.every((p) => p.closed && p.vertices.length >= 3)).toBe(true);
    const bounds = pathsBounds(paths);
    const box = textBox(geometry);
    expect(bounds.minX).toBeGreaterThanOrEqual(box.minX);
    expect(bounds.maxX).toBeLessThanOrEqual(box.maxX);
    expect(bounds.minY).toBeGreaterThan(box.minY);
    // La H se apoya en la línea base (la o la rebasa un poco, como en cualquier fuente).
    const h = text({ text: 'H' });
    expect(pathsBounds(textPaths(h)).maxY).toBeCloseTo(layoutText(h).lines[0].baseline, 6);
  });

  it('las cuadráticas de TrueType pasan a cúbicas sin cambiar la forma', () => {
    const paths = textPaths(text({ text: 'o' }));
    expect(paths.some((p) => p.outTangents.some(([x, y]) => x !== 0 || y !== 0))).toBe(true);
    // Sin vértice duplicado al cerrar.
    for (const p of paths) {
      const first = p.vertices[0];
      const last = p.vertices[p.vertices.length - 1];
      expect(Math.hypot(first[0] - last[0], first[1] - last[1])).toBeGreaterThan(1e-6);
    }
  });

  it('la caja y los trazados respetan la alineación', () => {
    const left = pathsBounds(textPaths(text({ text: 'a\nmmmm', align: 'left' })));
    const right = pathsBounds(textPaths(text({ text: 'a\nmmmm', align: 'right' })));
    expect(right.maxX).toBeGreaterThan(left.maxX - 1);
    expect(left.minX).toBeLessThan(right.minX);
  });
});

describe('caret y selección', () => {
  const geometry = text({ text: 'Hola\nmundo' });
  const layout = layoutText(geometry);

  it('caretBox sigue a los glifos y salta de línea con el salto', () => {
    expect(caretBox(layout, 0)).toMatchObject({ x: 0, top: 0 });
    expect(caretBox(layout, 2).x).toBeCloseTo(measure('Ho'), 6);
    expect(caretBox(layout, 4).x).toBeCloseTo(measure('Hola'), 6);
    expect(caretBox(layout, 5)).toMatchObject({ x: 0, top: layout.lineHeight });
    expect(caretBox(layout, 10).x).toBeCloseTo(measure('mundo'), 6);
  });

  it('indexAtPoint devuelve el hueco más cercano en la línea del punto', () => {
    expect(indexAtPoint(layout, [-20, 10])).toBe(0);
    expect(indexAtPoint(layout, [measure('Ho') + 1, 10])).toBe(2);
    expect(indexAtPoint(layout, [9999, 10])).toBe(4);
    expect(indexAtPoint(layout, [measure('m') + 1, layout.lineHeight + 5])).toBe(6);
    expect(indexAtPoint(layout, [0, 9999])).toBe(5);
  });

  it('selectionBoxes da un rectángulo por línea tocada', () => {
    const boxes = selectionBoxes(layout, 2, 7);
    expect(boxes).toHaveLength(2);
    expect(boxes[0].x).toBeCloseTo(measure('Ho'), 6);
    expect(boxes[1]).toMatchObject({ x: 0, top: layout.lineHeight });
    expect(boxes[1].width).toBeCloseTo(measure('mu'), 6);
    expect(selectionBoxes(layout, 3, 3)).toEqual([]);
  });
});

describe('línea base y espacios finales como en Rive (GlyphLine::ComputeLineSpacing)', () => {
  it('con interlineado propio la primera línea base sigue en el ascenso de la fuente y las líneas se separan el interlineado', () => {
    const { font } = resolveFont('Inter', 400);
    const ascent = (font.ascender * 100) / font.unitsPerEm;
    const layout = layoutText(text({ text: 'Hola\nmundo', lineHeight: 140 }));
    expect(layout.lines[0].baseline).toBeCloseTo(ascent, 6);
    expect(layout.lines[1].baseline - layout.lines[0].baseline).toBeCloseTo(140, 6);
    const small = layoutText(text({ text: 'Hola', lineHeight: 20 }));
    expect(small.lines[0].baseline).toBeCloseTo(ascent, 6);
  });

  it('los espacios al final de un párrafo cuentan en el ancho de la línea (centrado), los de un salto por ajuste no', () => {
    const trailing = layoutText(text({ text: 'Hola   ', align: 'center', width: 600 }));
    expect(trailing.lines[0].width).toBeCloseTo(measure('Hola   '), 6);
    const wrapped = layoutText(text({ text: 'Hola mundo', width: measure('Hola mundo') - 10 }));
    expect(wrapped.lines).toHaveLength(2);
    expect(wrapped.lines[0].width).toBeCloseTo(measure('Hola'), 6);
  });
});
