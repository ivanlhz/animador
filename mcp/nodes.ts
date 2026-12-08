// Referencias a nodos y animaciones por id o por nombre, tiempos en fotogramas o segundos, y la descripción de un nodo que ve el agente.
import { worldBounds } from '../src/model/align';
import { isContainer, walkNodes } from '../src/model/tree';
import type { Animation, Artboard, SceneNode } from '../src/model/types';

export function resolveNode(artboard: Artboard, reference: string): SceneNode {
  const matches: SceneNode[] = [];
  walkNodes(artboard.children, (node) => {
    if (node.id === reference) matches.unshift(node);
    else if (node.name === reference) matches.push(node);
  });
  if (matches[0]?.id === reference) return matches[0];
  if (matches.length === 1) return matches[0];
  if (matches.length === 0) throw new Error(`No hay ningún nodo "${reference}". tree_get lista los ids y los nombres.`);
  throw new Error(`"${reference}" nombra ${matches.length} nodos (${matches.map((n) => n.id).join(', ')}): usa el id.`);
}

/** Por id o por nombre; sin referencia, la única animación (o ninguna si no hay; varias exigen elegir). */
export function resolveAnimation(artboard: Artboard, reference: string | undefined, required: boolean): Animation | null {
  const animations = artboard.animations;
  if (reference === undefined) {
    if (animations.length === 1) return animations[0];
    if (animations.length === 0 && !required) return null;
    throw new Error(animations.length === 0 ? 'No hay animaciones: crea una con animation_create.' : `Hay ${animations.length} animaciones (${animations.map((a) => a.name).join(', ')}): indica cuál.`);
  }
  const found = animations.find((a) => a.id === reference) ?? animations.find((a) => a.name === reference);
  if (!found) throw new Error(`No hay ninguna animación "${reference}". Hay: ${animations.map((a) => a.name).join(', ') || 'ninguna'}.`);
  return found;
}

/** Fotograma de un instante dado en fotogramas o en segundos (segundos x fps, sin recorrer el bucle). Sin nada, el 0. */
export function resolveFrame(animation: Animation | null, when: { frame?: number; seconds?: number }, round: boolean): number {
  if (when.frame !== undefined && when.seconds !== undefined) throw new Error('Indica frame o seconds, no los dos.');
  if (when.seconds !== undefined && !animation) throw new Error('Para usar seconds hace falta una animación (fija los fps).');
  const frame = when.frame ?? (when.seconds !== undefined ? when.seconds * animation!.fps : 0);
  if (frame < 0) throw new Error('El instante no puede ser negativo.');
  return round ? Math.round(frame) : frame;
}

export interface NodeInfo {
  id: string;
  name: string;
  type: SceneNode['type'];
  parent: string | null;
  depth: number;
  visible: boolean;
  /** Origen (pivote) en las coordenadas del propio nodo. */
  pivot: [number, number];
  /** Caja visible [minX, minY, maxX, maxY] en coordenadas del artboard, o null si no pinta nada. */
  bbox: [number, number, number, number] | null;
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  opacity: number;
}

/** Todos los nodos del artboard, de arriba abajo del árbol (el primero de cada grupo detrás), con su pivote y su caja. */
export function describeNodes(artboard: Artboard, root?: SceneNode): NodeInfo[] {
  const list: NodeInfo[] = [];
  const visit = (nodes: SceneNode[], parent: string | null, depth: number) => {
    for (const node of nodes) {
      const bounds = worldBounds(artboard, node.id);
      const t = node.transform;
      list.push({
        id: node.id,
        name: node.name,
        type: node.type,
        parent,
        depth,
        visible: node.visible,
        pivot: [t.originX, t.originY],
        bbox: bounds ? [bounds.minX, bounds.minY, bounds.maxX, bounds.maxY] : null,
        x: t.x,
        y: t.y,
        scaleX: t.scaleX,
        scaleY: t.scaleY,
        rotation: t.rotation,
        opacity: t.opacity,
      });
      if (isContainer(node)) visit(node.children, node.id, depth + 1);
    }
  };
  if (root) visit([root], null, 0);
  else visit(artboard.children, null, 0);
  return list;
}
