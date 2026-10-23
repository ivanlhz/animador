// Recetas de edición de vértices sobre un borrador del artboard (mutan). El store las llama dentro de una
// actualización; aquí viven las reglas: qué pasa con las pistas de los vértices cuando cambian, qué canales se keyan.
import { insertVertex, removeVertices, setVertexType, toPolar, toggleClosed, unwrapAngle } from '../geometry/vertexEdit';
import type { Animation, Artboard, BezierPath, ShapeNode, Vec2, VertexProperty, VertexType } from './types';
import {
  dropVertexTracks,
  pathGeometryOf,
  remapVertexTracks,
  vertexChannels,
  vertexProperty,
  type PathGeometry,
  type VertexRef,
} from './vertexTracks';

/** Cambio de un vértice: su posición y/o sus asas (tangentes relativas al vértice). */
export interface VertexPatch extends VertexRef {
  position?: Vec2;
  inTangent?: Vec2;
  outTangent?: Vec2;
}

const TANGENT_IN = ['inRotation', 'inDistance'] as const;
const TANGENT_OUT = ['outRotation', 'outDistance'] as const;

function targetPath(shape: ShapeNode, pathIndex: number): { geometry: PathGeometry; path: BezierPath } | null {
  const geometry = pathGeometryOf(shape);
  const path = geometry?.paths[pathIndex];
  return geometry && path ? { geometry, path } : null;
}

/** Escribe unos cambios en la geometría de diseño (Design). */
export function writeVertexPatches(shape: ShapeNode, patches: readonly VertexPatch[]): void {
  for (const patch of patches) {
    const found = targetPath(shape, patch.path);
    if (!found || patch.index >= found.path.vertices.length) continue;
    const { path } = found;
    if (patch.position) path.vertices[patch.index] = [...patch.position];
    if (patch.inTangent) path.inTangents[patch.index] = [...patch.inTangent];
    if (patch.outTangent) path.outTangents[patch.index] = [...patch.outTangent];
  }
}

export interface ChannelValue {
  property: VertexProperty;
  value: number;
}

/**
 * Los canales que hay que keyar para unos cambios (Animate). `current` da el valor que se ve ahora de una propiedad:
 * sirve de referencia para que la rotación de un asa no dé la vuelta larga respecto a la key anterior, y para no
 * inventar una rotación cuando el asa se queda sin longitud.
 */
export function patchChannels(patches: readonly VertexPatch[], current: (property: VertexProperty) => number): ChannelValue[] {
  const values: ChannelValue[] = [];
  const tangent = (patch: VertexPatch, vector: Vec2, [rotationChannel, distanceChannel]: readonly ['inRotation' | 'outRotation', 'inDistance' | 'outDistance']) => {
    const rotationProperty = vertexProperty(patch.path, patch.index, rotationChannel);
    const polar = toPolar(vector);
    const reference = current(rotationProperty);
    values.push({ property: rotationProperty, value: polar.distance > 0 ? unwrapAngle(polar.rotation, reference) : reference });
    values.push({ property: vertexProperty(patch.path, patch.index, distanceChannel), value: polar.distance });
  };
  for (const patch of patches) {
    if (patch.position) {
      values.push({ property: vertexProperty(patch.path, patch.index, 'x'), value: patch.position[0] });
      values.push({ property: vertexProperty(patch.path, patch.index, 'y'), value: patch.position[1] });
    }
    if (patch.inTangent) tangent(patch, patch.inTangent, TANGENT_IN);
    if (patch.outTangent) tangent(patch, patch.outTangent, TANGENT_OUT);
  }
  return values;
}

/** Todas las propiedades animables de los vértices de una forma (Shift+K): x e y, y las asas de los que no son rectos. */
export function allVertexProperties(shape: ShapeNode): VertexProperty[] {
  const geometry = pathGeometryOf(shape);
  if (!geometry) return [];
  return geometry.paths.flatMap((path, p) => path.vertices.flatMap((_, i) => vertexChannels(path, i).map((channel) => vertexProperty(p, i, channel))));
}

// ---- Estructura (solo Design) ----

/**
 * Parte un tramo. Las asas de los dos vecinos cambian con el corte, así que sus pistas de tangente (que las
 * pisarían) se quitan; los vértices de después se renumeran en todas las animaciones. Devuelve el índice del vértice nuevo.
 */
export function insertVertexIn(artboard: Artboard, shape: ShapeNode, pathIndex: number, segment: number, t: number): number | null {
  const found = targetPath(shape, pathIndex);
  if (!found || segment < 0 || segment >= (found.path.closed ? found.path.vertices.length : found.path.vertices.length - 1)) return null;
  const count = found.path.vertices.length;
  const next = (segment + 1) % count;
  const at = segment + 1;
  const split = insertVertex(found.path, segment, t);
  // Un tramo recto no cambia las asas de los vecinos; uno curvo sí, y una pista de asa las pisaría con el valor de antes del corte.
  const sameTangent = (a: Vec2, b: Vec2) => a[0] === b[0] && a[1] === b[1];
  if (!sameTangent(found.path.outTangents[segment], split.outTangents[segment])) dropVertexTracks(artboard.animations, shape.id, { path: pathIndex, index: segment }, TANGENT_OUT);
  if (!sameTangent(found.path.inTangents[next], split.inTangents[next > segment ? next + 1 : next])) dropVertexTracks(artboard.animations, shape.id, { path: pathIndex, index: next }, TANGENT_IN);
  found.geometry.paths[pathIndex] = split;
  remapVertexTracks(artboard.animations, shape.id, pathIndex, (index) => (index >= at ? index + 1 : index));
  return at;
}

/** Borra vértices. Devuelve false si el trazado se quedaría con menos de 2. */
export function removeVerticesIn(artboard: Artboard, shape: ShapeNode, pathIndex: number, indices: readonly number[]): boolean {
  const found = targetPath(shape, pathIndex);
  if (!found) return false;
  const result = removeVertices(found.path, indices);
  if (!result) return false;
  const removed = new Set(indices);
  const rank = new Map<number, number>();
  found.path.vertices.forEach((_, i) => {
    if (!removed.has(i)) rank.set(i, rank.size);
  });
  found.geometry.paths[pathIndex] = result;
  remapVertexTracks(artboard.animations, shape.id, pathIndex, (index) => rank.get(index) ?? null);
  return true;
}

/** Cambia el tipo de vértices. Un vértice que pasa a Straight pierde las pistas de sus asas. */
export function setVertexTypesIn(artboard: Artboard, shape: ShapeNode, refs: readonly VertexRef[], type: VertexType): void {
  for (const ref of refs) {
    const found = targetPath(shape, ref.path);
    if (!found || ref.index >= found.path.vertices.length) continue;
    found.geometry.paths[ref.path] = setVertexType(found.path, ref.index, type);
    if (type === 'straight') dropVertexTracks(artboard.animations, shape.id, ref, ['inRotation', 'inDistance', 'outRotation', 'outDistance']);
  }
}

/** Abre o cierra un trazado. */
export function toggleClosedIn(shape: ShapeNode, pathIndex: number): void {
  const found = targetPath(shape, pathIndex);
  if (found) found.geometry.paths[pathIndex] = toggleClosed(found.path);
}

/** ¿Alguna animación del artboard anima vértices de esta forma? */
export function hasAnyVertexTrack(animations: readonly Animation[], nodeId: string): boolean {
  return animations.some((animation) => animation.tracks.some((track) => track.nodeId === nodeId && track.property.startsWith('vertex:')));
}
