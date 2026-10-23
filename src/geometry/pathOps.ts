import type { BezierPath, DashEffect, TrimPath, Vec2 } from '../model/types';
import { applyToPoint, type Matrix } from './matrix';

/** Segmento cúbico con puntos absolutos: inicio, control 1, control 2, fin. */
export type CubicSegment = [Vec2, Vec2, Vec2, Vec2];

export function pathSegments(path: BezierPath): CubicSegment[] {
  const { vertices, inTangents, outTangents, closed } = path;
  const segments: CubicSegment[] = [];
  const count = vertices.length;
  const last = closed ? count : count - 1;
  for (let i = 0; i < last; i++) {
    const j = (i + 1) % count;
    const p0 = vertices[i];
    const p3 = vertices[j];
    segments.push([
      p0,
      [p0[0] + outTangents[i][0], p0[1] + outTangents[i][1]],
      [p3[0] + inTangents[j][0], p3[1] + inTangents[j][1]],
      p3,
    ]);
  }
  return segments;
}

export function pointOnSegment([p0, p1, p2, p3]: CubicSegment, t: number): Vec2 {
  const mt = 1 - t;
  const a = mt * mt * mt;
  const b = 3 * mt * mt * t;
  const c = 3 * mt * t * t;
  const d = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
}

const LENGTH_SAMPLES = 64;

/** Tabla de longitud acumulada a lo largo de t (muestreo uniforme). */
function lengthTable(segment: CubicSegment): number[] {
  const table = [0];
  let previous = segment[0];
  for (let i = 1; i <= LENGTH_SAMPLES; i++) {
    const point = pointOnSegment(segment, i / LENGTH_SAMPLES);
    table.push(table[i - 1] + Math.hypot(point[0] - previous[0], point[1] - previous[1]));
    previous = point;
  }
  return table;
}

function tAtLength(table: number[], length: number): number {
  const total = table[table.length - 1];
  if (length <= 0 || total === 0) return 0;
  if (length >= total) return 1;
  let i = 1;
  while (i < table.length && table[i] < length) i++;
  const span = table[i] - table[i - 1];
  const local = span === 0 ? 0 : (length - table[i - 1]) / span;
  return (i - 1 + local) / LENGTH_SAMPLES;
}

export function segmentLength(segment: CubicSegment): number {
  const table = lengthTable(segment);
  return table[table.length - 1];
}

export function pathLength(path: BezierPath): number {
  return pathSegments(path).reduce((sum, segment) => sum + segmentLength(segment), 0);
}

const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Subcurva entre t0 y t1 con De Casteljau. */
export function subSegment(segment: CubicSegment, t0: number, t1: number): CubicSegment {
  const splitRight = (s: CubicSegment, t: number): CubicSegment => {
    const [p0, p1, p2, p3] = s;
    const p01 = lerp(p0, p1, t);
    const p12 = lerp(p1, p2, t);
    const p23 = lerp(p2, p3, t);
    const p012 = lerp(p01, p12, t);
    const p123 = lerp(p12, p23, t);
    return [lerp(p012, p123, t), p123, p23, p3];
  };
  const splitLeft = (s: CubicSegment, t: number): CubicSegment => {
    const [p0, p1, p2, p3] = s;
    const p01 = lerp(p0, p1, t);
    const p12 = lerp(p1, p2, t);
    const p23 = lerp(p2, p3, t);
    const p012 = lerp(p01, p12, t);
    const p123 = lerp(p12, p23, t);
    return [p0, p01, p012, lerp(p012, p123, t)];
  };
  const right = splitRight(segment, t0);
  if (t1 >= 1) return right;
  const remapped = t0 >= 1 ? 0 : (t1 - t0) / (1 - t0);
  return splitLeft(right, remapped);
}

/** Construye un trazado abierto a partir de segmentos contiguos. */
function pathFromSegments(segments: CubicSegment[]): BezierPath {
  const vertices: Vec2[] = [segments[0][0]];
  const inTangents: Vec2[] = [[0, 0]];
  const outTangents: Vec2[] = [];
  for (const [p0, p1, p2, p3] of segments) {
    outTangents.push([p1[0] - p0[0], p1[1] - p0[1]]);
    vertices.push(p3);
    inTangents.push([p2[0] - p3[0], p2[1] - p3[1]]);
  }
  outTangents.push([0, 0]);
  return { vertices, inTangents, outTangents, closed: false };
}

interface MeasuredSegment {
  segment: CubicSegment;
  table: number[];
  /** Longitud acumulada al empezar el segmento. */
  start: number;
  length: number;
}

