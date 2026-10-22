// Distance Constraint (F73, adelantado de F65): la fórmula de DistanceConstraint::constrain de Rive sobre la matriz de mundo.
import { describe, expect, it } from 'vitest';
import { createArtboard, createGroup, createShape } from '../model/factory';
import type { Artboard, DistanceConstraint, DistanceMode, SceneNode } from '../model/types';
import { buildRenderList, parentMatrixOf, worldMatrixOf } from '../render/scene';
import { constrainedWorlds, hasConstraints } from './constraints';
import { hitTestNode } from './hitTest';

const distance = (targetId: string | null, patch: Partial<DistanceConstraint> = {}): DistanceConstraint => ({ id: `c-${targetId}`, kind: 'distance', targetId, distance: 10, mode: 'closer', strength: 1, ...patch });
const dot = (name: string, x: number, y: number) => createShape({ kind: 'ellipse', width: 4, height: 4 }, { x, y }, name);
const position = (artboard: Artboard, node: SceneNode): [number, number] => {
  const m = worldMatrixOf(artboard, node.id)!;
  return [m[4], m[5]];
};

/** Un nodo a (x, y) restringido a otro en el origen. */
function pair(mode: DistanceMode, x: number, y: number, patch: Partial<DistanceConstraint> = {}) {
  const artboard = createArtboard('A', 400, 400);
  const target = dot('Target', 0, 0);
  const node = dot('Nodo', x, y);
  node.constraints = [distance(target.id, { mode, ...patch })];
  artboard.children.push(target, node);
  return { artboard, target, node };
}

