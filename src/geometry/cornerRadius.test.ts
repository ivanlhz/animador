import { describe, expect, it } from 'vitest';
import type { BezierPath, Vec2 } from '../model/types';
import { createArtboard, createShape } from '../model/factory';
import { hitTestNode } from './hitTest';
import { pathSegments } from './pathOps';
import { geometryToPaths, polygonPath, roundCorners, starPath } from './shapes';

const zero = (n: number): Vec2[] => Array.from({ length: n }, () => [0, 0]);
const polyline = (points: Vec2[], closed: boolean, radii?: number[]): BezierPath => ({ vertices: points, inTangents: zero(points.length), outTangents: zero(points.length), closed, radii });
const square = (radii: number[]) => polyline([[0, 0], [100, 0], [100, 100], [0, 100]], true, radii);

describe('roundCorners (Path::buildPath de Rive con un StraightVertex con radio)', () => {
  it('sin radios devuelve el mismo trazado', () => {
    const path = square([0, 0, 0, 0]);
    expect(roundCorners(square([0, 0, 0, 0])).vertices).toEqual(path.vertices);
    const plain = polyline([[0, 0], [10, 0], [10, 10]], true);
    expect(roundCorners(plain)).toBe(plain);
  });

  it('una esquina de 90º pasa a dos puntos a r del vértice y una curva con los controles a r - ideal (0,4477 r)', () => {
    const rounded = roundCorners(square([0, 20, 0, 0]));
    // El vértice (100, 0) se sustituye por (80, 0) y (100, 20).
    expect(rounded.vertices).toEqual([[0, 0], [80, 0], [100, 20], [100, 100], [0, 100]]);
    expect(rounded.radii).toBeUndefined();
    const curve = pathSegments(rounded)[1];
    expect(curve[0]).toEqual([80, 0]);
    expect(curve[3]).toEqual([100, 20]);
    // ideal = 4/3 tan(π/8) r = 0,5523 r: los controles quedan a 0,4477 r del vértice, sobre cada lado.
    expect(curve[1][0]).toBeCloseTo(100 - 20 * 0.4477, 3);
    expect(curve[1][1]).toBeCloseTo(0, 6);
    expect(curve[2][0]).toBeCloseTo(100, 6);
    expect(curve[2][1]).toBeCloseTo(20 * 0.4477, 3);
  });

  it('el radio se recorta a la mitad del lado más corto: un 60 en un lado de 100 se queda en 50 y los vecinos no se pisan', () => {
    const rounded = roundCorners(square([60, 60, 60, 60]));
    // Cada vértice redondeado con 50 (la mitad del lado): los puntos nuevos se juntan en los puntos medios.
    const xs = rounded.vertices.map(([x]) => x).sort((a, b) => a - b);
    expect(xs.filter((x) => x === 50)).toHaveLength(4);
    expect(Math.max(...rounded.vertices.flat())).toBe(100);
  });

  it('un trazado abierto no redondea sus extremos, y un vértice curvo no se redondea', () => {
    const open = polyline([[0, 0], [50, 0], [50, 50]], false, [20, 20, 20]);
    const rounded = roundCorners(open);
    expect(rounded.vertices[0]).toEqual([0, 0]);
    expect(rounded.vertices.at(-1)).toEqual([50, 50]);
    expect(rounded.vertices).toHaveLength(4);
    const curved: BezierPath = { ...square([20, 20, 20, 20]), outTangents: [[0, 0], [0, 0], [10, 0], [0, 0]] };
    expect(roundCorners(curved).vertices).toHaveLength(7);
  });

  it('el vecino curvo cuenta con su punto de control: la mitad del lado se mide hasta él', () => {
    // El vértice 1 tiene como vecino anterior al 0, con una tangente de salida que acorta el lado a 2 * 6 = 12.
    const path: BezierPath = { ...polyline([[0, 0], [100, 0], [100, 100]], true, [0, 40, 0]), outTangents: [[6, 0], [0, 0], [0, 0]] };
    const rounded = roundCorners(path);
    // toPrev mide 94 (hasta el control del vecino): el radio se recorta a 47 en vez de a 50.
    expect(rounded.vertices[1][0]).toBeCloseTo(100 - 40, 6);
    const tight: BezierPath = { ...polyline([[0, 0], [100, 0], [100, 100]], true, [0, 80, 0]), outTangents: [[6, 0], [0, 0], [0, 0]] };
    expect(roundCorners(tight).vertices[1][0]).toBeCloseTo(100 - 47, 6);
  });

  it('el triángulo del icono de play: tres esquinas, seis vértices, y la punta viva queda fuera', () => {
    const play = polygonPath(3, 40, 8);
    expect(play.vertices).toHaveLength(6);
    expect(polygonPath(3, 40, 0).vertices).toHaveLength(3);
    const star = starPath(5, 46, 20, 4);
    expect(star.vertices).toHaveLength(20);
  });
});

describe('esquinas y zona de impacto', () => {
  it('la esquina viva de un triángulo redondeado ya no responde, pero el cuerpo sí', () => {
    const artboard = createArtboard();
    const sharp = createShape({ kind: 'polygon', points: 3, radius: 60 }, { x: 100, y: 100 });
    const rounded = createShape({ kind: 'polygon', points: 3, radius: 60, cornerRadius: 24 }, { x: 100, y: 100 });
    artboard.children.push(sharp, rounded);
    // La punta de arriba está en (100, 40).
    expect(hitTestNode(artboard, sharp.id, [100, 43])).toBe(true);
    expect(hitTestNode(artboard, rounded.id, [100, 43])).toBe(false);
    expect(hitTestNode(artboard, rounded.id, [100, 100])).toBe(true);
  });

  it('geometryToPaths aplica los radios de un trazado sin tocar el modelo', () => {
    const path = square([0, 20, 0, 0]);
    const [rounded] = geometryToPaths({ kind: 'path', paths: [path] });
    expect(rounded.vertices).toHaveLength(5);
    expect(path.vertices).toHaveLength(4);
  });
});
