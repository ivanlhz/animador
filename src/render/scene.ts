import { constrainedWorlds, hasConstraints } from '../geometry/constraints';
import { geometryToPaths, roundCorners } from '../geometry/shapes';
import { IDENTITY, invert, multiply, transformToMatrix, type Matrix } from '../geometry/matrix';
import { transformPath, trimPaths } from '../geometry/pathOps';
import { deformPaths } from '../geometry/skinning';
import { canBeClipSource } from '../model/clips';
import { firstFill, IDENTITY_TRIM, shapeTrim, trimEffectOf } from '../model/paints';
import { findNode, isContainer, locateNode } from '../model/tree';
import type { Artboard, BezierPath, ImageNode, SceneNode, ShapeNode } from '../model/types';
import { clipRegionsOf, type ClipRegion } from './clipping';

export interface ShapeRenderItem {
  kind: 'shape';
  shape: ShapeNode;
  /** Matriz local → artboard. */
  matrix: Matrix;
  /** Opacidad acumulada de la cadena de padres. */
  opacity: number;
  /** Trazados en coordenadas locales, ya recortados por Trim Path. */
  paths: BezierPath[];
  /** Recortes que le afectan: los suyos y los de sus ancestros (F79); se intersecan. */
  clips: ClipRegion[];
}

/** Una imagen se pinta con su bitmap de (0, 0) a su tamaño, bajo la matriz de su nodo. */
export interface ImageRenderItem {
  kind: 'image';
  image: ImageNode;
  matrix: Matrix;
  opacity: number;
  clips: ClipRegion[];
}

export type RenderItem = ShapeRenderItem | ImageRenderItem;

/** El nodo que pinta un elemento de la lista. */
export const renderItemNode = (item: RenderItem): ShapeNode | ImageNode => (item.kind === 'shape' ? item.shape : item.image);

/** Aplana el árbol en orden de pintado (de abajo arriba). Omite lo oculto. */
export function buildRenderList(artboard: Artboard): RenderItem[] {
  const items: RenderItem[] = [];
  const worlds = worldsWithConstraints(artboard);
  const visit = (nodes: SceneNode[], parentMatrix: Matrix, parentOpacity: number, parentClips: ClipRegion[]) => {
    for (const node of nodes) {
      if (!node.visible) continue;
      const matrix = worlds?.get(node.id) ?? multiply(parentMatrix, transformToMatrix(node.transform));
      const opacity = parentOpacity * node.transform.opacity;
      const own = node.clips?.length ? clipRegionsOf(node, (sourceId) => clipSourcePaths(artboard, sourceId)) : [];
      const clips = own.length ? [...parentClips, ...own] : parentClips;
      if (isContainer(node)) {
        visit(node.children, matrix, opacity, clips);
      } else if (node.type === 'image') {
        items.push({ kind: 'image', image: node, matrix, opacity, clips });
      } else {
        // Los trazados se calculan al pedirlos: el Stage pinta un texto sin ellos.
        let paths: BezierPath[] | null = null;
        items.push({
          kind: 'shape',
          shape: node,
          matrix,
          opacity,
          clips,
          get paths() {
            return (paths ??= trimPaths(shapePaths(artboard, node, matrix), shapeTrim(node) ?? IDENTITY_TRIM));
          },
        });
      }
    }
  };
  visit(artboard.children, IDENTITY, 1, []);
  return items;
}

/**
 * Trazado de la forma que recorta, en coordenadas de artboard y en la pose de este artboard (su matriz de mundo con
 * restricciones y, si está enlazada a huesos, deformado). Vale aunque la forma esté oculta, como en Rive. El Trim Path
 * cuenta cuando el relleno está activo (medido en el runtime 2.45.0: el TrimPath cuelga del Fill y ClippingShape usa el
 * trazado ya recortado de los Fill); con el relleno apagado no se exporta y el recorte usa el trazado entero. null si el
 * nodo no existe o no puede recortar.
 */
export function clipSourcePaths(artboard: Artboard, sourceId: string): BezierPath[] | null {
  let cache = clipPathsCache.get(artboard);
  if (!cache) clipPathsCache.set(artboard, (cache = new Map()));
  if (!cache.has(sourceId)) {
    const source = findNode(artboard, sourceId);
    const world = source && canBeClipSource(source) ? artboardWorlds(artboard).get(sourceId) : undefined;
    cache.set(sourceId, source && world && canBeClipSource(source) ? trimPaths(shapePaths(artboard, source, world), clipTrim(source)).map((path) => transformPath(path, world)) : null);
  }
  return cache.get(sourceId)!;
}

/** El recorte que cuenta para el ClippingShape: el del primer Fill si está activo (hasta la unión de Fills, fase C). */
function clipTrim(source: ShapeNode) {
  const fill = firstFill(source);
  return (fill?.enabled && trimEffectOf(fill)) || IDENTITY_TRIM;
}

const clipPathsCache = new WeakMap<Artboard, Map<string, BezierPath[] | null>>();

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
      if (isContainer(node)) {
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
      if (isContainer(node)) {
        const found = visit(node.children, multiply(parent, transformToMatrix(node.transform)));
        if (found) return found;
      }
    }
    return null;
  };
  return visit(artboard.children, IDENTITY);
}

/** Matriz local → artboard de todos los nodos, con las restricciones aplicadas si las hay. Sin caché: para artboards que se están editando. */
export function computeWorlds(artboard: Artboard): Map<string, Matrix> {
  if (hasConstraints(artboard)) return constrainedWorlds(artboard);
  const found = new Map<string, Matrix>();
  const visit = (nodes: SceneNode[], parent: Matrix) => {
    for (const node of nodes) {
      const matrix = multiply(parent, transformToMatrix(node.transform));
      found.set(node.id, matrix);
      if (isContainer(node)) visit(node.children, matrix);
    }
  };
  visit(artboard.children, IDENTITY);
  return found;
}

/** Lo mismo, calculado una vez por artboard (un artboard no cambia entre commits del store ni dentro de una pose). */
export function artboardWorlds(artboard: Artboard): Map<string, Matrix> {
  const constrained = worldsWithConstraints(artboard);
  if (constrained) return constrained;
  let worlds = plainWorldsCache.get(artboard);
  if (!worlds) plainWorldsCache.set(artboard, (worlds = computeWorlds(artboard)));
  return worlds;
}

const plainWorldsCache = new WeakMap<Artboard, Map<string, Matrix>>();

/** Trazados de una forma enlazada a huesos, ya deformados y en coordenadas del artboard (con los radios de esquina aplicados). */
export function skinnedWorldPaths(artboard: Artboard, shape: ShapeNode): BezierPath[] | null {
  if (!shape.skin || shape.geometry.kind !== 'path') return null;
  const worlds = artboardWorlds(artboard);
  return deformPaths(shape.geometry.paths, shape.skin, (boneId) => worlds.get(boneId)).map(roundCorners);
}

/**
 * Trazados de una forma en sus coordenadas locales. Una forma con Bind los recibe deformados: Rive los calcula
 * en el espacio del artboard (PointsPath::pathTransform es la identidad con Skin) y los devuelve al local de la
 * forma con la inversa de su matriz de mundo, así que moverla después del Bind solo desplaza sus degradados.
 */
export function shapePaths(artboard: Artboard, shape: ShapeNode, world: Matrix): BezierPath[] {
  const deformed = skinnedWorldPaths(artboard, shape);
  if (!deformed) return geometryToPaths(shape.geometry);
  const inverse = invert(world);
  return deformed.map((path) => transformPath(path, inverse));
}
