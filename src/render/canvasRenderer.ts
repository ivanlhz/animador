import { tracePaths, transformPath } from '../geometry/pathOps';
import { applyToPoint, uniformScale, type Matrix } from '../geometry/matrix';
import type { Artboard, BezierPath, Paint, Rgba, ShapeNode, StrokePaint } from '../model/types';
import { layoutText, placedGlyphs, type PlacedGlyph, type TextLayout } from '../text/layout';
import { backgroundIsTranslucent, visibleBackground } from '../model/background';
import { getDecodedImage, isImageDamaged } from './imageStore';
import { invertFramePath, type ClipRegion } from './clipping';
import { buildRenderList, type ImageRenderItem, type RenderItem } from './scene';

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

/** El estilo de una pintura. `into` lleva los puntos del degradado (locales de la forma) a otro espacio de dibujo. */
function paintStyle(ctx: CanvasRenderingContext2D, paint: Paint, into?: Matrix): string | CanvasGradient {
  if (paint.kind === 'solid') return rgbaToCss(paint.color);
  const at = (point: [number, number]) => (into ? applyToPoint(into, point) : point);
  let gradient: CanvasGradient;
  if (paint.kind === 'linear') {
    const [start, end] = [at(paint.start), at(paint.end)];
    gradient = ctx.createLinearGradient(start[0], start[1], end[0], end[1]);
  } else {
    const center = at(paint.center);
    gradient = ctx.createRadialGradient(center[0], center[1], 0, center[0], center[1], Math.max(paint.radius * (into ? Math.sqrt(Math.abs(into[0] * into[3] - into[1] * into[2])) : 1), 0.001));
  }
  for (const stop of paint.stops) gradient.addColorStop(Math.min(1, Math.max(0, stop.offset)), rgbaToCss(stop.color));
  return gradient;
}

/** Tablero de cuadros de 8 px de pantalla (en coordenadas de artboard) que enseña la transparencia del fondo. */
function drawCheckerboard(ctx: CanvasRenderingContext2D, width: number, height: number, scale: number): void {
  const cell = 8 / Math.max(scale, 0.0001);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#c9ccd1';
  for (let row = 0; row * cell < height; row++) {
    for (let col = row % 2; col * cell < width; col += 2) {
      ctx.fillRect(col * cell, row * cell, Math.min(cell, width - col * cell), Math.min(cell, height - row * cell));
    }
  }
}

/** Matriz local → píxeles del canvas de una matriz de artboard bajo la vista. */
function toCanvas(view: Matrix, m: Matrix): Matrix {
  return [
    view[0] * m[0] + view[2] * m[1],
    view[1] * m[0] + view[3] * m[1],
    view[0] * m[2] + view[2] * m[3],
    view[1] * m[2] + view[3] * m[3],
    view[0] * m[4] + view[2] * m[5] + view[4],
    view[1] * m[4] + view[3] * m[5] + view[5],
  ];
}

/** Marcador de un asset dañado: la caja de la imagen con borde discontinuo y una cruz, en rojo, con grosor constante en pantalla. */
function drawDamagedImage(ctx: CanvasRenderingContext2D, item: ImageRenderItem, canvasMatrix: Matrix): void {
  const { width, height } = item.image;
  const pixel = 1 / (Math.hypot(canvasMatrix[0], canvasMatrix[1]) || 1);
  ctx.fillStyle = 'rgba(220, 60, 60, 0.14)';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(220, 60, 60, 0.95)';
  ctx.lineWidth = 2 * pixel;
  ctx.setLineDash([6 * pixel, 4 * pixel]);
  ctx.strokeRect(0, 0, width, height);
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width, height);
  ctx.moveTo(width, 0);
  ctx.lineTo(0, height);
  ctx.stroke();
}

/** El bitmap de la imagen; si aún se está decodificando, no se pinta nada, y si está dañado, un marcador. */
function drawImageItem(ctx: CanvasRenderingContext2D, item: ImageRenderItem, view: Matrix): void {
  if (item.opacity <= 0) return;
  const bitmap = getDecodedImage(item.image.assetId);
  const damaged = !bitmap && isImageDamaged(item.image.assetId);
  if (!bitmap && !damaged) return;
  const matrix = toCanvas(view, item.matrix);
  ctx.setTransform(...matrix);
  ctx.globalAlpha = item.opacity;
  if (bitmap) ctx.drawImage(bitmap.source, 0, 0, item.image.width, item.image.height);
  else drawDamagedImage(ctx, item, matrix);
}

/**
 * Pinta el artboard (ya resuelto para un fotograma) en el contexto.
 * `view` lleva coordenadas de artboard a píxeles del canvas.
 */
