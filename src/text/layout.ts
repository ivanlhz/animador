// Layout de texto con los datos de la fuente (avances, kerning y contornos de
// opentype.js), sin DOM. Lo usan el Stage, el hit-test, el caret de la edición
// y el exportador, así que todos miden y dibujan exactamente lo mismo.
// Sin shaping: un glifo por carácter (ni ligaduras ni scripts complejos).
import type { Glyph, PathCommand } from 'opentype.js/dist/opentype.mjs';
import type { Bounds } from '../geometry/pathOps';
import type { BezierPath, TextGeometry, Vec2 } from '../model/types';
import { DEFAULT_FONT_FAMILY, resolveFont, type FontFace } from './fonts';

export interface GlyphPlacement {
  /** Posición del carácter en el texto (unidades UTF-16, como el caret de un textarea). */
  index: number;
  /** x del glifo respecto al inicio de la línea. */
  x: number;
  advance: number;
  glyph: Glyph;
  space: boolean;
}

export interface TextLine {
  /** Caracteres [start, end) de la línea; un '\n' no pertenece a ninguna. */
  start: number;
  end: number;
  /** Desplazamiento por la alineación. */
  x: number;
  /** Ancho sin los espacios del final. */
  width: number;
  top: number;
  baseline: number;
  glyphs: GlyphPlacement[];
}

export interface TextLayout {
  face: FontFace;
  /** px por unidad de la fuente. */
  scale: number;
  lineHeight: number;
  lines: TextLine[];
  /** Caja del texto: de (0, 0) a (width, height). */
  width: number;
  height: number;
}

export const DEFAULT_TEXT_SIZE = 32;

export function createTextGeometry(text: string, width: number | null = null): TextGeometry {
  return { kind: 'text', text, fontFamily: DEFAULT_FONT_FAMILY, fontWeight: 400, fontSize: DEFAULT_TEXT_SIZE, lineHeight: null, letterSpacing: 0, align: 'left', width };
}

const ALIGN_FACTOR = { left: 0, center: 0.5, right: 1 } as const;

/** Cachés pequeñas por contenido: el documento se clona en cada cambio, así que no sirve cachear por objeto. */
const CACHE_LIMIT = 300;
const layoutCache = new Map<string, TextLayout>();
const glyphPathCache = new Map<string, BezierPath[][]>();
const flatPaths = new WeakMap<BezierPath[][], BezierPath[]>();

function remember<T>(cache: Map<string, T>, key: string, compute: () => T): T {
  const hit = cache.get(key);
  if (hit) return hit;
  const value = compute();
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, value);
  return value;
}

const cacheKey = (g: TextGeometry, face: FontFace) =>
  JSON.stringify([face.key, g.text, g.fontSize, g.lineHeight, g.letterSpacing, g.align, g.width]);

interface Measured {
  index: number;
  glyph: Glyph;
  advance: number;
  space: boolean;
  /** Distancia desde el glifo anterior del párrafo: su avance, el kerning del par y el letterSpacing. */
  gap: number;
}

/**
 * Coloca los glifos de [from, to) desde x = 0. Devuelve las posiciones y el ancho. Los espacios del final
 * cuentan en el ancho solo si la línea acaba el párrafo (Rive los deja fuera donde se parte una línea).
 */
function place(items: Measured[], from: number, to: number, endsParagraph: boolean) {
  const glyphs: GlyphPlacement[] = [];
  let x = 0;
  let width = 0;
  for (let k = from; k < to; k++) {
    const item = items[k];
    if (k > from) x += item.gap;
    glyphs.push({ index: item.index, x, advance: item.advance, glyph: item.glyph, space: item.space });
    if (endsParagraph || !item.space) width = x + item.advance;
  }
  return { glyphs, width };
}

/** Parte un párrafo en líneas [desde, hasta) de items: por palabras y, si una no cabe, por letras. */
function wrap(items: Measured[], maxWidth: number | null): [number, number][] {
  if (maxWidth === null || items.length === 0) return [[0, items.length]];
  const ranges: [number, number][] = [];
  let start = 0;
  while (start < items.length) {
    let end = start + 1;
    let lastBreak = -1;
    let x = 0;
    while (end < items.length) {
      x += items[end].gap;
      if (items[end - 1].space && !items[end].space) lastBreak = end;
      if (!items[end].space && x + items[end].advance > maxWidth) break;
      end++;
    }
    if (end < items.length && lastBreak > start) end = lastBreak;
    ranges.push([start, end]);
    start = end;
  }
  return ranges;
}

