// Geometría del State Machine Graph: cajas de los estados y flechas entre ellas.
import { graphEdges } from '../../model/stateMachine';
import type { StateMachineLayer, Vec2 } from '../../model/types';

export const NODE_WIDTH = 136;
export const NODE_HEIGHT = 40;
/** Separación de cada flecha respecto al eje cuando hay transiciones en ambos sentidos. */
const PARALLEL_OFFSET = 14;
/** Radio del círculo con la dirección (o el contador) en el centro de cada flecha. */
export const EDGE_INDICATOR_RADIUS = 8;
/** Diámetro del asa de la que se arrastra una transición. */
export const HANDLE_SIZE = 16;
/** Distancia al borde, por fuera, a la que aparece el asa. */
export const HANDLE_REACH = 20;
/** Por dentro del estado el asa solo aparece pegada al borde: el resto arrastra el nodo. */
const HANDLE_INSIDE = 8;
const MARGIN = 400;
const MIN_SIZE = { width: 1200, height: 600 };

export interface EdgeGeometry {
  start: Vec2;
  end: Vec2;
  mid: Vec2;
  /** Dirección de la flecha en grados (0 = hacia la derecha, 90 = hacia abajo). */
  angle: number;
}

/** Punto del borde de la caja (centrada en `center`) en la dirección (dx, dy). */
function boxBorder(center: Vec2, dx: number, dy: number): Vec2 {
  const scale = Math.min(dx === 0 ? Infinity : NODE_WIDTH / 2 / Math.abs(dx), dy === 0 ? Infinity : NODE_HEIGHT / 2 / Math.abs(dy));
  return [center[0] + dx * scale, center[1] + dy * scale];
}

/** Tramo [t0, t1] de la recta origin + t·dir dentro de la caja centrada en `center`; null si no la toca. */
function lineInBox(origin: Vec2, dir: Vec2, center: Vec2): [number, number] | null {
  let t0 = -Infinity;
  let t1 = Infinity;
  const half = [NODE_WIDTH / 2, NODE_HEIGHT / 2];
  for (const axis of [0, 1]) {
    const low = center[axis] - half[axis] - origin[axis];
    const high = center[axis] + half[axis] - origin[axis];
    if (Math.abs(dir[axis]) < 1e-9) {
      if (low > 0 || high < 0) return null;
      continue;
    }
    const [enter, exit] = [low / dir[axis], high / dir[axis]].sort((x, y) => x - y);
    t0 = Math.max(t0, enter);
    t1 = Math.min(t1, exit);
  }
  return t0 <= t1 ? [t0, t1] : null;
}

/** Flecha entre dos estados (posición = esquina superior izquierda de su caja). */
export function edgeGeometry(from: Vec2, to: Vec2, bidirectional: boolean): EdgeGeometry {
  const a: Vec2 = [from[0] + NODE_WIDTH / 2, from[1] + NODE_HEIGHT / 2];
  const b: Vec2 = [to[0] + NODE_WIDTH / 2, to[1] + NODE_HEIGHT / 2];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < 1e-6) return { start: a, end: a, mid: a, angle: 0 };
  const dx = (b[0] - a[0]) / length;
  const dy = (b[1] - a[1]) / length;
  // Normal a la derecha del sentido de la flecha: ida y vuelta quedan a lados opuestos.
  const offset: Vec2 = bidirectional ? [-dy * PARALLEL_OFFSET, dx * PARALLEL_OFFSET] : [0, 0];
  const origin: Vec2 = [a[0] + offset[0], a[1] + offset[1]];
  const at = (t: number): Vec2 => [origin[0] + dx * t, origin[1] + dy * t];
  // La línea desplazada sale por el borde real de la caja origen y entra por el de la destino.
  const inA = lineInBox(origin, [dx, dy], a);
  const inB = lineInBox(origin, [dx, dy], b);
  const start = inA ? at(inA[1]) : boxBorder(origin, dx, dy);
  const end = inB ? at(inB[0]) : boxBorder([b[0] + offset[0], b[1] + offset[1]], -dx, -dy);
  return { start, end, mid: [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2], angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}

interface PlacedState {
  id: string;
  position: Vec2;
}

export interface HandleSpot {
  stateId: string;
  /** Punto del borde del estado donde se dibuja el asa. */
  at: Vec2;
}

/**
 * Asa de Rive: al acercar el cursor al borde de un estado aparece un círculo en el
 * punto del borde más cercano, y de él se arrastra la transición. Por fuera vale
 * hasta HANDLE_REACH; por dentro, solo pegado al borde. Gana el estado más cercano.
 */
export function handleNear(states: PlacedState[], [px, py]: Vec2, exclude: ReadonlySet<string> = new Set()): HandleSpot | null {
  let best: { spot: HandleSpot; distance: number } | null = null;
  for (const { id, position } of states) {
    if (exclude.has(id)) continue;
    const [x, y] = position;
    const right = x + NODE_WIDTH;
    const bottom = y + NODE_HEIGHT;
    const inside = px >= x && px <= right && py >= y && py <= bottom;
    let at: Vec2;
    let distance: number;
    if (inside) {
      const edges: [number, Vec2][] = [
        [px - x, [x, py]],
        [right - px, [right, py]],
        [py - y, [px, y]],
        [bottom - py, [px, bottom]],
      ];
      [distance, at] = edges.reduce((min, edge) => (edge[0] < min[0] ? edge : min));
      if (distance > HANDLE_INSIDE) continue;
    } else {
      at = [Math.min(Math.max(px, x), right), Math.min(Math.max(py, y), bottom)];
      distance = Math.hypot(px - at[0], py - at[1]);
      if (distance > HANDLE_REACH) continue;
    }
    if (!best || distance < best.distance) best = { spot: { stateId: id, at }, distance };
  }
  return best?.spot ?? null;
}

