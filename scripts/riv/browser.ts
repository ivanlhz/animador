// Se empaqueta con Vite y se carga en la página de check-riv junto al runtime de Rive:
// pinta con NUESTRO renderer un artboard ya resuelto (pose) para compararlo píxel a píxel.
import { IDENTITY } from '../../src/geometry/matrix';
import type { Artboard } from '../../src/model/types';
import { drawArtboard } from '../../src/render/canvasRenderer';

(window as unknown as { animador: unknown }).animador = {
  draw(canvas: HTMLCanvasElement, artboard: Artboard) {
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawArtboard(context, artboard, IDENTITY);
  },
};
