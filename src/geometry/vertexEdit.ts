// Edición de vértices de un trazado (Edit Vertices de Rive): tipos de vértice, arrastre de asas, añadir y
// borrar vértices. Todo son funciones puras sobre BezierPath que devuelven un trazado nuevo.
//
// Los cuatro tipos son los de Rive (rive.app/docs, Edit Vertices > Bezier handles):
//   Straight   sin asas (los únicos con radio de esquina).
//   Mirrored   las dos asas con la misma rotación y la misma longitud.
//   Asymmetric la misma rotación, con la longitud de cada una por su cuenta.
//   Detached   cada asa con su rotación y su longitud.
// La geometría la dan siempre las tangentes; `path.types` solo dice cómo se editan. Si no hay tipo guardado, o ya
// no concuerda con las tangentes (p. ej. tras partir un tramo), el tipo sale de ellas.
import type { BezierPath, Vec2, VertexType } from '../model/types';
import { pathSegments, pointOnSegment, type CubicSegment } from './pathOps';

const EPSILON = 1e-6;

const near = (a: number, b: number) => Math.abs(a - b) <= EPSILON * Math.max(1, Math.abs(a), Math.abs(b));
const length = (v: Vec2) => Math.hypot(v[0], v[1]);
const isZero = (v: Vec2) => length(v) < EPSILON;
const negate = (v: Vec2): Vec2 => [0 - v[0], 0 - v[1]];

// ---- Polar: así guarda Rive las asas (rotación en radianes y distancia) ----

export function toPolar(vector: Vec2): { rotation: number; distance: number } {
  const distance = length(vector);
  return distance === 0 ? { rotation: 0, distance: 0 } : { rotation: Math.atan2(vector[1], vector[0]), distance };
}

export const fromPolar = (rotation: number, distance: number): Vec2 => [Math.cos(rotation) * distance, Math.sin(rotation) * distance];

/** El ángulo equivalente (módulo 2π) más cercano a la referencia: una key nueva no da la vuelta larga respecto a la anterior. */
export function unwrapAngle(angle: number, reference: number): number {
  const turn = Math.PI * 2;
  return angle + turn * Math.round((reference - angle) / turn);
}

// ---- Tipo de vértice ----

const mirroredTangents = (inT: Vec2, outT: Vec2) => near(inT[0], -outT[0]) && near(inT[1], -outT[1]);

function asymmetricTangents(inT: Vec2, outT: Vec2): boolean {
  if (isZero(inT) || isZero(outT)) return true;
  const cross = inT[0] * outT[1] - inT[1] * outT[0];
  const dot = inT[0] * outT[0] + inT[1] * outT[1];
  return dot < 0 && Math.abs(cross) <= EPSILON * length(inT) * length(outT);
}

function consistent(type: VertexType, inT: Vec2, outT: Vec2): boolean {
  switch (type) {
    case 'straight':
      return isZero(inT) && isZero(outT);
    case 'mirrored':
      return mirroredTangents(inT, outT);
    case 'asymmetric':
      return asymmetricTangents(inT, outT);
    case 'detached':
      return true;
  }
}

/** Tipo que corresponde a unas tangentes cuando no hay uno guardado: el más estricto que las describe. */
function deduceType(inT: Vec2, outT: Vec2): VertexType {
  if (isZero(inT) && isZero(outT)) return 'straight';
  if (mirroredTangents(inT, outT)) return 'mirrored';
  if (asymmetricTangents(inT, outT)) return 'asymmetric';
  return 'detached';
}

/** Tipo efectivo de un vértice: el guardado si concuerda con sus tangentes y, si no, el que salga de ellas. */
export function vertexType(path: BezierPath, index: number): VertexType {
  const inT = path.inTangents[index];
  const outT = path.outTangents[index];
  const stored = path.types?.[index];
  return stored && consistent(stored, inT, outT) ? stored : deduceType(inT, outT);
}

export const vertexTypes = (path: BezierPath): VertexType[] => path.vertices.map((_, i) => vertexType(path, i));

/** ¿Tiene asas? Un vértice Straight no las tiene. */
export const hasHandles = (path: BezierPath, index: number) => vertexType(path, index) !== 'straight';

// ---- Asas ----

export interface HandlePair {
  in: Vec2;
  out: Vec2;
}

