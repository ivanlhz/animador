// De dónde saca píxeles la lupa del cuentagotas: en la app de escritorio, una captura de toda la ventana; en el
// navegador, un render limpio del Stage (la página no puede leer los píxeles del DOM).
import { sampleStage, stageSamplerAvailable } from '../stage/cleanStage';
import type { PixelSource } from '../../ui/loupe';

export const isDesktop = (): boolean => window.animadorDesktop !== undefined;

/** Hay de dónde muestrear: el escritorio siempre; el navegador, si el Stage está montado. */
export const pixelSourceAvailable = (): boolean => isDesktop() || stageSamplerAvailable();

/** Captura de la ventana entera; si no se puede, el error lleva el motivo para enseñárselo al usuario. */
async function captureDesktopWindow(): Promise<PixelSource> {
  let capture;
  try {
    capture = await window.animadorDesktop!.captureWindow();
  } catch (error) {
    throw new Error(`no se pudo capturar la ventana (${error instanceof Error ? error.message : String(error)})`);
  }
  if (!capture) throw new Error('la captura de la ventana llegó vacía (¿está minimizada u oculta?)');
  const bitmap = await createImageBitmap(new Blob([capture.png as BlobPart], { type: 'image/png' }));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('el navegador no pudo crear el lienzo para leer la captura');
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  // La captura es el contenido de la ventana: ocupa todo el área de cliente.
  return { image: ctx.getImageData(0, 0, canvas.width, canvas.height), rect: { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight } };
}

/**
 * Fuentes por orden de prioridad. Sobre el canvas del Stage manda el render limpio (el color del documento sobre
 * blanco, sin gizmos ni tablero), igual en los dos entornos; en Electron, el resto de la ventana sale de la captura.
 */
export async function loadPixelSources(): Promise<PixelSource[]> {
  const stage = sampleStage();
  if (!isDesktop()) return stage ? [stage] : [];
  const windowCapture = await captureDesktopWindow();
  return stage ? [stage, windowCapture] : [windowCapture];
}
