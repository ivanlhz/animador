// Punto de inicio y sentido del trazado de las formas paramétricas: los de rive-runtime (Rectangle, Polygon, Star),
// porque Trim Path recorta el perímetro contando desde ahí.
import { describe, expect, it } from 'vitest';
import { pathLength, pathSegments } from './pathOps';
import { polygonPath, rectanglePath, starPath } from './shapes';

describe('Rectangle como en rive-runtime', () => {
  it('sin esquinas empieza en la esquina superior izquierda y va hacia la derecha (sentido horario en pantalla)', () => {
    const path = rectanglePath(120, 80, 0);
    expect(path.vertices).toEqual([
      [-60, -40],
      [60, -40],
      [60, 40],
      [-60, 40],
    ]);
    expect(path.closed).toBe(true);
    expect(path.inTangents.concat(path.outTangents).every((t) => t[0] === 0 && t[1] === 0)).toBe(true);
  });

  it('con esquinas empieza en el tramo recto de la izquierda donde acaba la curva de la esquina superior izquierda', () => {
    const path = rectanglePath(120, 80, 16);
    expect(path.vertices).toHaveLength(8);
    expect(path.vertices[0]).toEqual([-60, -24]);
    expect(path.vertices[1]).toEqual([-44, -40]);
    expect(path.vertices[2]).toEqual([44, -40]);
    expect(path.vertices[3]).toEqual([60, -24]);
  });

  it('el primer segmento sin esquinas es el lado superior, de izquierda a derecha', () => {
    const path = rectanglePath(100, 100, 0);
    const first = pathSegments(path)[0];
    expect(first[0]).toEqual([-50, -50]);
    expect(first[3]).toEqual([50, -50]);
    expect(pathLength(path)).toBeCloseTo(400);
  });
});

describe('Polygon y Star como en rive-runtime', () => {
  it('el polígono empieza arriba y avanza en sentido horario', () => {
    const path = polygonPath(4, 10);
    expect(path.vertices[0][0]).toBeCloseTo(0);
    expect(path.vertices[0][1]).toBeCloseTo(-10);
    expect(path.vertices[1][0]).toBeCloseTo(10);
    expect(path.vertices[1][1]).toBeCloseTo(0);
  });

  it('la estrella empieza en un vértice exterior arriba y alterna con el interior', () => {
    const path = starPath(5, 10, 4);
    expect(path.vertices).toHaveLength(10);
    expect(path.vertices[0][0]).toBeCloseTo(0);
    expect(path.vertices[0][1]).toBeCloseTo(-10);
    expect(Math.hypot(...path.vertices[1])).toBeCloseTo(4);
    expect(path.vertices[1][0]).toBeGreaterThan(0);
  });
});
