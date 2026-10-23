// Ciclos de restricciones (F73): Rive los rechaza ("Dependency cycle!", todo en la identidad), así que el motor ignora
// la restricción que cierra el ciclo, el exportador la omite con aviso y el Inspector no ofrece targets que la cerrarían.
import { describe, expect, it } from 'vitest';
import { exportWarnings } from '../export/lottie';
import { exportRiv } from '../export/riv/serialize';
import { createArtboard, createGroup, createShape } from '../model/factory';
import type { AnimDocument, DistanceConstraint } from '../model/types';
import { worldMatrixOf } from '../render/scene';
import { cyclicConstraintIds, wouldCloseCycle } from './constraints';

const distance = (id: string, targetId: string): DistanceConstraint => ({ id, kind: 'distance', targetId, distance: 10, mode: 'exact', strength: 1 });
const dot = (name: string, x: number) => createShape({ kind: 'ellipse', width: 4, height: 4 }, { x, y: 0 }, name);
const documentOf = (artboard: ReturnType<typeof createArtboard>): AnimDocument => ({ version: 2, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } });

/** A (0, 0) restringida a B y B (100, 0) restringida a A. */
function mutual() {
  const artboard = createArtboard('Ciclo', 400, 400);
  const a = dot('A', 0);
  const b = dot('B', 100);
  a.constraints = [distance('ca', b.id)];
  b.constraints = [distance('cb', a.id)];
  artboard.children.push(a, b);
  return { artboard, a, b };
}

/** Un grupo restringido a su propio hijo. */
function parentToChild() {
  const artboard = createArtboard('Ojo', 400, 400);
  const centre = createGroup([], {}, 'Centro');
  const eye = createGroup([centre], { x: 100, y: 100 }, 'Ojo');
  eye.constraints = [distance('ce', centre.id)];
  artboard.children.push(eye);
  return { artboard, eye, centre };
}

describe('ciclos de restricciones', () => {
  it('el motor ignora solo la restricción que cierra el ciclo y las demás siguen valiendo', () => {
    const { artboard, a, b } = mutual();
    expect([...cyclicConstraintIds(artboard)]).toEqual(['cb']);
    expect(worldMatrixOf(artboard, a.id)![4]).toBeCloseTo(90, 9);
    expect(worldMatrixOf(artboard, b.id)![4]).toBe(100);
  });

  it('un padre restringido a un descendiente suyo también es un ciclo', () => {
    const { artboard, eye } = parentToChild();
    expect([...cyclicConstraintIds(artboard)]).toEqual(['ce']);
    expect(worldMatrixOf(artboard, eye.id)![4]).toBe(100);
  });

  it('sin ciclos no hay restricciones ignoradas', () => {
    const artboard = createArtboard('A', 100, 100);
    const a = dot('A', 0);
    const b = dot('B', 50);
    a.constraints = [distance('c', b.id)];
    artboard.children.push(a, b);
    expect(cyclicConstraintIds(artboard).size).toBe(0);
  });

  it('el .riv omite la restricción del ciclo con aviso y escribe las demás', () => {
    const { artboard } = mutual();
    const { warnings } = exportRiv(documentOf(artboard));
    expect(warnings).toEqual(['Ciclo: B: la restricción de distancia cierra un ciclo de dependencias (Rive lo rechaza); se omite']);
    const parent = parentToChild();
    expect(exportRiv(documentOf(parent.artboard)).warnings).toEqual(['Ojo: Ojo: la restricción de distancia cierra un ciclo de dependencias (Rive lo rechaza); se omite']);
  });

  it('el aviso de Lottie nombra el ciclo', () => {
    const { artboard } = mutual();
    const warnings = exportWarnings(null, artboard);
    expect(warnings.some((w) => w.includes('1 restricción de distancia cierra un ciclo'))).toBe(true);
  });

  it('wouldCloseCycle: el propio nodo, un descendiente y lo que ya depende del nodo cierran un ciclo; un padre o un libre no', () => {
    const artboard = createArtboard('A', 400, 400);
    const centre = createGroup([], {}, 'Centro');
    const eye = createGroup([centre], {}, 'Ojo');
    const a = dot('A', 0);
    const b = dot('B', 10);
    const free = dot('Libre', 20);
    a.constraints = [distance('c', b.id)];
    artboard.children.push(eye, a, b, free);
    expect(wouldCloseCycle(artboard, eye.id, eye.id)).toBe(true);
    expect(wouldCloseCycle(artboard, eye.id, centre.id)).toBe(true);
    expect(wouldCloseCycle(artboard, centre.id, eye.id)).toBe(false);
    expect(wouldCloseCycle(artboard, b.id, a.id)).toBe(true);
    expect(wouldCloseCycle(artboard, b.id, free.id)).toBe(false);
    expect(wouldCloseCycle(artboard, a.id, free.id)).toBe(false);
    expect(wouldCloseCycle(artboard, free.id, b.id)).toBe(false);
  });
});
