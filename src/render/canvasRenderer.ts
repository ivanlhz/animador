import { tracePaths } from '../geometry/pathOps';
import type { Matrix } from '../geometry/matrix';
import type { Artboard, Paint, Rgba } from '../model/types';
import { buildRenderList } from './scene';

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
    const { shape, paths } = item;
    if (paths.length === 0 || item.opacity <= 0) continue;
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
    ctx.beginPath();
    tracePaths(ctx, paths);
    if (shape.fill.enabled) {
      ctx.fillStyle = paintStyle(ctx, shape.fill.paint);
      ctx.fill('nonzero');
    }
    if (shape.stroke.enabled && shape.stroke.width > 0) {
      ctx.strokeStyle = paintStyle(ctx, shape.stroke.paint);
      ctx.lineWidth = shape.stroke.width;
      ctx.lineCap = shape.stroke.cap;
      ctx.lineJoin = shape.stroke.join;
      ctx.stroke();
    }
  }
  ctx.restore();
}