/** Los segmentos de un trazado con su tabla de longitudes, para extraer muchos tramos sin recalcularla. */
function measureSegments(path: BezierPath): MeasuredSegment[] {
  let start = 0;
  return pathSegments(path).map((segment) => {
    const table = lengthTable(segment);
    const length = table[table.length - 1];
    const measured = { segment, table, start, length };
    start += length;
    return measured;
  });
}

/** Extrae el tramo [from, to] (en unidades de longitud) de un trazado ya medido. */
function extractMeasured(measured: MeasuredSegment[], from: number, to: number): CubicSegment[] {
  const result: CubicSegment[] = [];
  for (const { segment, table, start: offset, length } of measured) {
    if (offset > to) break;
    const start = Math.max(from, offset);
    const end = Math.min(to, offset + length);
    if (end > start || (length === 0 && start === end && from <= offset && offset <= to)) {
      const t0 = tAtLength(table, start - offset);
      const t1 = tAtLength(table, end - offset);
      result.push(t0 === 0 && t1 === 1 ? segment : subSegment(segment, t0, t1));
    }
  }
  return result;
}

/** Extrae el tramo [from, to] (en unidades de longitud) de un trazado. */
function extractRange(path: BezierPath, from: number, to: number): CubicSegment[] {
  return extractMeasured(measureSegments(path), from, to);
}

/**
 * Límites normalizados [s, e] de Trim Path con la misma aritmética que lottie-web:
 * se recortan a 0..1, se suma el offset y se ordenan. e puede pasar de 1 (vuelta).
 */
export function trimBounds(trim: TrimPath): [number, number] {
  let offset = trim.offset % 1;
  if (offset < 0) offset += 1;
  let s = Math.min(Math.max(trim.start, 0), 1) + offset;
  let e = Math.min(Math.max(trim.end, 0), 1) + offset;
  if (s > e) [s, e] = [e, s];
  return [Math.round(s * 10000) / 10000, Math.round(e * 10000) / 10000];
}

export function isTrimIdentity(trim: TrimPath): boolean {
  const [s, e] = trimBounds(trim);
  return (s === 0 && e === 1) || (s === 1 && e === 2);
}

function trimSingle(path: BezierPath, s: number, e: number, length: number): BezierPath[] {
  if (length === 0) return [];
  let pieces: [number, number][];
  if (e <= 1) pieces = [[s * length, e * length]];
  else if (s >= 1) pieces = [[(s - 1) * length, (e - 1) * length]];
  else pieces = [[s * length, length], [0, (e - 1) * length]];

  const first = extractRange(path, pieces[0][0], pieces[0][1]);
  if (pieces.length === 1) return first.length ? [pathFromSegments(first)] : [];
  const second = extractRange(path, pieces[1][0], pieces[1][1]);
  if (path.closed) {
    const joined = [...first, ...second];
    return joined.length ? [pathFromSegments(joined)] : [];
  }
  return [first, second].filter((segments) => segments.length > 0).map(pathFromSegments);
}

/**
 * Aplica Trim Path a un conjunto de trazados.
 * synced: cada trazado se recorta entero con [s, e] (lottie m:1).
 * sequential: los trazados se tratan como un recorrido continuo (lottie m:2).
 */
export function trimPaths(paths: BezierPath[], trim: TrimPath): BezierPath[] {
  if (isTrimIdentity(trim)) return paths;
  const [s, e] = trimBounds(trim);
  if (s === e) return [];
  const lengths = paths.map(pathLength);
  if (trim.mode === 'synced' || paths.length === 1) {
    return paths.flatMap((path, i) => trimSingle(path, s, e, lengths[i]));
  }
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const ranges: [number, number][] = e <= 1 ? [[s, e]] : s >= 1 ? [[s - 1, e - 1]] : [[s, 1], [0, e - 1]];
  const result: BezierPath[] = [];
  let offset = 0;
  paths.forEach((path, i) => {
    const length = lengths[i];
    for (const [rangeStart, rangeEnd] of ranges) {
      const from = Math.max(rangeStart * total - offset, 0);
      const to = Math.min(rangeEnd * total - offset, length);
      if (to > from) {
        const segments = extractRange(path, from, to);
        if (segments.length) result.push(pathFromSegments(segments));
      }
    }
    offset += length;
  });
  return result;
}

/** Parámetros de un efecto Dash Path (los de DashEffect sin identidad). */
export type DashSpec = Pick<DashEffect, 'dashes' | 'offset' | 'offsetIsPercentage'>;

