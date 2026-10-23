import { describe, expect, it } from 'vitest';
import type { Geometry } from '../model/types';
import { isProcedural, proceduralToPaths } from './convertToPath';
import { geometryToPaths } from './shapes';

const cases: [string, Geometry][] = [
  ['rectángulo', { kind: 'rectangle', width: 120, height: 60, cornerRadius: 0 }],
  ['rectángulo con esquinas', { kind: 'rectangle', width: 120, height: 60, cornerRadius: 14 }],
  ['elipse', { kind: 'ellipse', width: 90, height: 50 }],
  ['polígono', { kind: 'polygon', points: 6, radius: 40 }],
  ['polígono con esquinas', { kind: 'polygon', points: 5, radius: 40, cornerRadius: 8 }],
  ['estrella', { kind: 'star', points: 5, outerRadius: 50, innerRadius: 22 }],
  ['estrella con esquinas', { kind: 'star', points: 7, outerRadius: 50, innerRadius: 22, cornerRadius: 5 }],
];

describe('proceduralToPaths', () => {
  it.each(cases)('%s: el trazado convertido se pinta igual que la forma', (_name, geometry) => {
    const converted = proceduralToPaths(geometry)!;
    expect(geometryToPaths({ kind: 'path', paths: converted })).toEqual(geometryToPaths(geometry));
  });

  it('el polígono redondeado conserva el radio por vértice (sigue editable) y el recto no escribe radios', () => {
    expect(proceduralToPaths({ kind: 'polygon', points: 5, radius: 40, cornerRadius: 8 })![0].radii).toEqual([8, 8, 8, 8, 8]);
    expect(proceduralToPaths({ kind: 'polygon', points: 5, radius: 40 })![0].radii).toBeUndefined();
  });

  it('el rectángulo son 4 vértices rectos; con esquinas conserva el radio por vértice y sin ellas no escribe radios', () => {
    expect(proceduralToPaths(cases[0][1])![0].vertices).toHaveLength(4);
    expect(proceduralToPaths(cases[0][1])![0].radii).toBeUndefined();
    expect(proceduralToPaths(cases[1][1])![0].vertices).toHaveLength(4);
    expect(proceduralToPaths(cases[1][1])![0].radii).toEqual([14, 14, 14, 14]);
  });

  it('un trazado no se convierte', () => {
    expect(proceduralToPaths({ kind: 'path', paths: [] })).toBeNull();
    expect(isProcedural({ kind: 'path', paths: [] })).toBe(false);
    expect(isProcedural(cases[2][1])).toBe(true);
  });
});
