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

function radialPath(radii: number[]): BezierPath {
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
  };
}

export function polygonPath(points: number, radius: number): BezierPath {
  const count = Math.max(3, Math.floor(points));
  return radialPath(Array.from({ length: count }, () => radius));
}

export function starPath(points: number, outerRadius: number, innerRadius: number): BezierPath {
  const count = Math.max(3, Math.floor(points));
  return radialPath(Array.from({ length: count * 2 }, (_, i) => (i % 2 === 0 ? outerRadius : innerRadius)));
}

export function geometryToPaths(geometry: Geometry): BezierPath[] {
  switch (geometry.kind) {
    case 'rectangle':
      return [rectanglePath(geometry.width, geometry.height, geometry.cornerRadius)];
    case 'ellipse':
      return [ellipsePath(geometry.width, geometry.height)];
    case 'polygon':
      return [polygonPath(geometry.points, geometry.radius)];
    case 'star':
      return [starPath(geometry.points, geometry.outerRadius, geometry.innerRadius)];
    case 'path':
      return geometry.paths;
    case 'text':
      return textPaths(geometry);
  }
}
