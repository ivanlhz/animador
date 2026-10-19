// Operaciones puras de consulta y edición del árbol de nodos.
// Las funciones de edición mutan el borrador que reciben: el store clona el
// documento antes de llamarlas (ver store/history.ts).
import type { Artboard, GroupNode, SceneNode, ShapeNode } from './types';

export interface NodeLocation {
  node: SceneNode;
  /** Array que contiene al nodo (children del artboard o del grupo). */
  siblings: SceneNode[];
  index: number;
  parent: GroupNode | null;
  /** Cadena de grupos desde la raíz hasta el padre, ambos incluidos. */
  ancestors: GroupNode[];
}

export function locateNode(artboard: Artboard, nodeId: string): NodeLocation | null {
  const visit = (siblings: SceneNode[], ancestors: GroupNode[]): NodeLocation | null => {
    for (let index = 0; index < siblings.length; index++) {
      const node = siblings[index];
      if (node.id === nodeId) {
        return { node, siblings, index, parent: ancestors[ancestors.length - 1] ?? null, ancestors };
      }
      if (node.type === 'group') {
        const found = visit(node.children, [...ancestors, node]);
        if (found) return found;
      }
    }
    return null;
  };
  return visit(artboard.children, []);
}

export function findNode(artboard: Artboard, nodeId: string): SceneNode | null {
  return locateNode(artboard, nodeId)?.node ?? null;
}

export function findShape(artboard: Artboard, nodeId: string): ShapeNode | null {
  const node = findNode(artboard, nodeId);
  return node?.type === 'shape' ? node : null;
}

export function walkNodes(nodes: SceneNode[], visit: (node: SceneNode) => void): void {
  for (const node of nodes) {
    visit(node);
    if (node.type === 'group') walkNodes(node.children, visit);
  }
}

export function collectNodeIds(nodes: SceneNode[]): Set<string> {
  const ids = new Set<string>();
  walkNodes(nodes, (node) => ids.add(node.id));
  return ids;
}

export function removeNode(artboard: Artboard, nodeId: string): SceneNode | null {
  const location = locateNode(artboard, nodeId);
  if (!location) return null;
  location.siblings.splice(location.index, 1);
  const removedIds = collectNodeIds([location.node]);
  for (const animation of artboard.animations) {
    animation.tracks = animation.tracks.filter((track) => !removedIds.has(track.nodeId));
  }
  return location.node;
}

/** Mueve un nodo dentro de su lista de hermanos. delta > 0 lo sube (se pinta encima). */
export function shiftNode(artboard: Artboard, nodeId: string, delta: number): void {
  const location = locateNode(artboard, nodeId);
  if (!location) return;
  const target = Math.max(0, Math.min(location.siblings.length - 1, location.index + delta));
  if (target === location.index) return;
  location.siblings.splice(location.index, 1);
  location.siblings.splice(target, 0, location.node);
}

/**
 * Mueve un nodo al contenedor indicado (null = raíz del artboard) en la posición dada.
 * No permite meter un grupo dentro de sí mismo.
 */
export function moveNodeTo(artboard: Artboard, nodeId: string, parentId: string | null, index: number): boolean {
  const location = locateNode(artboard, nodeId);
  if (!location) return false;
  let targetList: SceneNode[];
  if (parentId === null) {
    targetList = artboard.children;
  } else {
    const parent = findNode(artboard, parentId);
    if (!parent || parent.type !== 'group') return false;
    if (collectNodeIds([location.node]).has(parentId)) return false;
    targetList = parent.children;
  }
  location.siblings.splice(location.index, 1);
  const adjusted = targetList === location.siblings && index > location.index ? index - 1 : index;
  targetList.splice(Math.max(0, Math.min(targetList.length, adjusted)), 0, location.node);
  return true;
}
