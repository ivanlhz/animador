// Alinear y distribuir (Align de Rive). Trabaja con las cajas de la selección
// en coordenadas del artboard y devuelve el desplazamiento de cada nodo en su
// propio espacio de padre, que es donde vive transform.x / y.
import { applyToPoint, applyToVector, invert } from '../geometry/matrix';
import { EMPTY_BOUNDS, isEmptyBounds, unionBounds, type Bounds } from '../geometry/pathOps';
import { parentMatrixOf, worldMatrixOf } from '../render/scene';
import { localBounds } from './editing';
import { locateNode } from './tree';
import type { Artboard, Vec2 } from './types';

export const ALIGN_ACTIONS = ['left', 'centerH', 'right', 'top', 'middleV', 'bottom', 'distributeH', 'distributeV'] as const;
export type AlignAction = (typeof ALIGN_ACTIONS)[number];

export interface AlignMove {
  id: string;
  /**
   * Desplazamiento en el espacio del padre del nodo. Un componente es 0 cuando
   * la acción no lo toca (así Animate no crea keys de más); en un grupo
   * girado, mover en horizontal por pantalla cambia x e y a la vez.
   */
  dx: number;
  dy: number;
}

/** Caja visible del nodo (con su trazo) en coordenadas del artboard. */
export function worldBounds(artboard: Artboard, nodeId: string): Bounds | null {
  const location = locateNode(artboard, nodeId);
  const world = worldMatrixOf(artboard, nodeId);
  if (!location || !world) return null;
  const local = localBounds(location.node, world);
  if (isEmptyBounds(local)) return null;
  const corners: Vec2[] = [
    [local.minX, local.minY],
    [local.maxX, local.minY],
    [local.maxX, local.maxY],
    [local.minX, local.maxY],
  ].map((p) => applyToPoint(world, p as Vec2));
  return corners.reduce<Bounds>(
    (b, [x, y]) => ({ minX: Math.min(b.minX, x), minY: Math.min(b.minY, y), maxX: Math.max(b.maxX, x), maxY: Math.max(b.maxY, y) }),
    { ...EMPTY_BOUNDS },
  );
}

/** Quita de la selección los nodos cuyo grupo ancestro también está seleccionado: ya se mueven con él. */
function withoutSelectedDescendants(artboard: Artboard, ids: string[]): string[] {
  const selected = new Set(ids);
  return ids.filter((id) => !locateNode(artboard, id)?.ancestors.some((ancestor) => selected.has(ancestor.id)));
}

const EPSILON = 1e-9;

/**
 * Movimientos que hacen la acción pedida. Con un solo elemento se alinea
 * respecto al artboard; con varios, respecto a la caja que los envuelve.
 * Distribuir reparte espacios iguales entre los bordes y deja fijos los extremos.
 */
export function alignDeltas(artboard: Artboard, ids: string[], action: AlignAction): AlignMove[] {
  const items = withoutSelectedDescendants(artboard, ids).flatMap((id) => {
    const bounds = worldBounds(artboard, id);
    return bounds ? [{ id, bounds }] : [];
  });
  if (items.length === 0) return [];

  const horizontal = action === 'left' || action === 'centerH' || action === 'right' || action === 'distributeH';
  const min = (b: Bounds) => (horizontal ? b.minX : b.minY);
  const max = (b: Bounds) => (horizontal ? b.maxX : b.maxY);

  // Desplazamiento en el espacio del artboard, por nodo.
  const shifts = new Map<string, number>();
  if (action === 'distributeH' || action === 'distributeV') {
    if (items.length < 3) return [];
    const sorted = [...items].sort((a, b) => min(a.bounds) + max(a.bounds) - (min(b.bounds) + max(b.bounds)));
    const span = max(sorted[sorted.length - 1].bounds) - min(sorted[0].bounds);
    const used = sorted.reduce((sum, item) => sum + max(item.bounds) - min(item.bounds), 0);
    const gap = (span - used) / (sorted.length - 1);
    let cursor = min(sorted[0].bounds);
    for (const item of sorted) {
      shifts.set(item.id, cursor - min(item.bounds));
      cursor += max(item.bounds) - min(item.bounds) + gap;
    }
  } else {
    const reference: Bounds =
      items.length === 1
        ? { minX: 0, minY: 0, maxX: artboard.width, maxY: artboard.height }
        : items.reduce((acc, item) => unionBounds(acc, item.bounds), { ...EMPTY_BOUNDS });
    for (const item of items) {
      const target =
        action === 'left' || action === 'top'
          ? min(reference) - min(item.bounds)
          : action === 'right' || action === 'bottom'
            ? max(reference) - max(item.bounds)
            : (min(reference) + max(reference)) / 2 - (min(item.bounds) + max(item.bounds)) / 2;
      shifts.set(item.id, target);
    }
  }

  const moves: AlignMove[] = [];
  for (const [id, shift] of shifts) {
    if (Math.abs(shift) < EPSILON) continue;
    const parent = parentMatrixOf(artboard, id);
    if (!parent) continue;
    const local = applyToVector(invert(parent), horizontal ? [shift, 0] : [0, shift]);
    moves.push({ id, dx: Math.abs(local[0]) < EPSILON ? 0 : local[0], dy: Math.abs(local[1]) < EPSILON ? 0 : local[1] });
  }
  return moves;
}