/**
 * Tangentes resultantes de llevar un asa a `tangent` (relativa al vértice) respetando el tipo. Mirrored refleja rotación
 * y longitud; Asymmetric gira la otra asa con esta y le deja su longitud (si esta queda en cero no hay rotación que
 * copiar y la otra no se toca); Detached mueve solo la arrastrada. Un vértice Straight no tiene asas.
 */
export function dragHandle(path: BezierPath, index: number, side: 'in' | 'out', tangent: Vec2, type: VertexType = vertexType(path, index)): HandlePair {
  const current: HandlePair = { in: path.inTangents[index], out: path.outTangents[index] };
  if (type === 'straight') return current;
  const other = side === 'in' ? current.out : current.in;
  let paired: Vec2 = other;
  if (type === 'mirrored') paired = negate(tangent);
  else if (type === 'asymmetric' && !isZero(tangent)) {
    const scale = length(other) / length(tangent);
    paired = [0 - tangent[0] * scale, 0 - tangent[1] * scale];
  }
  return side === 'in' ? { in: tangent, out: paired } : { in: paired, out: tangent };
}

/** Asas por defecto de un vértice que deja de ser recto: a un tercio del vecino más cercano y en la dirección del trazado. */
function defaultHandle(path: BezierPath, index: number): Vec2 {
  const count = path.vertices.length;
  const here = path.vertices[index];
  const prev = path.closed || index > 0 ? path.vertices[(index - 1 + count) % count] : null;
  const next = path.closed || index < count - 1 ? path.vertices[(index + 1) % count] : null;
  const from = prev ?? here;
  const to = next ?? here;
  const direction: Vec2 = [to[0] - from[0], to[1] - from[1]];
  const span = length(direction);
  if (span < EPSILON) return [20, 0];
  const nearest = Math.min(...[prev, next].filter((p): p is Vec2 => p !== null).map((p) => Math.hypot(p[0] - here[0], p[1] - here[1])));
  const size = (Number.isFinite(nearest) && nearest > 0 ? nearest : span) / 3;
  return [(direction[0] / span) * size, (direction[1] / span) * size];
}

function withVertex(path: BezierPath, index: number, patch: { in: Vec2; out: Vec2; type: VertexType }): BezierPath {
  const types = vertexTypes(path);
  types[index] = patch.type;
  const inTangents = [...path.inTangents];
  const outTangents = [...path.outTangents];
  inTangents[index] = patch.in;
  outTangents[index] = patch.out;
  let radii = path.radii;
  if (radii && patch.type !== 'straight' && (radii[index] ?? 0) > 0) {
    radii = radii.map((r, i) => (i === index ? 0 : r));
    if (!radii.some((r) => r > 0)) radii = undefined;
  }
  return { ...path, inTangents, outTangents, types, radii };
}

/** Cambia el tipo de un vértice y ajusta las asas para que concuerden con él (Straight las quita). */
export function setVertexType(path: BezierPath, index: number, type: VertexType): BezierPath {
  if (type === 'straight') return withVertex(path, index, { in: [0, 0], out: [0, 0], type });
  const inT = path.inTangents[index];
  const outT = path.outTangents[index];
  if (isZero(inT) && isZero(outT)) {
    const handle = defaultHandle(path, index);
    return withVertex(path, index, { in: negate(handle), out: handle, type });
  }
  if (type === 'mirrored') {
    const base = isZero(outT) ? negate(inT) : outT;
    return withVertex(path, index, { in: negate(base), out: base, type });
  }
  if (type === 'asymmetric' && !isZero(outT) && !isZero(inT)) {
    const scale = length(inT) / length(outT);
    return withVertex(path, index, { in: [0 - outT[0] * scale, 0 - outT[1] * scale], out: outT, type });
  }
  return withVertex(path, index, { in: inT, out: outT, type });
}

/** Ctrl+clic sobre un vértice en Rive: alterna Mirrored y Straight. */
export const toggleStraightMirrored = (path: BezierPath, index: number): BezierPath => setVertexType(path, index, vertexType(path, index) === 'straight' ? 'mirrored' : 'straight');

// ---- Estructura ----

const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function spliceAligned<T>(list: T[] | undefined, index: number, value: T): T[] | undefined {
  return list ? [...list.slice(0, index), value, ...list.slice(index)] : undefined;
}

/**
 * Parte el tramo `segment` (el que va del vértice `segment` al siguiente, y en un trazado cerrado el último al primero) en
 * el parámetro `t` sin cambiar la forma. El vértice nuevo queda en el índice segment + 1. Un tramo recto da un vértice
 * recto; uno curvo se parte con De Casteljau y las asas de los dos vecinos se acortan.
 */
