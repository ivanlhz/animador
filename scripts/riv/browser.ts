// Se empaqueta con Vite y se carga en la página de check-riv junto al runtime de Rive:
// pinta con NUESTRO renderer un artboard ya resuelto (pose) para compararlo píxel a píxel.
import { IDENTITY } from '../../src/geometry/matrix';
import type { Artboard } from '../../src/model/types';
import { drawArtboard } from '../../src/render/canvasRenderer';
import type { FontAsset } from '../../src/model/types';
import { loadBundledFonts, syncDocumentFonts } from '../../src/text/fonts';

(window as unknown as { animador: unknown }).animador = {
  /** Las fuentes incluidas y las embebidas del documento, antes de pintar texto. */
  async prepare(fonts: FontAsset[]) {
    await loadBundledFonts();
    syncDocumentFonts(fonts);
  },
  draw(canvas: HTMLCanvasElement, artboard: Artboard) {
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawArtboard(context, artboard, IDENTITY);
  },
};
