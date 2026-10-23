// Render limpio del Stage para el cuentagotas: el mismo encuadre y la misma escala que el canvas visible, pero sin
// gizmos, selección, cuadrícula ni sombra del artboard, para que el color muestreado sea el del documento. Fuera del
// artboard el píxel queda transparente (no hay color que coger).
import type { Artboard } from '../../model/types';
import { drawArtboard } from '../../render/canvasRenderer';
import type { PixelSource } from '../../ui/loupe';
import type { Viewport } from '../../store/editorStore';
import { viewMatrix } from './stageGeometry';

type PixelSampler = () => PixelSource | null;
let sampler: PixelSampler | null = null;

/** El Stage registra aquí cómo renderizarse limpio; devuelve la función que lo desregistra. */
export function registerStageSampler(next: PixelSampler): () => void {
  sampler = next;
  return () => {
    if (sampler === next) sampler = null;
  };
}

export const stageSamplerAvailable = (): boolean => sampler !== null;
export const sampleStage = (): PixelSource | null => sampler?.() ?? null;

/** El elemento visible bajo un punto, sin contar la capa de la lupa: lo que se pone encima del canvas (hint, popover) no es del Stage. */
const topElementAt = (x: number, y: number): Element | undefined => document.elementsFromPoint(x, y).find((element) => !element.closest('.loupe-layer'));

/** Pinta el artboard sobre blanco (como el Stage) en un canvas aparte del tamaño del visible y lo lee. */
export function renderCleanStage(canvas: HTMLCanvasElement, artboard: Artboard, viewport: Viewport): PixelSource | null {
  const rect = canvas.getBoundingClientRect();
  if (canvas.width === 0 || rect.width === 0) return null;
  const clean = document.createElement('canvas');
  clean.width = canvas.width;
  clean.height = canvas.height;
  const ctx = clean.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const dpr = canvas.width / rect.width;
  const view = viewMatrix(viewport);
  ctx.fillStyle = '#fff';
  ctx.fillRect(view[4] * dpr, view[5] * dpr, artboard.width * view[0] * dpr, artboard.height * view[3] * dpr);
  drawArtboard(ctx, artboard, [view[0] * dpr, 0, 0, view[3] * dpr, view[4] * dpr, view[5] * dpr], true, false);
  const image = ctx.getImageData(0, 0, clean.width, clean.height);
  return { image, rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }, accepts: (x, y) => topElementAt(x, y) === canvas };
}
