// Trazados con vértices animados -> shape con keys de Lottie. Una key de Lottie lleva la forma entera, así que las
// pistas de todos los vértices de un trazado se unen en una sola lista de frames. Un tramo conserva el easing de las
// pistas si todas las que se mueven en él comparten interpolación (linear, hold o cubic); si no, o si hay un Elastic,
// se hornea con una key por fotograma.
import { reverseInterpolation } from '../engine/easing';
import { vertexGeometryAt } from '../engine/evaluate';
import { roundCorners } from '../geometry/shapes';
import { parseVertexProperty, type PathGeometry } from '../model/vertexTracks';
import type { BezierPath, Interpolation, ShapeNode, Track } from '../model/types';
import type { LottieShapeItem, LottieShapeKeyframe, LottieShapePathValue } from './lottieTypes';

export interface PathTimeline {
  duration: number;
  /** Ping-Pong se exporta horneando la vuelta: el Lottie dura el doble. */
  pingPong: boolean;
}

export interface ShapeSegment {
  from: number;
  to: number;
  /** ease: una key con el easing del tramo; hold: salta al final; bake: una key por fotograma. */
  kind: 'ease' | 'hold' | 'bake';
  interpolation?: Interpolation;
}

const sameInterpolation = (a: Interpolation, b: Interpolation) => JSON.stringify(a) === JSON.stringify(b);

/** Interpolaciones de las pistas que se mueven en el tramo de motor [from, to]; rotates dice si alguna es la rotación de un asa. */
function activeInterpolations(tracks: readonly Track[], from: number, to: number): Interpolation[] & { rotates?: boolean; partialEase?: boolean } {
  const found: Interpolation[] & { rotates?: boolean; partialEase?: boolean } = [];
  for (const track of tracks) {
    const keys = track.keyframes;
    const index = keys.findIndex((key, i) => i < keys.length - 1 && key.frame <= from && keys[i + 1].frame >= to);
    if (index < 0) continue;
    found.push(keys[index].interpolation);
    // Un easing (cubic, elastic) solo vale tal cual si el tramo es justo el de la key: un trozo suyo no es la misma curva.
    const { type } = keys[index].interpolation;
    if (type !== 'linear' && type !== 'hold' && (keys[index].frame !== from || keys[index + 1].frame !== to)) found.partialEase = true;
    if (/Rotation$/.test(track.property)) found.rotates = true;
  }
  return found;
}

/** Frames de Lottie en los que cambia el comportamiento: las keys y, con Ping-Pong, sus espejos y el final de la ida. */
function breakpoints(tracks: readonly Track[], timeline: PathTimeline): number[] {
  const frames = new Set<number>(tracks.flatMap((track) => track.keyframes.map((key) => key.frame)));
  if (timeline.pingPong) {
    for (const frame of [...frames]) frames.add(2 * timeline.duration - frame);
    frames.add(timeline.duration);
  }
  return [...frames].sort((a, b) => a - b);
}

/** Cómo se parte la animación del trazado en tramos de Lottie. */
export function planShapeSegments(tracks: readonly Track[], timeline: PathTimeline, rounded = false): ShapeSegment[] {
  const times = breakpoints(tracks, timeline);
  const segments: ShapeSegment[] = [];
  for (let i = 0; i < times.length - 1; i++) {
    const [from, to] = [times[i], times[i + 1]];
    const mirrored = timeline.pingPong && from >= timeline.duration;
    const active = mirrored ? activeInterpolations(tracks, 2 * timeline.duration - to, 2 * timeline.duration - from) : activeInterpolations(tracks, from, to);
    if (active.length === 0) {
      segments.push({ from, to, kind: 'ease', interpolation: { type: 'linear' } });
      continue;
    }
    const [first] = active;
    const uniform = active.every((other) => sameInterpolation(first, other));
    // Dos casos en los que la forma no es lineal entre dos keys y Lottie, que mezcla formas, se equivocaría a mitad de tramo: las
    // esquinas redondeadas (el radio se recorta con las distancias) y el giro de un asa (la rotación se mezcla en polar).
    const curvedCorners = (rounded || active.rotates === true) && first.type !== 'hold';
    if (!uniform || active.partialEase === true || first.type === 'elastic' || curvedCorners || (mirrored && first.type === 'hold')) segments.push({ from, to, kind: 'bake' });
    else if (first.type === 'hold') segments.push({ from, to, kind: 'hold' });
    else segments.push({ from, to, kind: 'ease', interpolation: mirrored ? reverseInterpolation(first) : first });
  }
  return segments;
}

