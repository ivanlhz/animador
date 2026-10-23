// Dónde está un trazado en el Stage mientras se editan sus vértices.
import { applyToVector, IDENTITY, invert, type Matrix } from '../geometry/matrix';
import { transformPath } from '../geometry/pathOps';
import { deformPaths, vertexPlacement } from '../geometry/skinning';
import type { Artboard, BezierPath, ShapeNode, Vec2 } from '../model/types';
import type { VertexRef } from '../model/vertexTracks';
import { artboardWorlds, worldMatrixOf } from './scene';

export interface VertexSpace {
  /**
   * Convierte un desplazamiento en el artboard (el del ratón) en el del vértice en el espacio del trazado. En un trazado
   * enlazado a huesos usa la matriz mezclada de ese vértice (sus pesos, los huesos como estén y el Bind), así que el
   * vértice deformado sigue al ratón también con los huesos fuera de reposo.
   */
  toLocalDelta: (vertex: VertexRef, delta: Vec2) => Vec2;
  /** Los trazados tal como se ven, en coordenadas del artboard y sin esquinas redondeadas: mismos vértices y mismo orden que la geometría. */
  paths: BezierPath[];
}

export function vertexSpace(artboard: Artboard, shape: ShapeNode): VertexSpace | null {
  if (shape.geometry.kind !== 'path') return null;
  const { paths } = shape.geometry;
  if (shape.skin) {
    const worlds = artboardWorlds(artboard);
    const boneWorld = (boneId: string) => worlds.get(boneId);
    const placement = vertexPlacement(shape.skin, boneWorld);
    return {
      toLocalDelta: (vertex, delta) => applyToVector(invert(placement(vertex.path, vertex.index)), delta),
      paths: deformPaths(paths, shape.skin, boneWorld),
    };
  }
  const world = worldMatrixOf(artboard, shape.id) ?? (IDENTITY as Matrix);
  const inverse = invert(world);
  return { toLocalDelta: (_, delta) => applyToVector(inverse, delta), paths: paths.map((path) => transformPath(path, world)) };
}
