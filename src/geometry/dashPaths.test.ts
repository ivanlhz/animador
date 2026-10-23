// Dash Path con la semántica medida en el runtime 2.45.0 (docs/rive-flujo.md 5.14, escena `dash`).
import { describe, expect, it } from 'vitest';
import type { BezierPath, TrimPath } from '../model/types';
import { dashPaths, pathsBounds, trimPaths, type DashSpec } from './pathOps';

const line = (x0: number, x1: number, y = 0): BezierPath => ({
  vertices: [[x0, y], [x1, y]],
  inTangents: [[0, 0], [0, 0]],
  outTangents: [[0, 0], [0, 0]],
  closed: false,
});

const dash = (lengths: number[], values: Partial<Omit<DashSpec, 'dashes'>> & { percent?: boolean } = {}): DashSpec => ({
  dashes: lengths.map((length) => ({ length, isPercentage: values.percent ?? false })),
  offset: values.offset ?? 0,
  offsetIsPercentage: values.offsetIsPercentage ?? false,
});

/** Intervalos [x0, x1] de cada trazo, redondeados al décimo (la tabla de longitudes de pathOps muestrea 64 puntos por curva). */
const spans = (paths: BezierPath[]) =>
  paths.map((path) => {
    const { minX, maxX } = pathsBounds([path]);
    return [Math.round(minX * 10) / 10, Math.round(maxX * 10) / 10];
  });

const sequential = (start: number, end: number): TrimPath => ({ start, end, offset: 0, mode: 'sequential' });

describe('dashPaths', () => {
  it('alterna trazo y hueco por orden: 20, 10 sobre 300 px', () => {
    const result = spans(dashPaths([line(0, 300)], dash([20, 10])));
    expect(result).toHaveLength(10);
    expect(result[0]).toEqual([0, 20]);
    expect(result[1]).toEqual([30, 50]);
    expect(result[9]).toEqual([270, 290]);
  });

  it('un solo Dash se completa con el mismo hueco', () => {
    expect(spans(dashPaths([line(0, 100)], dash([20])))).toEqual([[0, 20], [40, 60], [80, 100]]);
  });

  it('un número impar de Dash repite el patrón entero (10, 5, 5 y luego 10, 5, 5 con trazo y hueco cambiados)', () => {
    expect(spans(dashPaths([line(0, 70)], dash([10, 5, 5])))).toEqual([[0, 10], [15, 20], [30, 35], [40, 50], [55, 60]]);
  });

  it('la longitud en porcentaje es una fracción 0..1: 0,1 y 0,05 sobre 300 px dan trazos de 30 y huecos de 15', () => {
    const result = spans(dashPaths([line(0, 300)], dash([0.1, 0.05], { percent: true })));
    expect(result[0]).toEqual([0, 30]);
    expect(result[1]).toEqual([45, 75]);
  });

  it('10 en porcentaje (no 0..100) es un trazo de 3000 px: línea continua', () => {
    expect(spans(dashPaths([line(0, 300)], dash([10, 5], { percent: true })))).toEqual([[0, 300]]);
  });

  it('un offset positivo empuja el patrón hacia el final del trazado', () => {
    const result = spans(dashPaths([line(0, 300)], dash([40, 20], { offset: 5 })));
    expect(result[0]).toEqual([5, 45]);
    expect(result[1]).toEqual([65, 105]);
  });

  it('un offset negativo adelanta el patrón y el primer trazo se acorta', () => {
    const result = spans(dashPaths([line(0, 300)], dash([40, 20], { offset: -5 })));
    expect(result[0]).toEqual([0, 35]);
    expect(result[1]).toEqual([55, 95]);
  });

  it('el offset en porcentaje es una fracción de la longitud: 0,1 sobre 300 px desplaza 30 px', () => {
    const result = spans(dashPaths([line(0, 300)], dash([40, 20], { offset: 0.1, offsetIsPercentage: true })));
    expect(result[0]).toEqual([0, 10]);
    expect(result[1]).toEqual([30, 70]);
  });

  it('un offset en porcentaje de 9 (2700 px, 45 periodos de 60) no cambia nada', () => {
    const plain = spans(dashPaths([line(0, 300)], dash([40, 20])));
    expect(spans(dashPaths([line(0, 300)], dash([40, 20], { offset: 9, offsetIsPercentage: true })))).toEqual(plain);
  });

  it('con dos contornos la fase es continua: 20, 10 sobre 200 y 100 px deja 10 px de hueco al empezar el segundo', () => {
    const result = spans(dashPaths([line(0, 200), line(0, 100, 50)], dash([20, 10])));
    expect(result).toHaveLength(7 + 3);
    expect(result.slice(7)).toEqual([[10, 30], [40, 60], [70, 90]]);
  });

  it('con dos contornos el porcentaje cuenta sobre el total (300), no por contorno, y el trazo cortado sigue en el segundo', () => {
    const result = spans(dashPaths([line(0, 200), line(0, 100, 50)], dash([0.1, 0.1], { percent: true })));
    expect(result).toEqual([[0, 30], [60, 90], [120, 150], [180, 200], [0, 10], [40, 70]]);
  });

  it('Trim antes de Dash: los trazos empiezan en el inicio recortado', () => {
    const result = spans(dashPaths(trimPaths([line(0, 300)], sequential(0.05, 0.5)), dash([20, 10])));
    expect(result[0]).toEqual([15, 35]);
    expect(result[1]).toEqual([45, 65]);
  });

  it('Dash antes de Trim: el recorte cuenta sobre la longitud sumada de los trazos', () => {
    // 10 trazos de 20 px son 200 px de tinta: 0,05..0,5 va de la tinta 10 a la 100, o sea hasta el quinto trazo.
    const result = spans(trimPaths(dashPaths([line(0, 300)], dash([20, 10])), sequential(0.05, 0.5)));
    expect(result).toEqual([[10, 20], [30, 50], [60, 80], [90, 110], [120, 140]]);
  });

  it('un patrón vacío o de longitud 0 deja el trazado como está', () => {
    const paths = [line(0, 100)];
    expect(dashPaths(paths, dash([0]))).toBe(paths);
    expect(dashPaths(paths, dash([]))).toBe(paths);
  });

  it('un patrón diminuto sobre un trazado largo no cuelga el render', () => {
    const paths = [line(0, 1e6)];
    expect(dashPaths(paths, dash([0.01]))).toBe(paths);
  });

  it('un trazado cerrado se corta en trazos abiertos que siguen el contorno', () => {
    const corners: BezierPath['vertices'] = [[0, 0], [100, 0], [100, 100], [0, 100]];
    const square: BezierPath = { vertices: corners, inTangents: corners.map(() => [0, 0]), outTangents: corners.map(() => [0, 0]), closed: true };
    const result = dashPaths([square], dash([100, 100]));
    expect(result).toHaveLength(2);
    expect(result.every((path) => !path.closed)).toBe(true);
    expect(pathsBounds([result[0]])).toMatchObject({ minX: 0, maxX: 100, minY: 0, maxY: 0 });
    expect(pathsBounds([result[1]])).toMatchObject({ minX: 0, maxX: 100, minY: 100, maxY: 100 });
  });
});
