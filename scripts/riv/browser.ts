// Se empaqueta con Vite y se carga en la página de check-riv junto al runtime de Rive:
// pinta con NUESTRO renderer un artboard ya resuelto (pose) para compararlo píxel a píxel.
import { IDENTITY } from '../../src/geometry/matrix';
import type { Artboard } from '../../src/model/types';
import { drawArtboard } from '../../src/render/canvasRenderer';
import type { FontAsset } from '../../src/model/types';
import { loadBundledFonts, loadCatalogFamily, syncDocumentFonts } from '../../src/text/fonts';

(window as unknown as { animador: unknown }).animador = {
  /** Las fuentes incluidas, las del catálogo que usa el documento y las embebidas, antes de pintar texto. */
  async prepare(fonts: FontAsset[], families: string[] = []) {
    await loadBundledFonts();
    await Promise.all(families.map((family) => loadCatalogFamily(family)));
    syncDocumentFonts(fonts);
  },
  draw(canvas: HTMLCanvasElement, artboard: Artboard) {
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawArtboard(context, artboard, IDENTITY);
  },
};