export function drawArtboard(ctx: CanvasRenderingContext2D, artboard: Artboard, view: Matrix, clip = true, checkerboard = false): void {
  ctx.save();
  ctx.setTransform(...view);
  if (checkerboard && backgroundIsTranslucent(artboard)) drawCheckerboard(ctx, artboard.width, artboard.height, view[0]);
  const background = visibleBackground(artboard);
  if (background) {
    ctx.fillStyle = rgbaToCss(background);
    ctx.fillRect(0, 0, artboard.width, artboard.height);
  }
  if (clip) {
    ctx.beginPath();
    ctx.rect(0, 0, artboard.width, artboard.height);
    ctx.clip();
  }
  for (const item of buildRenderList(artboard)) {
    // Un recorte (F79) vale para este elemento y se deshace al acabar: el siguiente empieza con el clip del artboard.
    const clipped = item.clips.length > 0;
    if (clipped) {
      ctx.save();
      applyClips(ctx, item.clips, view);
    }
    drawRenderItem(ctx, item, view);
    if (clipped) ctx.restore();
  }
  ctx.restore();
}

/**
 * Recorta el contexto con cada región (se intersecan). Un recorte invertido usa la misma construcción que el .riv:
 * un rectángulo enorme más los trazados de la forma con Even-Odd, de modo que solo queda lo de fuera.
 */
function applyClips(ctx: CanvasRenderingContext2D, clips: ClipRegion[], view: Matrix): void {
  ctx.setTransform(...view);
  for (const region of clips) {
    ctx.beginPath();
    tracePaths(ctx, region.invert ? [invertFramePath(), ...region.paths] : region.paths);
    ctx.clip(region.invert ? 'evenodd' : 'nonzero');
  }
}

/** Pinta una forma o una imagen de la lista, con la transformación y la opacidad de su nodo. */
function drawRenderItem(ctx: CanvasRenderingContext2D, item: RenderItem, view: Matrix): void {
  if (item.kind === 'image') {
    drawImageItem(ctx, item, view);
    return;
  }
  const { shape } = item;
  // Un texto no necesita sus trazados bézier para pintarse (ver textPath2Ds).
  const glyphs = textPath2Ds(shape);
  if (item.opacity <= 0) return;
  // Una forma sin ningún trazado que pintar (p. ej. todo recortado a nada) no deja rastro en el contexto.
  const active = shape.paints.filter((paint) => paint.enabled);
  if (!glyphs && !(active.length ? active.some((paint) => item.paintPaths(paint).length > 0) : item.paths.length > 0)) return;
  const m = item.matrix;
  const local = toCanvas(view, m);
  ctx.setTransform(...local);
  ctx.globalAlpha = item.opacity;
  // Las pinturas en orden: la primera queda detrás. Cada una con su trazado (efectos Trim y Dash); un texto pinta cada pintura glifo a glifo.
  let traced: BezierPath[] | null = null;
  const trace = (paths: BezierPath[]) => {
    if (paths === traced) return;
    ctx.beginPath();
    tracePaths(ctx, paths);
    traced = paths;
  };
  if (!glyphs) trace(active.length ? item.paintPaths(active[0]) : item.paths);
  for (const paint of shape.paints) {
    if (!paint.enabled) continue;
    if (paint.kind === 'fill') {
      ctx.fillStyle = paintStyle(ctx, paint.paint);
      if (glyphs) glyphs.forEach((glyph) => ctx.fill(glyph, 'nonzero'));
      else {
        trace(item.paintPaths(paint));
        ctx.fill('nonzero');
      }
    } else if (paint.width > 0) {
      if (!glyphs && !paint.transformAffectsStroke && uniformScale(m) === null) {
        strokeInArtboardSpace(ctx, paint, item.paintPaths(paint), m, view);
        ctx.setTransform(...local);
        traced = null;
        continue;
      }
      ctx.strokeStyle = paintStyle(ctx, paint.paint);
      // Con Apply transform apagado el grosor se mide en el artboard: se divide por la escala de la forma (el degradado sigue a la forma).
      ctx.lineWidth = paint.transformAffectsStroke ? paint.width : paint.width / (uniformScale(m) ?? (Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1));
      ctx.lineCap = paint.cap;
      ctx.lineJoin = paint.join;
      if (glyphs) glyphs.forEach((glyph) => ctx.stroke(glyph));
      else {
        trace(item.paintPaths(paint));
        ctx.stroke();
      }
    }
  }
}

/**
 * Stroke con Apply transform apagado bajo una matriz que no es una semejanza (escala no uniforme o sesgo): el grosor es el
 * mismo en todos los lados, así que el trazado se pinta ya en coordenadas de artboard con el grosor sin escalar. El
 * degradado se lleva al artboard con la misma matriz; es exacto salvo en un radial bajo escala no uniforme, que se pinta
 * redondo con la escala media.
 */
function strokeInArtboardSpace(ctx: CanvasRenderingContext2D, paint: StrokePaint, paths: BezierPath[], matrix: Matrix, view: Matrix): void {
  ctx.setTransform(...view);
  ctx.beginPath();
  tracePaths(ctx, paths.map((path) => transformPath(path, matrix)));
  ctx.strokeStyle = paintStyle(ctx, paint.paint, matrix);
  ctx.lineWidth = paint.width;
  ctx.lineCap = paint.cap;
  ctx.lineJoin = paint.join;
  ctx.stroke();
}