/** Final de la flecha provisional sobre un destino: el punto de su borde en la línea que viene de `from`. */
export function draftEnd(from: Vec2, targetPosition: Vec2): Vec2 {
  const center: Vec2 = [targetPosition[0] + NODE_WIDTH / 2, targetPosition[1] + NODE_HEIGHT / 2];
  const dx = from[0] - center[0];
  const dy = from[1] - center[1];
  if (dx === 0 && dy === 0) return center;
  return boxBorder(center, dx, dy);
}

/** Asa fija (estado seleccionado o sin salidas): en el centro del borde derecho. */
export function restingHandlePoint([x, y]: Vec2): Vec2 {
  return [x + NODE_WIDTH, y + NODE_HEIGHT / 2];
}

/** Estado bajo el punto; si se solapan, el que se pinta encima (el último). */
export function stateAtPoint(states: PlacedState[], [px, py]: Vec2): string | null {
  for (let i = states.length - 1; i >= 0; i--) {
    const [x, y] = states[i].position;
    if (px >= x && px <= x + NODE_WIDTH && py >= y && py <= y + NODE_HEIGHT) return states[i].id;
  }
  return null;
}

/** Estados cuya caja toca el rectángulo definido por dos esquinas cualesquiera (intersección, como el marquee del Stage). */
export function statesInRect(states: PlacedState[], a: Vec2, b: Vec2): string[] {
  const [minX, maxX] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
  const [minY, maxY] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  return states.filter(({ position: [x, y] }) => x <= maxX && x + NODE_WIDTH >= minX && y <= maxY && y + NODE_HEIGHT >= minY).map((s) => s.id);
}

/**
 * Transiciones cuyo indicador (el círculo del centro de la flecha, que es también su asa de clic) toca el
 * rectángulo, aunque solo lo roce. Una flecha con varias transiciones entre los mismos estados tiene un solo
 * círculo y las selecciona todas.
 */
export function transitionsInRect(layer: StateMachineLayer, a: Vec2, b: Vec2): string[] {
  const [minX, maxX] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
  const [minY, maxY] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  const positions = new Map(layer.states.map((s) => [s.id, s.position]));
  return graphEdges(layer).flatMap((edge) => {
    const from = positions.get(edge.fromId);
    const to = positions.get(edge.toId);
    if (!from || !to) return [];
    const [mx, my] = edgeGeometry(from, to, edge.bidirectional).mid;
    const nearestX = Math.min(Math.max(mx, minX), maxX);
    const nearestY = Math.min(Math.max(my, minY), maxY);
    return Math.hypot(mx - nearestX, my - nearestY) <= EDGE_INDICATOR_RADIUS ? edge.transitionIds : [];
  });
}

/** Estados que arrastra un gesto: solo los que quedan seleccionados (un Shift+clic que quita el estado pulsado no lo mueve). */
export function draggedStates<T extends { id: string }>(states: T[], selectedIds: string[]): T[] {
  return states.filter((s) => selectedIds.includes(s.id));
}

/** Hueco mínimo entre cajas para que una transición de ida y otra de vuelta se lean con su indicador. */
const SLOT_GAP = 80;
const SLOT_STEP: Vec2 = [NODE_WIDTH + 100, NODE_HEIGHT + 100];
const SLOT_ORIGIN: Vec2 = [260, 60];
const SLOT_GRID = 8;

/**
 * Hueco para un estado nuevo creado con el botón +: la casilla libre más cercana a la
 * derecha de Entry en una rejilla que deja al menos SLOT_GAP con cualquier otro estado.
 */
export function freeStatePosition(positions: Vec2[]): Vec2 {
  const gap = (a: Vec2, b: Vec2) => Math.max(Math.abs(a[0] - b[0]) - NODE_WIDTH, Math.abs(a[1] - b[1]) - NODE_HEIGHT);
  const candidates: Vec2[] = [];
  for (let row = 0; row < SLOT_GRID; row++) {
    for (let column = 0; column < SLOT_GRID; column++) candidates.push([SLOT_ORIGIN[0] + column * SLOT_STEP[0], SLOT_ORIGIN[1] + row * SLOT_STEP[1]]);
  }
  const distance = (c: Vec2) => Math.hypot(c[0] - SLOT_ORIGIN[0], c[1] - SLOT_ORIGIN[1]);
  candidates.sort((a, b) => distance(a) - distance(b));
  return candidates.find((c) => positions.every((p) => gap(p, c) >= SLOT_GAP)) ?? [SLOT_ORIGIN[0], Math.max(0, ...positions.map((p) => p[1])) + SLOT_STEP[1]];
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