/** Layout completo del texto (cacheado por contenido y fuente). */
export function layoutText(g: TextGeometry): TextLayout {
  const face = resolveFont(g.fontFamily, g.fontWeight);
  return remember(layoutCache, cacheKey(g, face), () => {
    const { font } = face;
    const scale = g.fontSize / font.unitsPerEm;
    const ascent = font.ascender * scale;
    const descent = -font.descender * scale;
    // Como GlyphLine::ComputeLineSpacing de Rive: sin lineGap, y la primera línea base está siempre a la
    // altura del ascenso de la fuente; el interlineado propio solo separa unas líneas de otras.
    const lineHeight = g.lineHeight ?? ascent + descent;
    const baselineOffset = ascent;

    const rows: Omit<TextLine, 'x' | 'top' | 'baseline'>[] = [];
    let paragraphStart = 0;
    for (const paragraph of g.text.split('\n')) {
      const items: Measured[] = [];
      let offset = paragraphStart;
      for (const char of paragraph) {
        const glyph = font.charToGlyph(char);
        const previous = items[items.length - 1];
        const gap = previous ? previous.advance + g.letterSpacing + face.kerning(previous.glyph, glyph) * scale : 0;
        items.push({ index: offset, glyph, advance: (glyph.advanceWidth ?? 0) * scale, space: /\s/.test(char), gap });
        offset += char.length;
      }
      for (const [from, to] of wrap(items, g.width)) {
        const { glyphs, width } = place(items, from, to, to === items.length);
        rows.push({ start: items[from]?.index ?? paragraphStart, end: to < items.length ? items[to].index : offset, width, glyphs });
      }
      paragraphStart = offset + 1;
    }

    const width = g.width ?? Math.max(0, ...rows.map((row) => row.width));
    const factor = ALIGN_FACTOR[g.align];
    const lines = rows.map((row, i) => ({
      ...row,
      x: (width - row.width) * factor,
      top: i * lineHeight,
      baseline: i * lineHeight + baselineOffset,
    }));
    return { face, scale, lineHeight, lines, width, height: lines.length * lineHeight };
  });
}

export function textBox(g: TextGeometry): Bounds {
  const layout = layoutText(g);
  return { minX: 0, minY: 0, maxX: layout.width, maxY: layout.height };
}

/** La caja como trazado cerrado: la zona de impacto del texto. */
export function textBoxPath(g: TextGeometry): BezierPath {
  const { maxX, maxY } = textBox(g);
  const zero: Vec2[] = [[0, 0], [0, 0], [0, 0], [0, 0]];
  return { vertices: [[0, 0], [maxX, 0], [maxX, maxY], [0, maxY]], inTangents: zero, outTangents: zero, closed: true };
}

// ---- contornos ----

const glyphOutlines = new WeakMap<FontFace['font'], Map<number, BezierPath[]>>();

/** Contornos de un glifo en unidades de la fuente, con y hacia abajo y la línea base en 0. */
function outlinesOf(face: FontFace, glyph: Glyph): BezierPath[] {
  let byGlyph = glyphOutlines.get(face.font);
  if (!byGlyph) glyphOutlines.set(face.font, (byGlyph = new Map()));
  let paths = byGlyph.get(glyph.index);
  if (!paths) {
    paths = commandsToPaths(glyph.getPath(0, 0, face.font.unitsPerEm).commands);
    byGlyph.set(glyph.index, paths);
  }
  return paths;
}

const near = (a: Vec2, b: Vec2) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;

/** Comandos de opentype (M, L, Q, C, Z) como béziers cúbicos cerrados (las cuadráticas, elevadas de grado). */
export function commandsToPaths(commands: PathCommand[]): BezierPath[] {
  const paths: BezierPath[] = [];
  let current: BezierPath | null = null;
  const close = () => {
    if (!current) return;
    const { vertices, inTangents } = current;
    const last = vertices.length - 1;
    if (last > 0 && near(vertices[0], vertices[last])) {
      inTangents[0] = inTangents[last];
      vertices.pop();
      inTangents.pop();
      current.outTangents.pop();
    }
    if (vertices.length > 1) paths.push(current);
    current = null;
  };
  const lastVertex = (): Vec2 => current!.vertices[current!.vertices.length - 1];
  const push = (vertex: Vec2, inTangent: Vec2) => {
    current!.vertices.push(vertex);
    current!.inTangents.push(inTangent);
    current!.outTangents.push([0, 0]);
  };
  for (const command of commands) {
    if (command.type === 'Z') {
      close();
      continue;
    }
    const point: Vec2 = [command.x!, command.y!];
    if (command.type === 'M' || !current) {
      close();
      current = { vertices: [point], inTangents: [[0, 0]], outTangents: [[0, 0]], closed: true };
      continue;
    }
    const from = lastVertex();
    const outIndex = current.outTangents.length - 1;
    if (command.type === 'L') {
      push(point, [0, 0]);
    } else if (command.type === 'Q') {
      const q: Vec2 = [command.x1!, command.y1!];
      current.outTangents[outIndex] = [((q[0] - from[0]) * 2) / 3, ((q[1] - from[1]) * 2) / 3];
      push(point, [((q[0] - point[0]) * 2) / 3, ((q[1] - point[1]) * 2) / 3]);
    } else {
      current.outTangents[outIndex] = [command.x1! - from[0], command.y1! - from[1]];
      push(point, [command.x2! - point[0], command.y2! - point[1]]);
    }
  }
  close();
  return paths;
}

