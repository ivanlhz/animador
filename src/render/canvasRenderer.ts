import { tracePaths } from '../geometry/pathOps';
import type { Matrix } from '../geometry/matrix';
import type { Artboard, Paint, Rgba, ShapeNode } from '../model/types';
import { layoutText, placedGlyphs, type PlacedGlyph, type TextLayout } from '../text/layout';
import { buildRenderList } from './scene';

// Un texto se pinta glifo a glifo con un Path2D por glifo colocado: un único trazado con
// miles de subtrazados vuelve Canvas2D superlineal. Al escribir, los glifos que no se
// mueven reutilizan su Path2D, y un layout que no cambia reutiliza la lista entera.
const GLYPH_CACHE_LIMIT = 20000;
const glyphCache = new Map<string, Path2D>();
const layoutPaths = new WeakMap<TextLayout, Path2D[]>();

function glyphPath({ key, outlines, scale, x, baseline }: PlacedGlyph): Path2D {
  let path = glyphCache.get(key);
  if (path) return path;
  path = new Path2D();
  const at = (px: number, py: number): [number, number] => [x + px * scale, baseline + py * scale];
  for (const outline of outlines) {
    const { vertices, inTangents, outTangents } = outline;
    path.moveTo(...at(vertices[0][0], vertices[0][1]));
    for (let i = 0; i < vertices.length; i++) {
      const from = vertices[i];
      const j = (i + 1) % vertices.length;
      const to = vertices[j];
      path.bezierCurveTo(...at(from[0] + outTangents[i][0], from[1] + outTangents[i][1]), ...at(to[0] + inTangents[j][0], to[1] + inTangents[j][1]), ...at(to[0], to[1]));
    }
    path.closePath();
  }
  if (glyphCache.size >= GLYPH_CACHE_LIMIT) glyphCache.clear();
  glyphCache.set(key, path);
  return path;
}

function textPath2Ds(shape: ShapeNode): Path2D[] | null {
  if (shape.geometry.kind !== 'text') return null;
  const layout = layoutText(shape.geometry);
  let paths = layoutPaths.get(layout);
  if (!paths) layoutPaths.set(layout, (paths = placedGlyphs(layout).map(glyphPath)));
  return paths;
}

export function rgbaToCss([r, g, b, a]: Rgba): string {
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
}

function paintStyle(ctx: CanvasRenderingContext2D, paint: Paint): string | CanvasGradient {
  if (paint.kind === 'solid') return rgbaToCss(paint.color);
  const gradient =
    paint.kind === 'linear'
      ? ctx.createLinearGradient(paint.start[0], paint.start[1], paint.end[0], paint.end[1])
      : ctx.createRadialGradient(paint.center[0], paint.center[1], 0, paint.center[0], paint.center[1], Math.max(paint.radius, 0.001));
  for (const stop of paint.stops) gradient.addColorStop(Math.min(1, Math.max(0, stop.offset)), rgbaToCss(stop.color));
  return gradient;
}

/**
 * Pinta el artboard (ya resuelto para un fotograma) en el contexto.
 * `view` lleva coordenadas de artboard a píxeles del canvas.
 */
export function drawArtboard(ctx: CanvasRenderingContext2D, artboard: Artboard, view: Matrix, clip = true): void {
  ctx.save();
  ctx.setTransform(...view);
  ctx.fillStyle = rgbaToCss(artboard.background);
  ctx.fillRect(0, 0, artboard.width, artboard.height);
  if (clip) {
    ctx.beginPath();
    ctx.rect(0, 0, artboard.width, artboard.height);
    ctx.clip();
  }
  for (const item of buildRenderList(artboard)) {
    const { shape } = item;
    // Un texto no necesita sus trazados bézier para pintarse (ver textPath2Ds).
    const glyphs = textPath2Ds(shape);
    if ((!glyphs && item.paths.length === 0) || item.opacity <= 0) continue;
    const m = item.matrix;
    ctx.setTransform(
      view[0] * m[0] + view[2] * m[1],
      view[1] * m[0] + view[3] * m[1],
      view[0] * m[2] + view[2] * m[3],
      view[1] * m[2] + view[3] * m[3],
      view[0] * m[4] + view[2] * m[5] + view[4],
      view[1] * m[4] + view[3] * m[5] + view[5],
    );
    ctx.globalAlpha = item.opacity;
    // Texto: primero todos los rellenos y luego todos los trazos, como en un único trazado.
    if (!glyphs) {
      ctx.beginPath();
      tracePaths(ctx, item.paths);
    }
    if (shape.fill.enabled) {
      ctx.fillStyle = paintStyle(ctx, shape.fill.paint);
      if (glyphs) glyphs.forEach((glyph) => ctx.fill(glyph, 'nonzero'));
      else ctx.fill('nonzero');
    }
    if (shape.stroke.enabled && shape.stroke.width > 0) {
      ctx.strokeStyle = paintStyle(ctx, shape.stroke.paint);
      ctx.lineWidth = shape.stroke.width;
      ctx.lineCap = shape.stroke.cap;
      ctx.lineJoin = shape.stroke.join;
      if (glyphs) glyphs.forEach((glyph) => ctx.stroke(glyph));
      else ctx.stroke();
    }
  }
  ctx.restore();
}
