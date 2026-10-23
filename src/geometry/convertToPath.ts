// "Convertir en trazado": la geometría procedural como trazados de la pluma, con el mismo dibujo.
import type { BezierPath, Geometry } from '../model/types';
import { ellipsePath, rawPolygonPath, rawRectanglePath, rawStarPath } from './shapes';

type Procedural = Extract<Geometry, { kind: 'rectangle' | 'ellipse' | 'polygon' | 'star' }>;

/** Formas que se pueden convertir: las que tienen una descripción procedural (no un trazado ni un texto). */
export function isProcedural(geometry: Geometry): geometry is Procedural {
  return geometry.kind === 'rectangle' || geometry.kind === 'ellipse' || geometry.kind === 'polygon' || geometry.kind === 'star';
}

/** Sin esquinas redondeadas no hace falta el arreglo de radios (los documentos no escriben campos de más). */
function withoutZeroRadii(path: BezierPath): BezierPath {
  return path.radii?.some((radius) => radius > 0) ? path : { ...path, radii: undefined };
}

/**
 * Los trazados con los que se pinta una forma procedural. La elipse lleva sus curvas ya hechas; el rectángulo, el polígono
 * y la estrella conservan el radio de esquina como `radii` por vértice, así que siguen siendo editables (F56) y se pintan igual.
 */
export function proceduralToPaths(geometry: Geometry): BezierPath[] | null {
  switch (geometry.kind) {
    case 'rectangle':
      return [withoutZeroRadii(rawRectanglePath(geometry.width, geometry.height, geometry.cornerRadius))];
    case 'ellipse':
      return [ellipsePath(geometry.width, geometry.height)];
    case 'polygon':
      return [withoutZeroRadii(rawPolygonPath(geometry.points, geometry.radius, geometry.cornerRadius))];
    case 'star':
      return [withoutZeroRadii(rawStarPath(geometry.points, geometry.outerRadius, geometry.innerRadius, geometry.cornerRadius))];
    default:
      return null;
  }
}
