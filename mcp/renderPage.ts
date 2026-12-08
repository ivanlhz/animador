// Página de pintado del servidor MCP: Chrome sin ventana la abre una vez y pinta con el mismo renderizador del editor.
// Node calcula la pose (resolveArtboard); aquí solo se dibuja y se devuelve el PNG en base64.
import type { AnimDocument, Artboard } from '../src/model/types';
import { drawArtboard } from '../src/render/canvasRenderer';
import { syncImages } from '../src/render/imageStore';
import { loadBundledFonts, loadCatalogFamily, syncDocumentFonts } from '../src/text/fonts';

/** Lo que el documento aporta al pintado: fuentes embebidas, imágenes y las familias del catálogo que usan sus textos. */
export interface RenderAssets {
  fonts: AnimDocument['fonts'];
  images: AnimDocument['images'];
  families: string[];
}

export interface RenderPageApi {
  render(assets: RenderAssets, artboard: Artboard, scale: number): Promise<string>;
}

(window as unknown as { animadorMcp: RenderPageApi }).animadorMcp = {
  async render(assets, artboard, scale) {
    await loadBundledFonts();
    await Promise.all(assets.families.map((family) => loadCatalogFamily(family)));
    syncDocumentFonts(assets.fonts);
    // Los bitmaps se decodifican antes de pintar: el renderer los usa de forma síncrona.
    await syncImages(assets.images);
    const canvas = createCanvas(Math.ceil(artboard.width * scale), Math.ceil(artboard.height * scale));
    const context = canvas.getContext('2d')!;
    drawArtboard(context, artboard, [scale, 0, 0, scale, 0, 0]);
    return canvas.toDataURL('image/png').split(',')[1];
  },
};

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}
