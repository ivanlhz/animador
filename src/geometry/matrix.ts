import type { Transform, Vec2 } from '../model/types';

/** Matriz afín 2D [a, b, c, d, e, f] (misma convención que Canvas2D y SVG). */
export type Matrix = [number, number, number, number, number, number];

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

/** Una matriz sin inversa (determinante casi cero): aplasta el plano y `invert` devuelve la identidad. */
export function isSingular(m: Matrix): boolean {
  return Math.abs(m[0] * m[3] - m[1] * m[2]) < 1e-12;
}

export function invert(m: Matrix): Matrix {
  if (isSingular(m)) return [...IDENTITY];
  const det = m[0] * m[3] - m[1] * m[2];
  const inv = 1 / det;
  return [
    m[3] * inv,
    -m[1] * inv,
    -m[2] * inv,
    m[0] * inv,
    (m[2] * m[5] - m[3] * m[4]) * inv,
    (m[1] * m[4] - m[0] * m[5]) * inv,
  ];
}

export function applyToPoint(m: Matrix, [x, y]: Vec2): Vec2 {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/** Aplica solo la parte lineal (para vectores/tangentes). */
export function applyToVector(m: Matrix, [x, y]: Vec2): Vec2 {
  return [m[0] * x + m[2] * y, m[1] * x + m[3] * y];
}

export function translation(x: number, y: number): Matrix {
  return [1, 0, 0, 1, x, y];
}

export function rotationDeg(degrees: number): Matrix {
  const r = (degrees * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return [cos, sin, -sin, cos, 0, 0];
}

export function scaling(sx: number, sy: number): Matrix {
  return [sx, 0, 0, sy, 0, 0];
}

/** T(x,y) · R · S · T(-origin): mismo orden que la transformación de Lottie (p, r, s, a). */
export function transformToMatrix(t: Transform): Matrix {
  let m = translation(t.x, t.y);
  m = multiply(m, rotationDeg(t.rotation));
  m = multiply(m, scaling(t.scaleX, t.scaleY));
  return multiply(m, translation(-t.originX, -t.originY));
}

export interface Decomposed {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  skew: boolean;
}

/** Descompone en traslación, rotación y escala. Marca skew si la matriz no es ortogonal. */
export function decompose(m: Matrix): Decomposed {
  const [a, b, c, d, e, f] = m;
  const scaleX = Math.hypot(a, b);
  const rotation = (Math.atan2(b, a) * 180) / Math.PI;
  const det = a * d - b * c;
  const scaleY = scaleX === 0 ? Math.hypot(c, d) : det / scaleX;
  const dot = a * c + b * d;
  const skew = scaleX !== 0 && Math.abs(dot) > 1e-6 * Math.max(1, scaleX * Math.abs(scaleY));
  return { x: e, y: f, scaleX, scaleY, rotation, skew };
}

/** Factor de escala si la matriz es una semejanza (rotación, escala uniforme y traslación, con o sin espejo); null si estira o sesga. */
export function uniformScale(m: Matrix): number | null {
  const sx = Math.hypot(m[0], m[1]);
  const sy = Math.hypot(m[2], m[3]);
  if (sx === 0 || Math.abs(sx - sy) > 1e-9 * Math.max(sx, sy, 1) || Math.abs(m[0] * m[2] + m[1] * m[3]) > 1e-9 * sx * sy) return null;
  return sx;
}
