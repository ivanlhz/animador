// Geometría del State Machine Graph: cajas de los estados y flechas entre ellas.
import type { Vec2 } from '../../model/types';

export const NODE_WIDTH = 136;
export const NODE_HEIGHT = 40;
/** Separación de las dos flechas cuando hay transiciones en ambos sentidos. */
const PARALLEL_OFFSET = 8;
const MARGIN = 400;
const MIN_SIZE = { width: 1200, height: 600 };

export interface EdgeGeometry {
  start: Vec2;
  end: Vec2;
  mid: Vec2;
}

/** Punto del borde de la caja (centrada en `center`) en la dirección (dx, dy). */
function boxBorder(center: Vec2, dx: number, dy: number): Vec2 {
  const scale = Math.min(dx === 0 ? Infinity : NODE_WIDTH / 2 / Math.abs(dx), dy === 0 ? Infinity : NODE_HEIGHT / 2 / Math.abs(dy));
  return [center[0] + dx * scale, center[1] + dy * scale];
}

/** Flecha entre dos estados (posición = esquina superior izquierda de su caja). */
export function edgeGeometry(from: Vec2, to: Vec2, bidirectional: boolean): EdgeGeometry {
  const a: Vec2 = [from[0] + NODE_WIDTH / 2, from[1] + NODE_HEIGHT / 2];
  const b: Vec2 = [to[0] + NODE_WIDTH / 2, to[1] + NODE_HEIGHT / 2];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < 1e-6) return { start: a, end: a, mid: a };
  const dx = (b[0] - a[0]) / length;
  const dy = (b[1] - a[1]) / length;
  // Normal a la derecha del sentido de la flecha: ida y vuelta quedan a lados opuestos.
  const offset: Vec2 = bidirectional ? [-dy * PARALLEL_OFFSET, dx * PARALLEL_OFFSET] : [0, 0];
  const start = boxBorder([a[0] + offset[0], a[1] + offset[1]], dx, dy);
  const end = boxBorder([b[0] + offset[0], b[1] + offset[1]], -dx, -dy);
  return { start, end, mid: [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2] };
}

const MENU_MARGIN = 8;

export interface MenuPlacement {
  left: number;
  top: number;
  /** Si el menú es más alto que la ventana, su alto máximo (y hace scroll). */
  maxHeight: number | null;
}

/**
 * Posición del menú del clic derecho dentro de la ventana: hacia abajo y a la
 * derecha del clic si cabe; si no, hacia arriba o hacia la izquierda; y pegado
 * al borde con scroll si es más alto que la ventana.
 */
export function placeMenu([x, y]: Vec2, size: { width: number; height: number }, viewport: { width: number; height: number }): MenuPlacement {
  const clamp = (value: number, extent: number, limit: number) => Math.max(MENU_MARGIN, Math.min(value, limit - extent - MENU_MARGIN));
  const left = clamp(x + size.width <= viewport.width - MENU_MARGIN ? x : x - size.width, size.width, viewport.width);
  const available = viewport.height - 2 * MENU_MARGIN;
  if (size.height > available) return { left, top: MENU_MARGIN, maxHeight: available };
  const top = clamp(y + size.height <= viewport.height - MENU_MARGIN ? y : y - size.height, size.height, viewport.height);
  return { left, top, maxHeight: null };
}

/** Tamaño del lienzo del Graph: los estados más un margen para arrastrar más allá. */
export function graphExtent(positions: Vec2[]): { width: number; height: number } {
  const maxX = Math.max(0, ...positions.map((p) => p[0] + NODE_WIDTH + MARGIN));
  const maxY = Math.max(0, ...positions.map((p) => p[1] + NODE_HEIGHT + MARGIN));
  return { width: Math.max(MIN_SIZE.width, maxX), height: Math.max(MIN_SIZE.height, maxY) };
}
