// Gizmo de traslación por ejes (como el de Rive): flecha X hacia la derecha, flecha Y hacia arriba
// y un cuadrado en la esquina entre ambas para mover libre. Mide lo mismo en pantalla a cualquier zoom.
import { applyToPoint } from '../../geometry/matrix';
import { findNode } from '../../model/tree';
import type { Artboard, Vec2 } from '../../model/types';
import { worldMatrixOf } from '../../render/scene';
import type { Viewport } from '../../store/editorStore';
import { viewMatrix, worldBounds } from './stageGeometry';

/** Las flechas, el cuadrado libre y el anillo de rotación. */
export type GizmoPart = 'x' | 'y' | 'xy' | 'rotate';

/** Medidas en píxeles de pantalla. La flecha arranca fuera de la cruz del origen para no taparla. */
export const GIZMO = { start: 14, length: 72, head: 9, grab: 7, square: 11, squareAt: 22, ringRadius: 92, ringGrab: 6 } as const;

export interface TranslateAnchor {
  /** Dónde nacen las flechas, en pantalla. */
  point: Vec2;
  /** origin: el pivote del objeto (un solo seleccionado). center: el centro de la caja de la selección (varios). */
  kind: 'origin' | 'center';
}

/**
 * Punto de partida de las flechas. Un solo objeto: su punto de origen (pivote), no el centro de su caja.
 * Varios: el centro de la caja que envuelve a todos. Sin nada medible (grupo vacío): null.
 */
export function translateAnchor(artboard: Artboard, ids: string[], viewport: Viewport): TranslateAnchor | null {
  const view = viewMatrix(viewport);
  if (ids.length === 1) {
    const world = worldOrigin(artboard, ids[0]);
    return world ? { point: applyToPoint(view, world), kind: 'origin' } : null;
  }
  const boxes = ids.map((id) => worldBounds(artboard, id)).filter((b) => b !== null);
  if (boxes.length === 0) return null;
  const minX = Math.min(...boxes.map((b) => b.minX));
  const maxX = Math.max(...boxes.map((b) => b.maxX));
  const minY = Math.min(...boxes.map((b) => b.minY));
  const maxY = Math.max(...boxes.map((b) => b.maxY));
  return { point: applyToPoint(view, [(minX + maxX) / 2, (minY + maxY) / 2]), kind: 'center' };
}

/** El pivote del nodo en coordenadas de artboard. */
export function worldOrigin(artboard: Artboard, id: string): Vec2 | null {
  const node = findNode(artboard, id);
  const world = worldMatrixOf(artboard, id);
  return node && world ? applyToPoint(world, [node.transform.originX, node.transform.originY]) : null;
}

/** Puntas y cuadrado del gizmo en pantalla (el eje Y de la pantalla crece hacia abajo, la flecha Y va hacia arriba). */
export function gizmoGeometry(anchor: Vec2): { x: { from: Vec2; to: Vec2 }; y: { from: Vec2; to: Vec2 }; square: Vec2 } {
  const [ax, ay] = anchor;
  return {
    x: { from: [ax + GIZMO.start, ay], to: [ax + GIZMO.length, ay] },
    y: { from: [ax, ay - GIZMO.start], to: [ax, ay - GIZMO.length] },
    square: [ax + GIZMO.squareAt, ay - GIZMO.squareAt],
  };
}

function distanceToSegment([px, py]: Vec2, [x0, y0]: Vec2, [x1, y1]: Vec2): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
}

/**
 * Parte del gizmo bajo el puntero (pantalla). Prioridades: el cuadrado gana a las flechas porque queda
 * entre ambas; las flechas ganan al anillo donde se solapan (su punta llega casi a él); el anillo solo
 * responde en su franja. `withRing`: solo con un objeto y fuera del modo origen. `withArrows` es falso con un hueso
 * que no es raíz: su posición es la punta de su padre y solo se puede girar.
 */
export function hitTranslateGizmo(anchor: Vec2, screen: Vec2, withRing = false, withArrows = true): GizmoPart | null {
  const geometry = gizmoGeometry(anchor);
  const half = GIZMO.square / 2 + 2;
  if (withArrows) {
    if (Math.abs(screen[0] - geometry.square[0]) <= half && Math.abs(screen[1] - geometry.square[1]) <= half) return 'xy';
    if (distanceToSegment(screen, geometry.x.from, [geometry.x.to[0] + GIZMO.head, geometry.x.to[1]]) <= GIZMO.grab) return 'x';
    if (distanceToSegment(screen, geometry.y.from, [geometry.y.to[0], geometry.y.to[1] - GIZMO.head]) <= GIZMO.grab) return 'y';
  }
  if (withRing && Math.abs(Math.hypot(screen[0] - anchor[0], screen[1] - anchor[1]) - GIZMO.ringRadius) <= GIZMO.ringGrab) return 'rotate';
  return null;
}

/** Movimiento del puntero en el mundo limitado al eje de la flecha agarrada (ejes del mundo). */
export function constrainToAxis(delta: Vec2, part: Exclude<GizmoPart, 'rotate'>): Vec2 {
  return [part === 'y' ? 0 : delta[0], part === 'x' ? 0 : delta[1]];
}
