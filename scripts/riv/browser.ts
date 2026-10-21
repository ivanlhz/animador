// Se empaqueta con Vite y se carga en la página de check-riv junto al runtime de Rive:
// pinta con NUESTRO renderer un artboard ya resuelto (pose) para compararlo píxel a píxel.
import { IDENTITY } from '../../src/geometry/matrix';
import { resolveArtboard } from '../../src/engine/evaluate';
import type { AnimDocument, Artboard } from '../../src/model/types';
import { drawArtboard } from '../../src/render/canvasRenderer';
import type { FontAsset, ImageAsset } from '../../src/model/types';
import { syncImages } from '../../src/render/imageStore';
import { loadBundledFonts, loadCatalogFamily, syncDocumentFonts } from '../../src/text/fonts';

(window as unknown as { animador: unknown }).animador = {
  /** Las fuentes incluidas, las del catálogo que usa el documento y las embebidas, antes de pintar texto; y las imágenes del documento. */
  async prepare(fonts: FontAsset[], families: string[] = [], images: ImageAsset[] = []) {
    await loadBundledFonts();
    await Promise.all(families.map((family) => loadCatalogFamily(family)));
    syncDocumentFonts(fonts);
    // Los bitmaps se decodifican antes de pintar: el renderer los usa de forma síncrona.
    await syncImages(images);
  },
  /** Pose del primer artboard de un documento en un fotograma de una de sus animaciones (check-imagenes.mjs). */
  pose(document: AnimDocument, animationName: string, frame: number): Artboard {
    const artboard = document.artboards[0];
    return resolveArtboard(artboard, artboard.animations.find((a) => a.name === animationName) ?? null, frame);
  },
  draw(canvas: HTMLCanvasElement, artboard: Artboard) {
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawArtboard(context, artboard, IDENTITY);
  },
};
