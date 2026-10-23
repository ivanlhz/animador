import { describe, expect, it } from 'vitest';
import type { BezierPath, Vec2 } from '../model/types';
import {
  dragHandle,
  fromPolar,
  insertVertex,
  nearestSegment,
  removeVertices,
  setVertexType,
  toPolar,
  toggleClosed,
  toggleStraightMirrored,
  unwrapAngle,
  vertexType,
  vertexTypes,
} from './vertexEdit';

const zero: Vec2 = [0, 0];

const triangle = (): BezierPath => ({
  vertices: [[0, 0], [100, 0], [50, 80]],
  inTangents: [zero, zero, zero],
  outTangents: [zero, zero, zero],
  closed: true,
});

const curved = (): BezierPath => ({
  vertices: [[0, 0], [100, 0], [200, 0]],
  inTangents: [zero, [-20, -10], zero],
  outTangents: [zero, [20, 10], zero],
  closed: false,
});

describe('polar', () => {
  it('convierte ida y vuelta', () => {
    const polar = toPolar([3, 4]);
    expect(polar.distance).toBeCloseTo(5);
    const back = fromPolar(polar.rotation, polar.distance);
    expect(back[0]).toBeCloseTo(3);
    expect(back[1]).toBeCloseTo(4);
  });

  it('un vector cero tiene rotación 0 y distancia 0', () => {
    expect(toPolar([0, 0])).toEqual({ rotation: 0, distance: 0 });
  });

  it('unwrapAngle elige el equivalente más cercano a la referencia', () => {
    expect(unwrapAngle(-3, 3)).toBeCloseTo(-3 + 2 * Math.PI);
    expect(unwrapAngle(3, -3)).toBeCloseTo(3 - 2 * Math.PI);
    expect(unwrapAngle(0.5, 0.4)).toBeCloseTo(0.5);
  });
});

describe('tipo de vértice', () => {
  it('deduce el tipo de las tangentes', () => {
    const path = curved();
    expect(vertexType(path, 0)).toBe('straight');
    expect(vertexType(path, 1)).toBe('mirrored');
    path.outTangents[1] = [40, 20];
    expect(vertexType(path, 1)).toBe('asymmetric');
    path.outTangents[1] = [10, 30];
    expect(vertexType(path, 1)).toBe('detached');
  });

  it('respeta el tipo guardado si es coherente y lo corrige si no', () => {
    const path = curved();
    path.types = ['straight', 'detached', 'straight'];
    expect(vertexType(path, 1)).toBe('detached');
    path.types = ['straight', 'straight', 'straight'];
    expect(vertexType(path, 1)).toBe('mirrored');
    path.types = ['mirrored', 'mirrored', 'mirrored'];
    expect(vertexType(path, 0)).toBe('mirrored');
    path.outTangents[1] = [40, 20];
    expect(vertexType(path, 1)).toBe('asymmetric');
  });

  it('vertexTypes devuelve uno por vértice', () => {
    expect(vertexTypes(curved())).toEqual(['straight', 'mirrored', 'straight']);
  });
});

describe('dragHandle', () => {
  it('Detached mueve solo el asa arrastrada', () => {
    const path = curved();
    path.types = ['straight', 'detached', 'straight'];
    const result = dragHandle(path, 1, 'out', [30, 30]);
    expect(result.out).toEqual([30, 30]);
    expect(result.in).toEqual([-20, -10]);
  });

  it('Mirrored refleja rotación y longitud', () => {
    const result = dragHandle(curved(), 1, 'in', [-10, 40]);
    expect(result.in).toEqual([-10, 40]);
    expect(result.out).toEqual([10, -40]);
  });

  it('Asymmetric comparte rotación y conserva la longitud del otro lado', () => {
    const path = curved();
    path.outTangents[1] = [40, 20];
    path.inTangents[1] = [-20, -10];
    expect(vertexType(path, 1)).toBe('asymmetric');
    const otherLength = Math.hypot(...path.inTangents[1]);
    const result = dragHandle(path, 1, 'out', [0, 50]);
    expect(result.out).toEqual([0, 50]);
    expect(Math.hypot(...result.in)).toBeCloseTo(otherLength);
    expect(result.in[0]).toBeCloseTo(0);
    expect(result.in[1]).toBeLessThan(0);
  });

  it('Asymmetric con el asa arrastrada a cero deja la dirección del otro lado', () => {
    const path = curved();
    path.outTangents[1] = [40, 20];
    path.inTangents[1] = [-20, -10];
    const result = dragHandle(path, 1, 'out', [0, 0]);
    expect(result.out).toEqual([0, 0]);
    expect(result.in).toEqual([-20, -10]);
  });

  it('Straight no tiene asas que arrastrar', () => {
    const result = dragHandle(triangle(), 0, 'out', [10, 10]);
    expect(result.out).toEqual([0, 0]);
    expect(result.in).toEqual([0, 0]);
  });
});