/** Un glifo con contorno ya colocado: sus contornos en unidades de la fuente, la escala y la posición de su origen. */
export interface PlacedGlyph {
  /** Igual mientras el glifo no cambie de fuente, tamaño ni sitio: el Stage reutiliza su Path2D. */
  key: string;
  outlines: BezierPath[];
  scale: number;
  x: number;
  baseline: number;
}

export function placedGlyphs(layout: TextLayout): PlacedGlyph[] {
  const { face, scale } = layout;
  const placed: PlacedGlyph[] = [];
  for (const line of layout.lines) {
    for (const glyph of line.glyphs) {
      if (glyph.space) continue;
      const outlines = outlinesOf(face, glyph.glyph);
      if (!outlines.length) continue;
      const x = line.x + glyph.x;
      placed.push({ key: `${face.key}|${glyph.glyph.index}|${scale}|${x}|${line.baseline}`, outlines, scale, x, baseline: line.baseline });
    }
  }
  return placed;
}

/** Contornos del texto agrupados por glifo, en coordenadas locales. */
export function textGlyphPaths(g: TextGeometry): BezierPath[][] {
  const layout = layoutText(g);
  return remember(glyphPathCache, cacheKey(g, layout.face), () =>
    placedGlyphs(layout).map(({ outlines, scale, x: dx, baseline }) =>
      outlines.map((outline) => ({
        vertices: outline.vertices.map(([x, y]): Vec2 => [dx + x * scale, baseline + y * scale]),
        inTangents: outline.inTangents.map(([x, y]): Vec2 => [x * scale, y * scale]),
        outTangents: outline.outTangents.map(([x, y]): Vec2 => [x * scale, y * scale]),
        closed: true,
      })),
    ),
  );
}

/** Todos los contornos seguidos: lo que se prueba y se exporta (un sh por contorno en Lottie). */
export function textPaths(g: TextGeometry): BezierPath[] {
  const glyphs = textGlyphPaths(g);
  let paths = flatPaths.get(glyphs);
  if (!paths) flatPaths.set(glyphs, (paths = glyphs.flat()));
  return paths;
}

// ---- caret y selección (edición en el lienzo) ----

export interface CaretBox {
  x: number;
  top: number;
  height: number;
}

/** Línea del caret: en un corte de línea suave el caret va al principio de la siguiente. */
function lineIndexOf(layout: TextLayout, index: number): number {
  const { lines } = layout;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (index < line.start) return Math.max(0, i - 1);
    if (index < line.end || (index === line.end && lines[i + 1]?.start !== index)) return i;
  }
  return lines.length - 1;
}

function caretX(line: TextLine, index: number): number {
  const at = line.glyphs.find((g) => g.index >= index);
  if (at) return line.x + at.x;
  const last = line.glyphs[line.glyphs.length - 1];
  return line.x + (last ? last.x + last.advance : 0);
}

export function caretBox(layout: TextLayout, index: number): CaretBox {
  const line = layout.lines[lineIndexOf(layout, index)];
  return { x: caretX(line, index), top: line.top, height: layout.lineHeight };
}

/** Hueco entre caracteres más cercano al punto (coordenadas locales del texto). */
export function indexAtPoint(layout: TextLayout, [x, y]: Vec2): number {
  const row = Math.min(layout.lines.length - 1, Math.max(0, Math.floor(y / layout.lineHeight)));
  const line = layout.lines[row];
  for (const glyph of line.glyphs) {
    if (x < line.x + glyph.x + glyph.advance / 2) return glyph.index;
  }
  return line.end;
}

/** Línea de arriba o de abajo conservando la x del caret (flechas arriba y abajo). */
export function verticalIndex(layout: TextLayout, index: number, direction: -1 | 1): number {
  const row = lineIndexOf(layout, index) + direction;
  if (row < 0) return 0;
  if (row >= layout.lines.length) return layout.lines[layout.lines.length - 1].end;
  const box = caretBox(layout, index);
  return indexAtPoint(layout, [box.x, layout.lines[row].top + layout.lineHeight / 2]);
}

/** Palabra (letras y números) que contiene el índice: el doble clic durante la edición la selecciona. */
export function wordRange(text: string, index: number): [number, number] {
  const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}_]/u.test(char);
  let start = index;
  let end = index;
  while (isWord(text[start - 1])) start--;
  while (isWord(text[end])) end++;
  return start === end ? [index, Math.min(text.length, index + 1)] : [start, end];
}

/** Rectángulos de la selección [from, to), uno por línea. */
export function selectionBoxes(layout: TextLayout, from: number, to: number): { x: number; top: number; width: number; height: number }[] {
  const start = Math.min(from, to);
  const end = Math.max(from, to);
  if (start === end) return [];
  return layout.lines.flatMap((line) => {
    if (end <= line.start || start > line.end || (start === line.end && line.end !== line.start)) return [];
    const x0 = caretX(line, Math.max(start, line.start));
    const x1 = caretX(line, Math.min(end, line.end));
    // Una línea vacía o un salto seleccionados se ven como un hueco estrecho.
    const width = Math.max(x1 - x0, end > line.end ? layout.lineHeight * 0.25 : 0);
    return width > 0 ? [{ x: x0, top: line.top, width, height: layout.lineHeight }] : [];
  });
}
