// Redimensionar el artboard arrastrando sus bordes (asas en los 4 lados y las 4 esquinas).
import type { Artboard, Vec2 } from '../../model/types';
import type { Viewport } from '../../store/editorStore';
import type { HandleId } from './stageGeometry';

export type ArtboardHandle = Exclude<HandleId, 'origin'>;

/** Caja del artboard en coordenadas de mundo: izquierda, arriba, derecha, abajo. */
export interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** Distancia (px de pantalla) al borde a la que se agarra un lado, y radio de las asas de lados y esquinas. */
export const EDGE_GRAB = 5;
export const ARTBOARD_HANDLE_RADIUS = 8;

const CURSORS: Record<ArtboardHandle, string> = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize' };

export const artboardHandleCursor = (handle: ArtboardHandle): string => CURSORS[handle];

/** Posición en pantalla de las 8 asas de un artboard cuya esquina superior izquierda es (panX, panY). */
export function artboardHandlePoints(artboard: Pick<Artboard, 'width' | 'height'>, viewport: Viewport): { id: ArtboardHandle; point: Vec2 }[] {
  const w = artboard.width * viewport.zoom;
  const h = artboard.height * viewport.zoom;
  const x = viewport.panX;
  const y = viewport.panY;
  return [
    { id: 'nw', point: [x, y] },
    { id: 'n', point: [x + w / 2, y] },
    { id: 'ne', point: [x + w, y] },
    { id: 'e', point: [x + w, y + h / 2] },
    { id: 'se', point: [x + w, y + h] },
    { id: 's', point: [x + w / 2, y + h] },
    { id: 'sw', point: [x, y + h] },
    { id: 'w', point: [x, y + h / 2] },
  ];
}

/**
 * Asa bajo el puntero (pantalla). Con `handlesVisible` (artboard seleccionado) valen las 8 asas;
 * siempre vale la franja del borde: un lado, o una esquina si se está cerca de dos lados.
 */
export function hitArtboardHandle(artboard: Pick<Artboard, 'width' | 'height'>, viewport: Viewport, screen: Vec2, handlesVisible: boolean): ArtboardHandle | null {
  if (handlesVisible) {
    const near = artboardHandlePoints(artboard, viewport).find(({ point }) => Math.hypot(point[0] - screen[0], point[1] - screen[1]) <= ARTBOARD_HANDLE_RADIUS);
    if (near) return near.id;
  }
  const left = viewport.panX;
  const top = viewport.panY;
  const right = left + artboard.width * viewport.zoom;
  const bottom = top + artboard.height * viewport.zoom;
  const withinX = screen[0] >= left - EDGE_GRAB && screen[0] <= right + EDGE_GRAB;
  const withinY = screen[1] >= top - EDGE_GRAB && screen[1] <= bottom + EDGE_GRAB;
  if (!withinX || !withinY) return null;
  const vertical = Math.abs(screen[1] - top) <= EDGE_GRAB ? 'n' : Math.abs(screen[1] - bottom) <= EDGE_GRAB ? 's' : '';
  const horizontal = Math.abs(screen[0] - left) <= EDGE_GRAB ? 'w' : Math.abs(screen[0] - right) <= EDGE_GRAB ? 'e' : '';
  return ((vertical + horizontal) as ArtboardHandle) || null;
}

/**
 * Caja resultante de arrastrar un asa hasta `point` (mundo). Enteros, mínimo 1 de ancho y de alto.
 * Shift mantiene la proporción: en una esquina, desde la esquina opuesta; en un lado, el otro eje
 * crece o encoge desde su centro.
 */
export function resizeBox(handle: ArtboardHandle, start: Box, point: Vec2, keepRatio: boolean): Box {
  const box = { ...start };
  if (handle.includes('w')) box.l = Math.min(Math.round(point[0]), start.r - 1);
  if (handle.includes('e')) box.r = Math.max(Math.round(point[0]), start.l + 1);
  if (handle.includes('n')) box.t = Math.min(Math.round(point[1]), start.b - 1);
  if (handle.includes('s')) box.b = Math.max(Math.round(point[1]), start.t + 1);
  if (!keepRatio) return box;

  const w0 = start.r - start.l;
  const h0 = start.b - start.t;
  const affectsX = handle.length === 2 || handle === 'w' || handle === 'e';
  const affectsY = handle.length === 2 || handle === 'n' || handle === 's';
  const ratioX = (box.r - box.l) / w0;
  const ratioY = (box.b - box.t) / h0;
  const ratio = affectsX && affectsY ? Math.max(ratioX, ratioY) : affectsX ? ratioX : ratioY;
  const width = Math.max(1, Math.round(w0 * ratio));
  const height = Math.max(1, Math.round(h0 * ratio));
  const result = { ...start };
  if (handle.includes('w')) result.l = start.r - width;
  else if (handle.includes('e')) result.r = start.l + width;
  else {
    result.l = Math.round((start.l + start.r - width) / 2);
    result.r = result.l + width;
  }
  if (handle.includes('n')) result.t = start.b - height;
  else if (handle.includes('s')) result.b = start.t + height;
  else {
    result.t = Math.round((start.t + start.b - height) / 2);
    result.b = result.t + height;
  }
  return result;
}

/** Nombre del artboard dibujado encima del Stage (drawOverlay: 12px, línea base a 10 px del borde superior). Ancho aproximado por carácter. */
export function hitArtboardLabel(artboard: Pick<Artboard, 'name' | 'width' | 'height'>, viewport: Viewport, screen: Vec2): boolean {
  const width = `${artboard.name}  ${artboard.width}×${artboard.height}`.length * 7;
  return screen[0] >= viewport.panX && screen[0] <= viewport.panX + width && screen[1] >= viewport.panY - 24 && screen[1] <= viewport.panY - 4;
}