export function insertVertex(path: BezierPath, segment: number, t: number): BezierPath {
  const count = path.vertices.length;
  const next = (segment + 1) % count;
  const [p0, p1, p2, p3] = pathSegments(path)[segment];
  const straight = p1[0] === p0[0] && p1[1] === p0[1] && p2[0] === p3[0] && p2[1] === p3[1];
  const at = segment + 1;
  const inTangents = [...path.inTangents];
  const outTangents = [...path.outTangents];
  let vertex: Vec2;
  let inNew: Vec2 = [0, 0];
  let outNew: Vec2 = [0, 0];
  if (straight) {
    vertex = lerp(p0, p3, t);
  } else {
    const p01 = lerp(p0, p1, t);
    const p12 = lerp(p1, p2, t);
    const p23 = lerp(p2, p3, t);
    const p012 = lerp(p01, p12, t);
    const p123 = lerp(p12, p23, t);
    vertex = lerp(p012, p123, t);
    outTangents[segment] = [p01[0] - p0[0], p01[1] - p0[1]];
    inNew = [p012[0] - vertex[0], p012[1] - vertex[1]];
    outNew = [p123[0] - vertex[0], p123[1] - vertex[1]];
    inTangents[next] = [p23[0] - p3[0], p23[1] - p3[1]];
  }
  inTangents.splice(at, 0, inNew);
  outTangents.splice(at, 0, outNew);
  const vertices = [...path.vertices];
  vertices.splice(at, 0, vertex);
  const result: BezierPath = { ...path, vertices, inTangents, outTangents, radii: spliceAligned(path.radii, at, 0), types: undefined };
  if (path.types) result.types = spliceAligned(vertexTypes(path), at, deduceType(inNew, outNew));
  return result;
}

/** Quita los vértices indicados. null si quedarían menos de 2 (un trazado necesita dos para existir). */
export function removeVertices(path: BezierPath, indices: readonly number[]): BezierPath | null {
  const removed = new Set(indices);
  const keep = path.vertices.map((_, i) => i).filter((i) => !removed.has(i));
  if (keep.length < 2) return null;
  const pick = <T>(list: T[] | undefined) => list && keep.map((i) => list[i]);
  const radii = pick(path.radii);
  return {
    ...path,
    vertices: keep.map((i) => path.vertices[i]),
    inTangents: keep.map((i) => path.inTangents[i]),
    outTangents: keep.map((i) => path.outTangents[i]),
    radii: radii?.some((r) => r > 0) ? radii : undefined,
    types: path.types && keep.map((i) => vertexType(path, i)),
  };
}

/** Open Path / Close Path de Rive: desconecta o conecta el último vértice con el primero. */
export const toggleClosed = (path: BezierPath): BezierPath => ({ ...path, closed: !path.closed });

// ---- Puntería ----

export interface SegmentHit {
  segment: number;
  t: number;
  distance: number;
  point: Vec2;
}

const SAMPLES_PER_SEGMENT = 32;

function nearestOnSegment(segment: CubicSegment, point: Vec2): { t: number; distance: number } {
  const distanceAt = (t: number) => {
    const p = pointOnSegment(segment, t);
    return Math.hypot(p[0] - point[0], p[1] - point[1]);
  };
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i <= SAMPLES_PER_SEGMENT; i++) {
    const d = distanceAt(i / SAMPLES_PER_SEGMENT);
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  }
  let low = Math.max(0, (best - 1) / SAMPLES_PER_SEGMENT);
  let high = Math.min(1, (best + 1) / SAMPLES_PER_SEGMENT);
  for (let i = 0; i < 24; i++) {
    const a = low + (high - low) / 3;
    const b = high - (high - low) / 3;
    if (distanceAt(a) < distanceAt(b)) high = b;
    else low = a;
  }
  const t = (low + high) / 2;
  return { t, distance: distanceAt(t) };
}

/** El punto del trazado más cercano a `point` si está a menos de `maxDistance` (en las mismas unidades que el trazado). */
export function nearestSegment(path: BezierPath, point: Vec2, maxDistance: number): SegmentHit | null {
  let found: SegmentHit | null = null;
  pathSegments(path).forEach((segment, index) => {
    const { t, distance } = nearestOnSegment(segment, point);
    if (distance <= maxDistance && (!found || distance < found.distance)) found = { segment: index, t, distance, point: pointOnSegment(segment, t) };
  });
  return found;
}
