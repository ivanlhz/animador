import { describe, expect, it } from 'vitest';
import { decompose, multiply, rotationDeg, scaling, transformToMatrix, translation, applyToPoint } from './matrix';
import { pathLength, pathsBounds, trimPaths } from './pathOps';
import { ellipsePath, rectanglePath, starPath } from './shapes';

const trim = (start: number, end: number, offset = 0) => ({ start, end, offset, mode: 'synced' as const });

describe('primitivas', () => {
  it('el rectángulo empieza en la esquina superior izquierda como Rectangle de rive-runtime', () => {
    const path = rectanglePath(100, 50, 0);
    expect(path.vertices[0]).toEqual([-50, -25]);
    expect(path.vertices[1]).toEqual([50, -25]);
    expect(pathLength(path)).toBeCloseTo(300, 3);
  });

  it('la elipse circular mide aproximadamente 2πr', () => {
    expect(pathLength(ellipsePath(100, 100))).toBeCloseTo(Math.PI * 100, 0);
  });

  it('la estrella alterna radio exterior e interior empezando arriba', () => {
    const path = starPath(5, 50, 20);
    expect(path.vertices).toHaveLength(10);
    expect(path.vertices[0][0]).toBeCloseTo(0);
    expect(path.vertices[0][1]).toBeCloseTo(-50);
    expect(Math.hypot(...path.vertices[1])).toBeCloseTo(20);
  });
});

describe('trimPaths', () => {
  const square = rectanglePath(100, 100, 0);

  it('sin recorte devuelve el mismo trazado', () => {
    expect(trimPaths([square], trim(0, 1))).toEqual([square]);
  });

  it('start = end deja el trazado vacío', () => {
    expect(trimPaths([square], trim(0.3, 0.3))).toEqual([]);
  });

  it('la mitad del cuadrado mide la mitad del perímetro y queda abierta', () => {
    const [half] = trimPaths([square], trim(0, 0.5));
    expect(half.closed).toBe(false);
    expect(pathLength(half)).toBeCloseTo(200, 1);
    expect(half.vertices[0]).toEqual([-50, -50]);
  });

  it('el offset da la vuelta y une los tramos en trazados cerrados', () => {
    const result = trimPaths([square], trim(0, 0.5, 0.75));
    expect(result).toHaveLength(1);
    expect(pathLength(result[0])).toBeCloseTo(200, 1);
  });

  it('sequential reparte el recorrido entre varios trazados', () => {
    const a = rectanglePath(100, 100, 0);
    const b = rectanglePath(100, 100, 0);
    const result = trimPaths([a, b], { start: 0, end: 0.5, offset: 0, mode: 'sequential' });
    const total = result.reduce((sum, p) => sum + pathLength(p), 0);
    expect(total).toBeCloseTo(400, 1);
    expect(result).toHaveLength(1);
  });
});

describe('matrices', () => {
  it('transformToMatrix sitúa el origen en (x, y)', () => {
    const m = transformToMatrix({ x: 10, y: 20, originX: 5, originY: 5, scaleX: 2, scaleY: 2, rotation: 90, opacity: 1 });
    const p = applyToPoint(m, [5, 5]);
    expect(p[0]).toBeCloseTo(10);
    expect(p[1]).toBeCloseTo(20);
  });

  it('decompose recupera traslación, rotación y escala', () => {
    const m = multiply(multiply(translation(3, 4), rotationDeg(30)), scaling(2, 0.5));
    const d = decompose(m);
    expect(d.x).toBeCloseTo(3);
    expect(d.rotation).toBeCloseTo(30);
    expect(d.scaleX).toBeCloseTo(2);
    expect(d.scaleY).toBeCloseTo(0.5);
    expect(d.skew).toBe(false);
  });

  it('pathsBounds calcula la caja', () => {
    const bounds = pathsBounds([rectanglePath(40, 20, 0)]);
    expect(bounds).toEqual({ minX: -20, minY: -10, maxX: 20, maxY: 10 });
  });
});
