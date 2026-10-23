// Dónde está un trazado en el Stage mientras se editan sus vértices.
import { IDENTITY, type Matrix } from '../geometry/matrix';
import { transformPath } from '../geometry/pathOps';
import { deformPaths } from '../geometry/skinning';
import type { Artboard, BezierPath, ShapeNode } from '../model/types';
import { artboardWorlds, worldMatrixOf } from './scene';

export interface VertexSpace {
  /**
   * Matriz local → artboard con la que se pasan los arrastres al espacio del trazado. En un trazado enlazado a huesos es
   * la del Bind: los vértices se editan en la pose de reposo, y fuera de ella el vértice se mueve lo mismo pero los
   * huesos lo deforman.
   */
  matrix: Matrix;
  /** Los trazados tal como se ven, en coordenadas del artboard y sin esquinas redondeadas: mismos vértices y mismo orden que la geometría. */
  paths: BezierPath[];
}

export function vertexSpace(artboard: Artboard, shape: ShapeNode): VertexSpace | null {
  if (shape.geometry.kind !== 'path') return null;
  const { paths } = shape.geometry;
  if (shape.skin) {
    const worlds = artboardWorlds(artboard);
    return { matrix: shape.skin.bind, paths: deformPaths(paths, shape.skin, (boneId) => worlds.get(boneId)) };
  }
  const world = worldMatrixOf(artboard, shape.id) ?? IDENTITY;
  return { matrix: world, paths: paths.map((path) => transformPath(path, world)) };
}
