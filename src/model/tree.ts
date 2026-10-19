// Operaciones puras de consulta y edición del árbol de nodos.
// Las funciones de edición mutan el borrador que reciben: el store clona el
// documento antes de llamarlas (EditorStore.updateDocument).
import type { Artboard, GroupNode, SceneNode } from './types';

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

/**
 * Ids de las filas de Hierarchy tal y como se ven, de arriba abajo: lo que se
 * pinta encima va primero y los hijos de un grupo plegado no cuentan.
 */
export function visibleNodeIds(artboard: Artboard, collapsed: ReadonlySet<string>): string[] {
  const ids: string[] = [];
  const visit = (nodes: SceneNode[]) => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      const node = nodes[i];
      ids.push(node.id);
      if (node.type === 'group' && !collapsed.has(node.id)) visit(node.children);
    }
  };
  visit(artboard.children);
  return ids;
}

/** Filas entre dos ids (ambos incluidos, en el orden de la lista); null si alguno no está en ella. */
export function rangeBetween(order: readonly string[], from: string, to: string): string[] | null {
  const a = order.indexOf(from);
  const b = order.indexOf(to);
  if (a < 0 || b < 0) return null;
  return order.slice(Math.min(a, b), Math.max(a, b) + 1);
}

/** Ids de los nodos bloqueados, por sí mismos o porque algún grupo ancestro lo está. */
export function lockedNodeIds(artboard: Artboard): Set<string> {
  const ids = new Set<string>();
  const visit = (nodes: SceneNode[], inherited: boolean) => {
    for (const node of nodes) {
      const locked = inherited || node.locked === true;
      if (locked) ids.add(node.id);
      if (node.type === 'group') visit(node.children, locked);
    }
  };
  visit(artboard.children, false);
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

export type ReorderMode = 'front' | 'forward' | 'backward' | 'back';

/**
 * Nuevo orden de una lista de hermanos (el último se pinta encima). Los
 * seleccionados conservan su orden relativo; los que ya están en el extremo
 * no se mueven más.
 */
export function reorderList<T>(items: T[], isSelected: (item: T) => boolean, mode: ReorderMode): T[] {
  const result = [...items];
  const swap = (a: number, b: number) => {
    [result[a], result[b]] = [result[b], result[a]];
  };
  switch (mode) {
    case 'front':
      return [...items.filter((item) => !isSelected(item)), ...items.filter(isSelected)];
    case 'back':
      return [...items.filter(isSelected), ...items.filter((item) => !isSelected(item))];
    case 'forward':
      for (let i = result.length - 2; i >= 0; i--) if (isSelected(result[i]) && !isSelected(result[i + 1])) swap(i, i + 1);
      return result;
    case 'backward':
      for (let i = 1; i < result.length; i++) if (isSelected(result[i]) && !isSelected(result[i - 1])) swap(i, i - 1);
      return result;
  }
}

/** Cambia el orden de pintado de los nodos indicados dentro de cada lista de hermanos. Devuelve true si algo cambió. */
export function reorderNodes(artboard: Artboard, nodeIds: string[], mode: ReorderMode): boolean {
  const selected = new Set(nodeIds);
  const lists = new Set<SceneNode[]>();
  for (const id of nodeIds) {
    const location = locateNode(artboard, id);
    if (location) lists.add(location.siblings);
  }
  let changed = false;
  for (const list of lists) {
    const next = reorderList(list, (node) => selected.has(node.id), mode);
    if (next.some((node, i) => node !== list[i])) {
      list.splice(0, list.length, ...next);
      changed = true;
    }
  }
  return changed;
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
