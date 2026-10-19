import { geometryToPaths } from '../geometry/shapes';
import { IDENTITY, multiply, transformToMatrix, type Matrix } from '../geometry/matrix';
import { trimPaths } from '../geometry/pathOps';
import type { Artboard, BezierPath, SceneNode, ShapeNode } from '../model/types';

export interface RenderItem {
  shape: ShapeNode;
  /** Matriz local → artboard. */
  matrix: Matrix;
  /** Opacidad acumulada de la cadena de padres. */
  opacity: number;
  /** Trazados en coordenadas locales, ya recortados por Trim Path. */
  paths: BezierPath[];
}

/** Aplana el árbol en orden de pintado (de abajo arriba). Omite lo oculto. */
export function buildRenderList(artboard: Artboard): RenderItem[] {
  const items: RenderItem[] = [];
  const visit = (nodes: SceneNode[], parentMatrix: Matrix, parentOpacity: number) => {
    for (const node of nodes) {
      if (!node.visible) continue;
      const matrix = multiply(parentMatrix, transformToMatrix(node.transform));
      const opacity = parentOpacity * node.transform.opacity;
      if (node.type === 'group') {
        visit(node.children, matrix, opacity);
      } else {
        // Los trazados se calculan al pedirlos: el Stage pinta un texto sin ellos.
        let paths: BezierPath[] | null = null;
        items.push({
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

/** Matriz local → artboard de cualquier nodo (incluye la suya). */
export function worldMatrixOf(artboard: Artboard, nodeId: string): Matrix | null {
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
