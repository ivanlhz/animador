// Regiones de recorte (Clipping de Rive, F79) ya resueltas para pintar y para acertar: el trazado de la forma que
// recorta en coordenadas de artboard, para la pose que se esté mirando (con sus transformaciones animadas, sus
// restricciones y su deformación por huesos).
import { activeClips } from '../model/clips';
import type { BezierPath, SceneNode } from '../model/types';

/** Lo que deja ver un recorte: el interior de los trazados o, con invert, todo lo demás. */
export interface ClipRegion {
  /** Trazados de la forma que recorta, en coordenadas de artboard (regla nonzero). */
  paths: BezierPath[];
  invert: boolean;
}

/**
 * Mitad del lado (px) del rectángulo que, junto a los trazados y con Even-Odd, deja un recorte invertido. Es lo que
 * hace Rive (un trazado grande más el de la forma), así el Stage y el .riv dan lo mismo.
 */
export const INVERT_HALF_SIZE = 100000;

/** Recortes del nodo con la forma que los recorta resuelta; `pathsOf` da null si la forma ya no existe. */
export function clipRegionsOf(node: SceneNode, pathsOf: (sourceId: string) => BezierPath[] | null): ClipRegion[] {
  const regions: ClipRegion[] = [];
  for (const clip of activeClips(node)) {
    const paths = pathsOf(clip.sourceId!);
    if (paths) regions.push({ paths, invert: clip.invert });
  }
  return regions;
}

/** El rectángulo grande de un recorte invertido, como trazado cerrado. */
export function invertFramePath(): BezierPath {
  const h = INVERT_HALF_SIZE;
  const corners: [number, number][] = [[-h, -h], [h, -h], [h, h], [-h, h]];
  return { vertices: corners, inTangents: corners.map(() => [0, 0]), outTangents: corners.map(() => [0, 0]), closed: true };
}
