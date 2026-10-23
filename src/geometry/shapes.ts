// Conversión de primitivas a trazados bézier. El punto de inicio y el sentido
// replican los de lottie-web (dirección 1), para que Trim Path dé el mismo
// resultado en el editor y en el Lottie exportado.
import type { BezierPath, Geometry, Vec2 } from '../model/types';
import { textPaths } from '../text/layout';

/** Constante de lottie-web para aproximar un cuarto de círculo con una cúbica. */
export const ROUND_CORNER = 0.5519;

interface Triple {
  vertex: Vec2;
  out: Vec2;
  in: Vec2;
}

function fromAbsoluteTriples(triples: Triple[], closed = true): BezierPath {
  return {
    vertices: triples.map((t) => [t.vertex[0], t.vertex[1]]),
    outTangents: triples.map((t) => [t.out[0] - t.vertex[0], t.out[1] - t.vertex[1]]),
    inTangents: triples.map((t) => [t.in[0] - t.vertex[0], t.in[1] - t.vertex[1]]),
    closed,
  };
}

export function rectanglePath(width: number, height: number, cornerRadius: number): BezierPath {
  const hw = width / 2;
  const hh = height / 2;
  const round = Math.max(0, Math.min(hw, hh, cornerRadius));
  const cp = round * (1 - ROUND_CORNER);
  const R = hw;
  const L = -hw;
  const T = -hh;
  const B = hh;
  const t = (vertex: Vec2, out: Vec2, inn: Vec2): Triple => ({ vertex, out, in: inn });
  if (round === 0) {
    return fromAbsoluteTriples([
      t([R, T], [R, T], [R, T]),
      t([R, B], [R, B], [R, B]),
      t([L, B], [L, B], [L, B]),
      t([L, T], [L, T], [L, T]),
    ]);
  }
  return fromAbsoluteTriples([
    t([R, T + round], [R, T + round], [R, T + cp]),
    t([R, B - round], [R, B - cp], [R, B - round]),
    t([R - round, B], [R - round, B], [R - cp, B]),
    t([L + round, B], [L + cp, B], [L + round, B]),
    t([L, B - round], [L, B - round], [L, B - cp]),
    t([L, T + round], [L, T + cp], [L, T + round]),
    t([L + round, T], [L + round, T], [L + cp, T]),
    t([R - round, T], [R - cp, T], [R - round, T]),
  ]);
}

export function ellipsePath(width: number, height: number): BezierPath {
  const s0 = width / 2;
  const s1 = height / 2;
  const c = ROUND_CORNER;
  return fromAbsoluteTriples([
    { vertex: [0, -s1], in: [-s0 * c, -s1], out: [s0 * c, -s1] },
    { vertex: [s0, 0], in: [s0, -s1 * c], out: [s0, s1 * c] },
    { vertex: [0, s1], in: [s0 * c, s1], out: [-s0 * c, s1] },
    { vertex: [-s0, 0], in: [-s0, s1 * c], out: [-s0, -s1 * c] },
  ]);
}

/** Distancia de los puntos de control de una esquina redondeada, como Path::computeIdealControlPointDistance de Rive. */
function idealControlDistance(toPrev: Vec2, toNext: Vec2, radius: number): number {
  const angle = Math.abs(Math.atan2(toPrev[0] * toNext[1] - toPrev[1] * toNext[0], toPrev[0] * toNext[0] + toPrev[1] * toNext[1]));
  if (angle === 0) return 0;
  return Math.min(radius, (4 / 3) * Math.tan(Math.PI / (2 * ((2 * Math.PI) / angle))) * radius * (angle < Math.PI / 2 ? 1 + Math.cos(angle) : 2 - Math.sin(angle)));
}

const isStraight = (path: BezierPath, i: number) => path.inTangents[i].every((v) => v === 0) && path.outTangents[i].every((v) => v === 0);

/**
 * Aplica los radios de esquina (path.radii) como hace Path::buildPath de Rive con un StraightVertex con radio:
 * el radio se recorta a la mitad de cada lado (medido hasta el vecino o su punto de control) y la esquina pasa a
 * ser una curva entre dos puntos nuevos, con los puntos de control de idealControlDistance. Un trazado abierto
 * no redondea sus extremos. Devuelve un trazado sin radii.
 */