/** Tope de trazos por llamada: un patrón diminuto sobre un trazado largo se deja continuo en lugar de colgar el render. */
const MAX_DASHES = 20000;

/**
 * Discontinúa los trazados como el Dash Path del runtime de Rive (medido en la escena `dash`, docs/rive-flujo.md 5.14):
 * los Dash alternan trazo y hueco por orden y un número impar de ellos se completa con el mismo patrón (un Dash de 20 da
 * 20 de trazo y 20 de hueco); la longitud y el offset en porcentaje son fracciones 0..1 de la longitud TOTAL de todos los
 * contornos; un offset positivo empuja el patrón hacia el final del trazado; y la fase es continua: el segundo
 * contorno sigue donde acabó el primero. Cada trazo sale como un trazado abierto.
 */
export function dashPaths(paths: BezierPath[], dash: DashSpec): BezierPath[] {
  const measured = paths.map(measureSegments);
  const lengths = measured.map((segments) => segments.reduce((sum, { length }) => sum + length, 0));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const lengthOf = (value: number, isPercentage: boolean) => Math.max(isPercentage ? value * total : value, 0);
  const base = dash.dashes.map(({ length, isPercentage }) => lengthOf(length, isPercentage));
  const pattern = base.length % 2 === 1 ? [...base, ...base] : base;
  const period = pattern.reduce((sum, length) => sum + length, 0);
  if (total === 0 || period <= 0 || (total / period) * pattern.length > MAX_DASHES) return paths;

  const shift = dash.offsetIsPercentage ? dash.offset * total : dash.offset;
  let phase = ((-shift % period) + period) % period;
  let index = 0;
  for (let guard = 0; guard < pattern.length && phase >= pattern[index]; guard++) {
    phase -= pattern[index];
    index = (index + 1) % pattern.length;
  }
  let remaining = Math.max(pattern[index] - phase, 0);

  const result: BezierPath[] = [];
  measured.forEach((segments, p) => {
    const length = lengths[p];
    let at = 0;
    while (at < length) {
      const step = Math.min(remaining, length - at);
      if (index % 2 === 0 && step > 0) {
        const pieces = extractMeasured(segments, at, at + step);
        if (pieces.length) result.push(pathFromSegments(pieces));
      }
      at += step;
      remaining -= step;
      if (remaining <= 1e-9) {
        index = (index + 1) % pattern.length;
        remaining = pattern[index];
      }
    }
  });
  return result;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const EMPTY_BOUNDS: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };

export function isEmptyBounds(bounds: Bounds): boolean {
  return bounds.minX > bounds.maxX;
}

export function unionBounds(a: Bounds, b: Bounds): Bounds {
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

/** Límites aproximados (muestreo) de los trazados tras aplicar la matriz. */
export function pathsBounds(paths: BezierPath[], matrix?: Matrix): Bounds {
  let bounds = { ...EMPTY_BOUNDS };
  const include = (point: Vec2) => {
    const [x, y] = matrix ? applyToPoint(matrix, point) : point;
    bounds = { minX: Math.min(bounds.minX, x), minY: Math.min(bounds.minY, y), maxX: Math.max(bounds.maxX, x), maxY: Math.max(bounds.maxY, y) };
  };
  for (const path of paths) {
    if (path.vertices.length === 1) include(path.vertices[0]);
    for (const segment of pathSegments(path)) {
      for (let i = 0; i <= 16; i++) include(pointOnSegment(segment, i / 16));
    }
  }
  return bounds;
}

export interface PathSink {
  moveTo(x: number, y: number): void;
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void;
  closePath(): void;
}

export function tracePaths(sink: PathSink, paths: BezierPath[]): void {
  for (const path of paths) {
    if (path.vertices.length === 0) continue;
    const segments = pathSegments(path);
    sink.moveTo(path.vertices[0][0], path.vertices[0][1]);
    for (const [, p1, p2, p3] of segments) sink.bezierCurveTo(p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]);
    if (path.closed) sink.closePath();
  }
}

export function transformPath(path: BezierPath, matrix: Matrix): BezierPath {
  const vertices = path.vertices.map((v) => applyToPoint(matrix, v));
  const absolute = (tangents: Vec2[]) =>
    tangents.map((t, i) => {
      const p = applyToPoint(matrix, [path.vertices[i][0] + t[0], path.vertices[i][1] + t[1]]);
      return [p[0] - vertices[i][0], p[1] - vertices[i][1]] as Vec2;
    });
  return { vertices, inTangents: absolute(path.inTangents), outTangents: absolute(path.outTangents), closed: path.closed };
}
