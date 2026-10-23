// De dónde saca píxeles la lupa del cuentagotas: en la app de escritorio, una captura de toda la ventana; en el
// navegador, un render limpio del Stage (la página no puede leer los píxeles del DOM).
import { sampleStage, stageSamplerAvailable } from '../stage/cleanStage';
import type { PixelSource } from '../../ui/loupe';

export const isDesktop = (): boolean => window.animadorDesktop !== undefined;

/** Hay de dónde muestrear: el escritorio siempre; el navegador, si el Stage está montado. */
export const pixelSourceAvailable = (): boolean => isDesktop() || stageSamplerAvailable();

async function captureDesktopWindow(): Promise<PixelSource | null> {
  const capture = await window.animadorDesktop!.captureWindow();
  if (!capture) return null;
  const bitmap = await createImageBitmap(new Blob([capture.png as BlobPart], { type: 'image/png' }));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  // La captura es el contenido de la ventana: ocupa todo el área de cliente.
  return { image: ctx.getImageData(0, 0, canvas.width, canvas.height), rect: { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight } };
}

export async function loadPixelSource(): Promise<PixelSource | null> {
  return isDesktop() ? captureDesktopWindow() : sampleStage();
}