export function roundCorners(path: BezierPath): BezierPath {
  const radii = path.radii;
  const count = path.vertices.length;
  if (!radii || !radii.some((r) => r > 0)) return radii ? { ...path, radii: undefined } : path;
  const vertices: Vec2[] = [];
  const inTangents: Vec2[] = [];
  const outTangents: Vec2[] = [];
  const push = (vertex: Vec2, input: Vec2, output: Vec2) => {
    vertices.push(vertex);
    inTangents.push(input);
    outTangents.push(output);
  };
  for (let i = 0; i < count; i++) {
    const [x, y] = path.vertices[i];
    const radius = radii[i] ?? 0;
    const interior = path.closed || (i > 0 && i < count - 1);
    if (radius > 0 && interior && isStraight(path, i) && count >= 3) {
      const prev = (i - 1 + count) % count;
      const next = (i + 1) % count;
      const toPrev: Vec2 = [path.vertices[prev][0] + path.outTangents[prev][0] - x, path.vertices[prev][1] + path.outTangents[prev][1] - y];
      const toNext: Vec2 = [path.vertices[next][0] + path.inTangents[next][0] - x, path.vertices[next][1] + path.inTangents[next][1] - y];
      const lengthPrev = Math.hypot(toPrev[0], toPrev[1]);
      const lengthNext = Math.hypot(toNext[0], toNext[1]);
      const rounded = Math.min(lengthPrev / 2, lengthNext / 2, radius);
      if (rounded > 0) {
        const unitPrev: Vec2 = [toPrev[0] / lengthPrev, toPrev[1] / lengthPrev];
        const unitNext: Vec2 = [toNext[0] / lengthNext, toNext[1] / lengthNext];
        const ideal = idealControlDistance(unitPrev, unitNext, rounded);
        const entry: Vec2 = [x + unitPrev[0] * rounded, y + unitPrev[1] * rounded];
        const exit: Vec2 = [x + unitNext[0] * rounded, y + unitNext[1] * rounded];
        const first: Vec2 = [x + unitPrev[0] * (rounded - ideal), y + unitPrev[1] * (rounded - ideal)];
        const second: Vec2 = [x + unitNext[0] * (rounded - ideal), y + unitNext[1] * (rounded - ideal)];
        push(entry, [0, 0], [first[0] - entry[0], first[1] - entry[1]]);
        push(exit, [second[0] - exit[0], second[1] - exit[1]], [0, 0]);
        continue;
      }
    }
    push([x, y], path.inTangents[i], path.outTangents[i]);
  }
  return { vertices, inTangents, outTangents, closed: path.closed };
}

/** Polígono o estrella con vértices rectos y el radio de esquina como `radii` por vértice (F56), sin redondear todavía. */
function rawRadialPath(radii: number[], cornerRadius = 0): BezierPath {
  const angle = (Math.PI * 2) / radii.length;
  const vertices: Vec2[] = radii.map((radius, i) => {
    const a = -Math.PI / 2 + angle * i;
    return [radius * Math.cos(a), radius * Math.sin(a)];
  });
  return {
    vertices,
    inTangents: vertices.map(() => [0, 0]),
    outTangents: vertices.map(() => [0, 0]),
    closed: true,
    radii: vertices.map(() => cornerRadius),
  };
}

/** Polígono sin redondear: `roundCorners` de él es `polygonPath`. */
export function rawPolygonPath(points: number, radius: number, cornerRadius = 0): BezierPath {
  const count = Math.max(3, Math.floor(points));
  return rawRadialPath(Array.from({ length: count }, () => radius), Math.max(0, cornerRadius));
}

export function rawStarPath(points: number, outerRadius: number, innerRadius: number, cornerRadius = 0): BezierPath {
  const count = Math.max(3, Math.floor(points));
  return rawRadialPath(Array.from({ length: count * 2 }, (_, i) => (i % 2 === 0 ? outerRadius : innerRadius)), Math.max(0, cornerRadius));
}

export const polygonPath = (points: number, radius: number, cornerRadius = 0): BezierPath => roundCorners(rawPolygonPath(points, radius, cornerRadius));

export const starPath = (points: number, outerRadius: number, innerRadius: number, cornerRadius = 0): BezierPath =>
  roundCorners(rawStarPath(points, outerRadius, innerRadius, cornerRadius));

export function geometryToPaths(geometry: Geometry): BezierPath[] {
  switch (geometry.kind) {
    case 'rectangle':
      return [rectanglePath(geometry.width, geometry.height, geometry.cornerRadius)];
    case 'ellipse':
      return [ellipsePath(geometry.width, geometry.height)];
    case 'polygon':
      return [polygonPath(geometry.points, geometry.radius, geometry.cornerRadius)];
    case 'star':
      return [starPath(geometry.points, geometry.outerRadius, geometry.innerRadius, geometry.cornerRadius)];
    case 'path':
      return geometry.paths.map(roundCorners);
    case 'text':
      return textPaths(geometry);
  }
}
