import type { Artboard, Rgba } from './types';

/** Color con el que se pinta y exporta el fondo; null si el Fill está quitado o es totalmente transparente. */
export function visibleBackground(artboard: Pick<Artboard, 'background' | 'backgroundEnabled'>): Rgba | null {
  if (artboard.backgroundEnabled === false || artboard.background[3] <= 0) return null;
  return artboard.background;
}

/** Con alfa menor que 1 (o sin Fill) lo de detrás se transparenta: el Stage pinta el tablero de cuadros. */
export function backgroundIsTranslucent(artboard: Pick<Artboard, 'background' | 'backgroundEnabled'>): boolean {
  const color = visibleBackground(artboard);
  return color === null || color[3] < 1;
}
