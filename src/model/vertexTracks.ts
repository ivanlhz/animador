// Pistas de vértices: qué se anima de un vértice, cómo se nombra la propiedad y cómo se aplica un valor.
//
// Rive anima un vértice con sus propias propiedades: x e y (PathVertex) y, en los curvos (CubicDetachedVertex), la
// rotación y la distancia de cada asa. Aquí cada una es una pista del nodo con la propiedad
// `vertex:<trazado>:<vértice>:<canal>`. Las tangentes se interpolan en polar (rotación en radianes y distancia),
// que es lo que hace el runtime, y no en cartesianas.
import { fromPolar, toPolar, vertexType } from '../geometry/vertexEdit';
import type { AnimatableProperty, Animation, BezierPath, Geometry, SceneNode, ShapeNode, Vec2, VertexChannel, VertexProperty } from './types';

export const VERTEX_CHANNELS: readonly VertexChannel[] = ['x', 'y', 'inRotation', 'inDistance', 'outRotation', 'outDistance'];
export const TANGENT_CHANNELS: readonly VertexChannel[] = ['inRotation', 'inDistance', 'outRotation', 'outDistance'];

export type PathGeometry = Extract<Geometry, { kind: 'path' }>;

/** Un vértice de un trazado de una forma. */
export interface VertexRef {
  path: number;
  index: number;
}

export const sameVertex = (a: VertexRef, b: VertexRef) => a.path === b.path && a.index === b.index;

export const vertexProperty = (path: number, index: number, channel: VertexChannel): VertexProperty => `vertex:${path}:${index}:${channel}`;

export function parseVertexProperty(property: string): (VertexRef & { channel: VertexChannel }) | null {
  const match = /^vertex:(\d+):(\d+):(x|y|inRotation|inDistance|outRotation|outDistance)$/.exec(property);
  return match ? { path: Number(match[1]), index: Number(match[2]), channel: match[3] as VertexChannel } : null;
}

export const isVertexProperty = (property: string): property is VertexProperty => parseVertexProperty(property) !== null;

export const isTangentChannel = (channel: VertexChannel) => channel !== 'x' && channel !== 'y';

/** La geometría de trazados de una forma, o null si el nodo no es una forma de trazados. */
export function pathGeometryOf(node: SceneNode): PathGeometry | null {
  return node.type === 'shape' && node.geometry.kind === 'path' ? node.geometry : null;
}

/** Canales que se pueden animar en un vértice: su posición y, si no es Straight, las asas. */
export function vertexChannels(path: BezierPath, index: number): readonly VertexChannel[] {
  return vertexType(path, index) === 'straight' ? ['x', 'y'] : VERTEX_CHANNELS;
}

/** ¿Existe el vértice y es animable este canal en él? */
export function supportsVertexProperty(node: SceneNode, property: string): boolean {
  const parsed = parseVertexProperty(property);
  const geometry = pathGeometryOf(node);
  if (!parsed || !geometry) return false;
  const path = geometry.paths[parsed.path];
  return path !== undefined && parsed.index < path.vertices.length && vertexChannels(path, parsed.index).includes(parsed.channel);
}

/** Valor de un canal en un trazado (rotación en radianes). */
export function readVertexChannel(path: BezierPath, index: number, channel: VertexChannel): number {
  switch (channel) {
    case 'x':
      return path.vertices[index][0];
    case 'y':
      return path.vertices[index][1];
    case 'inRotation':
      return toPolar(path.inTangents[index]).rotation;
    case 'inDistance':
      return toPolar(path.inTangents[index]).distance;
    case 'outRotation':
      return toPolar(path.outTangents[index]).rotation;
    case 'outDistance':
      return toPolar(path.outTangents[index]).distance;
  }
}

export interface VertexValue extends VertexRef {
  channel: VertexChannel;
  value: number;
}

/**
 * La geometría con unos valores de canal puestos. Los de un mismo vértice se aplican juntos: una asa de longitud 0 no
 * tiene rotación, así que escribir la distancia y la rotación por separado perdería la segunda. Lo que no se pisa
 * conserva su valor de diseño (la rotación de una asa solo animada en longitud, por ejemplo). No muta la original.
 */