describe('Distance Constraint', () => {
  it('sin restricciones no cambia nada', () => {
    const artboard = createArtboard('A', 100, 100);
    artboard.children.push(dot('A', 3, 4));
    expect(hasConstraints(artboard)).toBe(false);
  });

  it('Closer: dentro de la distancia no actúa; fuera se queda a esa distancia, en la dirección del nodo', () => {
    const near = pair('closer', 3, 4);
    expect(position(near.artboard, near.node)).toEqual([3, 4]);
    const far = pair('closer', 30, 40);
    const [x, y] = position(far.artboard, far.node);
    expect(x).toBeCloseTo(6, 9);
    expect(y).toBeCloseTo(8, 9);
  });

  it('Further: lejos no actúa; dentro se aleja hasta la distancia', () => {
    const far = pair('further', 30, 40);
    expect(position(far.artboard, far.node)).toEqual([30, 40]);
    const near = pair('further', 3, 4);
    const [x, y] = position(near.artboard, near.node);
    expect(x).toBeCloseTo(6, 9);
    expect(y).toBeCloseTo(8, 9);
  });

  it('Exact: siempre a esa distancia', () => {
    for (const [x, y] of [[3, 4], [30, 40]]) {
      const { artboard, node } = pair('exact', x, y);
      expect(Math.hypot(...position(artboard, node))).toBeCloseTo(10, 9);
    }
  });

  it('Strength mezcla la posición del nodo con la restringida', () => {
    const { artboard, node } = pair('closer', 30, 40, { strength: 0.5 });
    const [x, y] = position(artboard, node);
    expect(x).toBeCloseTo((30 + 6) / 2, 9);
    expect(y).toBeCloseTo((40 + 8) / 2, 9);
    const none = pair('closer', 30, 40, { strength: 0 });
    expect(position(none.artboard, none.node)).toEqual([30, 40]);
  });

  it('con el nodo encima del target (menos de 0,001 px) no se mueve', () => {
    const { artboard, node } = pair('exact', 0.0005, 0);
    expect(position(artboard, node)).toEqual([0.0005, 0]);
  });

  it('un target sin definir o que ya no existe no hace nada', () => {
    const { artboard, node } = pair('closer', 30, 40);
    node.constraints![0].targetId = null;
    expect(position(artboard, node)).toEqual([30, 40]);
    node.constraints![0].targetId = 'no-existe';
    expect(position(artboard, node)).toEqual([30, 40]);
  });

  it('la distancia es entre posiciones (x, y), no entre cajas ni con el origen aparte', () => {
    const artboard = createArtboard('A', 400, 400);
    const target = dot('Target', 100, 100);
    const node = createShape({ kind: 'rectangle', width: 50, height: 50, cornerRadius: 0 }, { x: 160, y: 100, originX: 20, originY: 5 }, 'Caja');
    node.constraints = [distance(target.id, { distance: 10 })];
    artboard.children.push(target, node);
    // Su posición (x, y) es donde cae su origen: a 60 px del target, y se queda a 10 px.
    const world = worldMatrixOf(artboard, node.id)!;
    expect(world[4] + 20).toBeCloseTo(110, 9);
    expect(world[5] + 5).toBeCloseTo(100, 9);
  });

  it('se aplica sobre el mundo, con el padre ya compuesto, y los hijos siguen al nodo restringido', () => {
    const artboard = createArtboard('A', 400, 400);
    const target = dot('Target', 100, 100);
    const child = dot('Hijo', 5, 0);
    const parent = createGroup([child], { x: 300, y: 100, scaleX: 2, scaleY: 2, rotation: 90 }, 'Padre');
    parent.constraints = [distance(target.id, { distance: 20 })];
    artboard.children.push(target, parent);
    // El padre cae a (100 + 20, 100); el hijo, a 5 * 2 de él, girado 90º: (120, 110).
    expect(position(artboard, parent)).toEqual([120, 100]);
    const [x, y] = position(artboard, child);
    expect(x).toBeCloseTo(120, 9);
    expect(y).toBeCloseTo(110, 9);
    // La matriz del padre del hijo es la restringida.
    expect(parentMatrixOf(artboard, child.id)![4]).toBeCloseTo(120, 9);
  });

  it('el target puede estar más abajo en el árbol y su propia restricción cuenta antes', () => {
    const artboard = createArtboard('A', 400, 400);
    const a = dot('A', 200, 0);
    const b = dot('B', 400, 0);
    const c = dot('C', 0, 0);
    a.constraints = [distance(b.id, { distance: 50 })];
    b.constraints = [distance(c.id, { distance: 100 })];
    artboard.children.push(a, b, c);
    // B queda a 100 de C: en (100, 0); A queda a 50 de B ya restringido: en (150, 0).
    expect(position(artboard, b)).toEqual([100, 0]);
    expect(position(artboard, a)).toEqual([150, 0]);
  });

  it('un ciclo no se cuelga: la restricción que lo cierra se ignora', () => {
    const artboard = createArtboard('A', 400, 400);
    const a = dot('A', 0, 0);
    const b = dot('B', 100, 0);
    a.constraints = [distance(b.id, { distance: 10, mode: 'exact' })];
    b.constraints = [distance(a.id, { distance: 10, mode: 'exact' })];
    artboard.children.push(a, b);
    expect(() => constrainedWorlds(artboard)).not.toThrow();
    const [ax] = position(artboard, a);
    expect(Math.abs(ax - 100)).toBeCloseTo(10, 9);
  });

  it('un nodo no puede ser su propio target ni el de uno de sus antepasados sin cerrar el ciclo', () => {
    const artboard = createArtboard('A', 400, 400);
    const child = dot('Hijo', 50, 0);
    const parent = createGroup([child], { x: 0, y: 0 }, 'Padre');
    parent.constraints = [distance(child.id, { distance: 10, mode: 'exact' })];
    child.constraints = [distance(child.id)];
    artboard.children.push(parent);
    expect(() => constrainedWorlds(artboard)).not.toThrow();
    expect(position(artboard, child)).toEqual([50, 0]);
  });

  it('la lista de dibujo, el hit-test y las matrices usan el mundo restringido', () => {
    const { artboard, node } = pair('closer', 30, 40);
    const item = buildRenderList(artboard).find((i) => i.kind === 'shape' && i.shape.id === node.id)!;
    expect([item.matrix[4], item.matrix[5]]).toEqual([expect.closeTo(6, 9), expect.closeTo(8, 9)]);
    // Su caja de 4 x 4 está ahora en (6, 8), no en (30, 40).
    expect(hitTestNode(artboard, node.id, [6, 8])).toBe(true);
    expect(hitTestNode(artboard, node.id, [30, 40])).toBe(false);
  });
});
