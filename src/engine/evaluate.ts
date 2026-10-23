import { readProperty, writeProperty } from '../model/properties';
import { isContainer } from '../model/tree';
import { applyVertexValues, isVertexProperty, parseVertexProperty, supportsVertexProperty, type PathGeometry, type VertexValue } from '../model/vertexTracks';
import type { Animation, Artboard, ContainerNode, KeyframeValue, Rgba, SceneNode, Track } from '../model/types';
import { easeProgress } from './easing';

export function interpolateValue(from: KeyframeValue, to: KeyframeValue, progress: number): KeyframeValue {
  if (typeof from === 'number' && typeof to === 'number') return from + (to - from) * progress;
  const a = from as Rgba;
  const b = to as Rgba;
  return [0, 1, 2, 3].map((i) => a[i] + (b[i] - a[i]) * progress) as Rgba;
}

/** Valor de una pista en un fotograma (puede ser fraccionario). Keyframes ordenados por frame. */
export function evaluateTrack(track: Track, frame: number): KeyframeValue | undefined {
  const keys = track.keyframes;
  if (keys.length === 0) return undefined;
  if (frame <= keys[0].frame) return keys[0].value;
  const last = keys[keys.length - 1];
  if (frame >= last.frame) return last.value;
  for (let i = 0; i < keys.length - 1; i++) {
    const from = keys[i];
    const to = keys[i + 1];
    if (frame >= from.frame && frame < to.frame) {
      const progress = (frame - from.frame) / (to.frame - from.frame);
      return interpolateValue(from.value, to.value, easeProgress(from.interpolation, progress));
    }
  }
  return last.value;
}

/**
 * Convierte segundos de reproducción en fotograma de la animación según su modo de bucle.
 * Como LinearAnimationInstance de Rive, arranca en el último fotograma del tramo si la
 * velocidad efectiva (la de la animación por la del estado, speedMultiplier) es negativa;
 * en bucle, un recorrido hacia atrás vale (inicio, final] y uno hacia delante [inicio, final).
 * seconds ya incluye la velocidad del estado: es negativo si el estado va al revés.
 */
export function frameAtTime(animation: Animation, seconds: number, speedMultiplier = 1): number {
  const [start, end] = playbackRange(animation);
  const length = end - start;
  if (length <= 0) return start;
  const travelled = Math.abs(seconds * animation.fps * animation.speed);
  const direction = animation.speed * speedMultiplier < 0 ? -1 : 1;
  const origin = direction < 0 ? end : start;
  const wrap = (value: number, period: number) => ((value % period) + period) % period;
  switch (animation.loop) {
    case 'oneShot':
      return origin + direction * Math.min(travelled, length);
    case 'loop':
      return origin + direction * wrap(travelled, length);
    case 'pingPong': {
      const cycle = wrap(travelled, 2 * length);
      return origin + direction * (cycle <= length ? cycle : 2 * length - cycle);
    }
  }
}

/** Tramo que se reproduce: el Work Area si está activo, si no la animación entera. */
export function playbackRange(animation: Animation): [number, number] {
  const { workArea, durationFrames } = animation;
  if (workArea.enabled && workArea.end > workArea.start) {
    return [Math.max(0, workArea.start), Math.min(durationFrames, workArea.end)];
  }
  return [0, durationFrames];
}

/** Segundos que dura un ciclo completo (Ping-Pong cuenta ida y vuelta). */
export function cycleSeconds(animation: Animation): number {
  const [start, end] = playbackRange(animation);
  const oneWay = (end - start) / (animation.fps * Math.abs(animation.speed || 1));
  return animation.loop === 'pingPong' ? oneWay * 2 : oneWay;
}

export type NodeOverrides = Map<string, Track[]>;

function groupTracksByNode(animation: Animation): NodeOverrides {
  const byNode: NodeOverrides = new Map();
  for (const track of animation.tracks) {
    if (track.keyframes.length === 0) continue;
    const list = byNode.get(track.nodeId) ?? [];
    list.push(track);
    byNode.set(track.nodeId, list);
  }
  return byNode;
}

/** Copia lo que una animación puede cambiar (transform, pinturas, trim); la geometría se comparte. */
export function cloneNode(node: SceneNode): SceneNode {
  if (node.type !== 'shape') {
    return { ...node, transform: { ...node.transform } };
  }
  return {
    ...node,
    transform: { ...node.transform },
    fill: { ...node.fill, paint: { ...node.fill.paint } },
    stroke: { ...node.stroke, paint: { ...node.stroke.paint } },
    trim: { ...node.trim },
  };
}

/**
 * La geometría de un trazado con sus pistas de vértices evaluadas en un fotograma (la misma si no tiene ninguna). Los
 * canales de un vértice se aplican juntos (ver applyVertexValues): una asa sin longitud no tiene rotación.
 */
export function vertexGeometryAt(geometry: PathGeometry, node: SceneNode, tracks: readonly Track[], frame: number): PathGeometry {
  const values: VertexValue[] = [];
  for (const track of tracks) {
    const vertex = parseVertexProperty(track.property);
    const value = vertex ? evaluateTrack(track, frame) : undefined;
    if (vertex && typeof value === 'number' && supportsVertexProperty(node, track.property)) values.push({ ...vertex, value });
  }
  return values.length > 0 ? applyVertexValues(geometry, values) : geometry;
}

function resolveNodes(nodes: SceneNode[], overrides: NodeOverrides, frame: number): SceneNode[] {
  return nodes.map((node) => {
    const tracks = overrides.get(node.id);
    let resolved: SceneNode = node;
    if (tracks) {
      resolved = cloneNode(node);
      for (const track of tracks) {
        const value = evaluateTrack(track, frame);
        if (value !== undefined && !isVertexProperty(track.property)) writeProperty(resolved, track.property, value);
      }
      if (resolved.type === 'shape' && resolved.geometry.kind === 'path') resolved.geometry = vertexGeometryAt(resolved.geometry, resolved, tracks, frame);
    }
    if (isContainer(resolved)) resolved = withChildren(resolved, resolveNodes(resolved.children, overrides, frame));
    return resolved;
  });
}

/**
 * El contenedor con sus hijos ya resueltos. Un hueso mueve a sus huesos hijos con su longitud (Bone::x() de Rive),
 * así que una longitud animada los recoloca en la punta.
 */
export function withChildren<T extends ContainerNode>(container: T, children: SceneNode[]): T {
  if (container.type !== 'bone') return { ...container, children };
  const length = container.length;
  return {
    ...container,
    children: children.map((child) => (child.type === 'bone' && child.transform.x !== length ? { ...child, transform: { ...child.transform, x: length, y: 0 } } : child)),
  };
}

/**
 * Devuelve una copia del artboard con los valores de la animación en el fotograma
 * indicado. Los nodos sin pistas se comparten con el original (no se mutan).
 */
export function resolveArtboard(artboard: Artboard, animation: Animation | null, frame: number): Artboard {
  if (!animation) return artboard;
  const overrides = groupTracksByNode(animation);
  if (overrides.size === 0) return artboard;
  return { ...artboard, children: resolveNodes(artboard.children, overrides, frame) };
}

/** Valor efectivo de una propiedad en un fotograma: el animado si hay pista, si no el de diseño. */
export function evaluateProperty(node: SceneNode, animation: Animation | null, property: Track['property'], frame: number): KeyframeValue {
  const track = animation?.tracks.find((t) => t.nodeId === node.id && t.property === property);
  return (track && evaluateTrack(track, frame)) ?? readProperty(node, property);
}