const round = (value: number) => Math.round(value * 10000) / 10000;

function pathValue(path: BezierPath): LottieShapePathValue {
  const point = ([x, y]: [number, number]) => [round(x), round(y)];
  const { vertices, inTangents, outTangents, closed } = roundCorners(path);
  return { i: inTangents.map(point), o: outTangents.map(point), v: vertices.map(point), c: closed };
}

/** Fotograma del motor que corresponde a uno del Lottie. */
const engineFrame = (timeline: PathTimeline, frame: number) => (timeline.pingPong && frame > timeline.duration ? 2 * timeline.duration - frame : frame);

/** Los trazados de la forma como ítems `sh`: estáticos si ninguna pista los toca y con keys si alguna sí. */
export function animatedPathItems(shape: ShapeNode, geometry: PathGeometry, tracks: readonly Track[], timeline: PathTimeline): LottieShapeItem[] {
  const byPath = geometry.paths.map((_, pathIndex) => tracks.filter((track) => parseVertexProperty(track.property)?.path === pathIndex && track.keyframes.length > 0));
  return geometry.paths.map((path, pathIndex): LottieShapeItem => {
    const own = byPath[pathIndex];
    const base = { ty: 'sh' as const, nm: `Path ${pathIndex + 1}`, d: 1 as const };
    if (own.length === 0) return { ...base, ks: { a: 0, k: pathValue(roundCorners(path)) } };
    const sample = (frame: number) => pathValue(vertexGeometryAt(geometry, shape, tracks, engineFrame(timeline, frame)).paths[pathIndex]);
    const segments = planShapeSegments(own, timeline, hasRadii(path));
    if (segments.length === 0) return { ...base, ks: { a: 0, k: sample(own[0].keyframes[0].frame) } };
    const keys: LottieShapeKeyframe[] = [];
    for (const segment of segments) {
      const key: LottieShapeKeyframe = { t: segment.from, s: [sample(segment.from)] };
      if (segment.kind === 'hold') key.h = 1;
      else if (segment.kind === 'ease') {
        const cubic = segment.interpolation?.type === 'cubic' ? segment.interpolation : null;
        Object.assign(key, { o: { x: round(cubic?.x1 ?? 0), y: round(cubic?.y1 ?? 0) }, i: { x: round(cubic?.x2 ?? 1), y: round(cubic?.y2 ?? 1) } });
      } else {
        Object.assign(key, { o: { x: 0, y: 0 }, i: { x: 1, y: 1 } });
      }
      keys.push(key);
      if (segment.kind === 'bake') {
        for (let frame = Math.floor(segment.from) + 1; frame < segment.to; frame++) {
          keys.push({ t: frame, s: [sample(frame)], o: { x: 0, y: 0 }, i: { x: 1, y: 1 } });
        }
      }
    }
    const last = segments[segments.length - 1].to;
    keys.push({ t: last, s: [sample(last)] });
    return { ...base, ks: { a: 1, k: keys } };
  });
}

const hasRadii = (path: BezierPath) => path.radii?.some((radius) => radius > 0) ?? false;

/** Cuántos tramos se hornean, para avisarlo. */
export function bakedShapeSegments(geometry: PathGeometry, tracks: readonly Track[], timeline: PathTimeline): number {
  const byPath = new Map<number, Track[]>();
  for (const track of tracks) {
    const vertex = parseVertexProperty(track.property);
    if (vertex && track.keyframes.length > 0) byPath.set(vertex.path, [...(byPath.get(vertex.path) ?? []), track]);
  }
  return [...byPath].reduce((sum, [pathIndex, own]) => sum + planShapeSegments(own, timeline, geometry.paths[pathIndex] ? hasRadii(geometry.paths[pathIndex]) : false).filter((segment) => segment.kind === 'bake').length, 0);
}
