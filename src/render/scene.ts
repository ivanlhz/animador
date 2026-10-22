import { constrainedWorlds, hasConstraints } from '../geometry/constraints';
import { geometryToPaths } from '../geometry/shapes';
import { IDENTITY, multiply, transformToMatrix, type Matrix } from '../geometry/matrix';
import { trimPaths } from '../geometry/pathOps';
import { locateNode } from '../model/tree';
import type { Artboard, BezierPath, ImageNode, SceneNode, ShapeNode } from '../model/types';

export interface ShapeRenderItem {
  kind: 'shape';
  shape: ShapeNode;
  /** Matriz local → artboard. */
  matrix: Matrix;
  /** Opacidad acumulada de la cadena de padres. */
  opacity: number;
  /** Trazados en coordenadas locales, ya recortados por Trim Path. */
  paths: BezierPath[];
}

/** Una imagen se pinta con su bitmap de (0, 0) a su tamaño, bajo la matriz de su nodo. */
export interface ImageRenderItem {
  kind: 'image';
  image: ImageNode;
  matrix: Matrix;
  opacity: number;
}

export type RenderItem = ShapeRenderItem | ImageRenderItem;

/** El nodo que pinta un elemento de la lista. */
export const renderItemNode = (item: RenderItem): ShapeNode | ImageNode => (item.kind === 'shape' ? item.shape : item.image);

/** Aplana el árbol en orden de pintado (de abajo arriba). Omite lo oculto. */
export function buildRenderList(artboard: Artboard): RenderItem[] {
  const items: RenderItem[] = [];
  const worlds = worldsWithConstraints(artboard);
  const visit = (nodes: SceneNode[], parentMatrix: Matrix, parentOpacity: number) => {
    for (const node of nodes) {
      if (!node.visible) continue;
      const matrix = worlds?.get(node.id) ?? multiply(parentMatrix, transformToMatrix(node.transform));
      const opacity = parentOpacity * node.transform.opacity;
      if (node.type === 'group') {
        visit(node.children, matrix, opacity);
      } else if (node.type === 'image') {
        items.push({ kind: 'image', image: node, matrix, opacity });
      } else {
        // Los trazados se calculan al pedirlos: el Stage pinta un texto sin ellos.
        let paths: BezierPath[] | null = null;
        items.push({
          kind: 'shape',
          shape: node,
          matrix,
          opacity,
          get paths() {
            return (paths ??= trimPaths(geometryToPaths(node.geometry), node.trim));
          },
        });
      }
    }
  };
  visit(artboard.children, IDENTITY, 1);
  return items;
}

/** Matrices de mundo con las restricciones aplicadas; null si el artboard no tiene ninguna (entonces valen las del árbol). */
export function worldsWithConstraints(artboard: Artboard): Map<string, Matrix> | null {
  if (!worldsCache.has(artboard)) worldsCache.set(artboard, hasConstraints(artboard) ? constrainedWorlds(artboard) : null);
  return worldsCache.get(artboard)!;
}

/** Un artboard no cambia entre commits del store (se clona antes de editar) ni dentro de una pose: se calcula una vez. */
const worldsCache = new WeakMap<Artboard, Map<string, Matrix> | null>();

/** Matriz local → artboard de cualquier nodo (incluye la suya y las restricciones). */
export function worldMatrixOf(artboard: Artboard, nodeId: string): Matrix | null {
  const worlds = worldsWithConstraints(artboard);
  if (worlds) return worlds.get(nodeId) ?? null;
  const visit = (nodes: SceneNode[], parent: Matrix): Matrix | null => {
    for (const node of nodes) {
      const matrix = multiply(parent, transformToMatrix(node.transform));
      if (node.id === nodeId) return matrix;
      if (node.type === 'group') {
        const found = visit(node.children, matrix);
        if (found) return found;
      }
    }
    return null;
  };
  return visit(artboard.children, IDENTITY);
}

/** Matriz del padre de un nodo (artboard = identidad). */
export function parentMatrixOf(artboard: Artboard, nodeId: string): Matrix | null {
  const worlds = worldsWithConstraints(artboard);
  if (worlds) {
    const location = locateNode(artboard, nodeId);
    return location ? (location.parent ? worlds.get(location.parent.id)! : IDENTITY) : null;
  }
  const visit = (nodes: SceneNode[], parent: Matrix): Matrix | null => {
    for (const node of nodes) {
      if (node.id === nodeId) return parent;
      if (node.type === 'group') {
        const found = visit(node.children, multiply(parent, transformToMatrix(node.transform)));
        if (found) return found;
      }
    }
    return null;
  };
  return visit(artboard.children, IDENTITY);
}