describe('setVertexType', () => {
  it('Straight borra las tangentes y el radio no cambia', () => {
    const path = setVertexType(curved(), 1, 'straight');
    expect(path.inTangents[1]).toEqual([0, 0]);
    expect(path.outTangents[1]).toEqual([0, 0]);
    expect(vertexType(path, 1)).toBe('straight');
  });

  it('de Straight a curvo crea asas a un tercio del vecino más cercano, en la dirección del trazado', () => {
    const path = setVertexType(triangle(), 1, 'mirrored');
    const out = path.outTangents[1];
    const into = path.inTangents[1];
    expect(Math.hypot(...out)).toBeGreaterThan(0);
    expect(into[0]).toBeCloseTo(-out[0]);
    expect(into[1]).toBeCloseTo(-out[1]);
    expect(vertexType(path, 1)).toBe('mirrored');
  });

  it('Mirrored desde Detached mantiene el asa de salida y refleja la de entrada', () => {
    const path = curved();
    path.outTangents[1] = [10, 30];
    const result = setVertexType(path, 1, 'mirrored');
    expect(result.outTangents[1]).toEqual([10, 30]);
    expect(result.inTangents[1]).toEqual([-10, -30]);
  });

  it('Asymmetric desde Detached alinea la entrada con la salida y conserva su longitud', () => {
    const path = curved();
    path.outTangents[1] = [0, 30];
    path.inTangents[1] = [-20, 0];
    const result = setVertexType(path, 1, 'asymmetric');
    expect(result.outTangents[1]).toEqual([0, 30]);
    expect(result.inTangents[1][0]).toBeCloseTo(0);
    expect(result.inTangents[1][1]).toBeCloseTo(-20);
    expect(vertexType(result, 1)).toBe('asymmetric');
  });

  it('Detached solo cambia la etiqueta', () => {
    const result = setVertexType(curved(), 1, 'detached');
    expect(result.inTangents[1]).toEqual([-20, -10]);
    expect(vertexType(result, 1)).toBe('detached');
  });

  it('quita el radio de un vértice que deja de ser recto', () => {
    const path = { ...triangle(), radii: [0, 12, 0] };
    expect(setVertexType(path, 1, 'mirrored').radii).toBeUndefined();
  });

  it('no muta el original', () => {
    const path = curved();
    setVertexType(path, 1, 'straight');
    expect(path.inTangents[1]).toEqual([-20, -10]);
  });
});

describe('toggleStraightMirrored (Ctrl+clic de Rive)', () => {
  it('de recto pasa a Mirrored y de curvo a Straight', () => {
    const curvedPath = toggleStraightMirrored(triangle(), 0);
    expect(vertexType(curvedPath, 0)).toBe('mirrored');
    expect(vertexType(toggleStraightMirrored(curvedPath, 0), 0)).toBe('straight');
  });
});

describe('insertVertex', () => {
  it('en un tramo recto crea un vértice recto en el punto y no cambia la forma', () => {
    const path = insertVertex(triangle(), 0, 0.5);
    expect(path.vertices).toHaveLength(4);
    expect(path.vertices[1]).toEqual([50, 0]);
    expect(path.inTangents[1]).toEqual([0, 0]);
    expect(path.outTangents[1]).toEqual([0, 0]);
    expect(path.closed).toBe(true);
  });

  it('en un tramo curvo conserva la curva (De Casteljau)', () => {
    const original = curved();
    const split = insertVertex(original, 0, 0.5);
    expect(split.vertices).toHaveLength(4);
    // El tramo 0 es una cúbica de (0,0) a (100,0) con control 2 en (80,-10): el punto medio sale de la fórmula.
    const mid = split.vertices[1];
    expect(mid[0]).toBeCloseTo(0.125 * 0 + 0.375 * 0 + 0.375 * 80 + 0.125 * 100);
    expect(mid[1]).toBeCloseTo(0.375 * -10);
    // En y los dos tramos nuevos siguen empalmados con tangente continua en el vértice nuevo.
    const a = split.inTangents[1];
    const b = split.outTangents[1];
    expect(a[0] * b[1] - a[1] * b[0]).toBeCloseTo(0);
  });

  it('en el tramo de cierre añade el vértice al final', () => {
    const path = insertVertex(triangle(), 2, 0.5);
    expect(path.vertices).toHaveLength(4);
    expect(path.vertices[3]).toEqual([25, 40]);
  });

  it('mantiene los radios y los tipos alineados con los vértices', () => {
    const base = { ...triangle(), radii: [5, 0, 7], types: ['straight', 'straight', 'straight'] as BezierPath['types'] };
    const path = insertVertex(base, 0, 0.5);
    expect(path.radii).toEqual([5, 0, 0, 7]);
    expect(path.types).toHaveLength(4);
  });
});

describe('removeVertices', () => {
  it('quita los vértices indicados y sus radios y tipos', () => {
    const base = { ...triangle(), radii: [1, 2, 3] };
    const path = removeVertices({ ...base, vertices: [...base.vertices, [0, 80]], inTangents: [...base.inTangents, zero], outTangents: [...base.outTangents, zero], radii: [1, 2, 3, 4] }, [1])!;
    expect(path.vertices).toHaveLength(3);
    expect(path.radii).toEqual([1, 3, 4]);
  });

  it('devuelve null si quedarían menos de 2 vértices', () => {
    expect(removeVertices(triangle(), [0, 1])).toBeNull();
  });
});

describe('toggleClosed', () => {
  it('abre y cierra', () => {
    expect(toggleClosed(triangle()).closed).toBe(false);
    expect(toggleClosed(curved()).closed).toBe(true);
  });
});

describe('nearestSegment', () => {
  it('encuentra el segmento y el parámetro t más cercanos', () => {
    const hit = nearestSegment(triangle(), [50, 2], 6)!;
    expect(hit.segment).toBe(0);
    expect(hit.t).toBeCloseTo(0.5, 1);
    expect(hit.distance).toBeCloseTo(2, 1);
  });

  it('null si el punto está lejos de todo', () => {
    expect(nearestSegment(triangle(), [50, -40], 6)).toBeNull();
  });
});