export function applyVertexValues(geometry: PathGeometry, values: readonly VertexValue[]): PathGeometry {
  const byVertex = new Map<string, VertexValue[]>();
  for (const value of values) {
    const key = `${value.path}:${value.index}`;
    byVertex.set(key, [...(byVertex.get(key) ?? []), value]);
  }
  const paths = [...geometry.paths];
  const cloned = new Set<number>();
  for (const group of byVertex.values()) {
    const { path: pathIndex, index } = group[0];
    const source = paths[pathIndex];
    if (!source || index >= source.vertices.length) continue;
    if (!cloned.has(pathIndex)) {
      paths[pathIndex] = { ...source, vertices: [...source.vertices], inTangents: [...source.inTangents], outTangents: [...source.outTangents] };
      cloned.add(pathIndex);
    }
    const target = paths[pathIndex];
    const position: Vec2 = [...target.vertices[index]];
    const inPolar = toPolar(target.inTangents[index]);
    const outPolar = toPolar(target.outTangents[index]);
    let touchedIn = false;
    let touchedOut = false;
    for (const { channel, value } of group) {
      if (channel === 'x') position[0] = value;
      else if (channel === 'y') position[1] = value;
      else if (channel === 'inRotation') [inPolar.rotation, touchedIn] = [value, true];
      else if (channel === 'inDistance') [inPolar.distance, touchedIn] = [value, true];
      else if (channel === 'outRotation') [outPolar.rotation, touchedOut] = [value, true];
      else [outPolar.distance, touchedOut] = [value, true];
    }
    target.vertices[index] = position;
    if (touchedIn) target.inTangents[index] = fromPolar(inPolar.rotation, inPolar.distance);
    if (touchedOut) target.outTangents[index] = fromPolar(outPolar.rotation, outPolar.distance);
  }
  return { ...geometry, paths };
}

/** Pone un valor de canal en una forma (muta). Sirve para una escritura suelta; para varias a la vez, applyVertexValues. */
export function writeVertexProperty(shape: ShapeNode, property: string, value: number): void {
  const parsed = parseVertexProperty(property);
  if (!parsed || shape.geometry.kind !== 'path') return;
  shape.geometry = applyVertexValues(shape.geometry, [{ ...parsed, value }]);
}

// ---- Etiquetas y orden ----

const CHANNEL_LABELS: Record<VertexChannel, string> = { x: 'X', y: 'Y', inRotation: 'In Rotation', inDistance: 'In Distance', outRotation: 'Out Rotation', outDistance: 'Out Distance' };

/** Nombre de la pista en el Timeline: «Vertex 3 X» (con «Path 2 · » delante si el trazado no es el primero). */
export function vertexPropertyLabel(property: string): string | null {
  const parsed = parseVertexProperty(property);
  if (!parsed) return null;
  return `${parsed.path > 0 ? `Path ${parsed.path + 1} · ` : ''}Vertex ${parsed.index + 1} ${CHANNEL_LABELS[parsed.channel]}`;
}

/** Posición de una propiedad en la lista del Timeline: primero las de la capa, luego los vértices por orden. */
export function propertyOrder(property: AnimatableProperty, baseOrder: readonly string[]): number {
  const parsed = parseVertexProperty(property);
  if (!parsed) return baseOrder.indexOf(property);
  return baseOrder.length + parsed.path * 1e6 + parsed.index * 10 + VERTEX_CHANNELS.indexOf(parsed.channel);
}

// ---- Mantener las pistas cuando cambian los vértices ----

/**
 * Cambia el índice de los vértices de un trazado en las pistas de todas las animaciones. `map` da el índice nuevo de
 * cada vértice o null si desaparece (su pista se quita). Se usa al añadir o borrar vértices.
 */
export function remapVertexTracks(animations: readonly Animation[], nodeId: string, pathIndex: number, map: (index: number) => number | null): void {
  for (const animation of animations) {
    animation.tracks = animation.tracks.flatMap((track) => {
      const parsed = track.nodeId === nodeId ? parseVertexProperty(track.property) : null;
      if (!parsed || parsed.path !== pathIndex) return [track];
      const next = map(parsed.index);
      return next === null ? [] : [{ ...track, property: vertexProperty(pathIndex, next, parsed.channel) }];
    });
  }
}

/** Quita las pistas de ciertos canales de un vértice. */
export function dropVertexTracks(animations: readonly Animation[], nodeId: string, vertex: VertexRef, channels: readonly VertexChannel[]): void {
  for (const animation of animations) {
    animation.tracks = animation.tracks.filter((track) => {
      const parsed = track.nodeId === nodeId ? parseVertexProperty(track.property) : null;
      return !(parsed && sameVertex(parsed, vertex) && channels.includes(parsed.channel));
    });
  }
}

/** ¿Tiene el nodo alguna pista de vértices con keys en la animación? */
export function hasVertexTracks(animation: Animation | null, nodeId: string): boolean {
  return animation?.tracks.some((track) => track.nodeId === nodeId && track.keyframes.length > 0 && isVertexProperty(track.property)) ?? false;
}
