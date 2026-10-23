// Skinning en el motor: el trazado enlazado se deforma al animar la rotación de un hueso, con la
// cadena de huesos de la escena de F61 (3 huesos de 100 px sobre el eje X y un trazado que los cruza).
import { describe, expect, it } from 'vitest';
import { resolveArtboard } from '../engine/evaluate';
import { applyToPoint, type Matrix } from '../geometry/matrix';
import { createAnimation, createArtboard, createBone, createShape } from '../model/factory';
import { upsertKeyframe } from '../model/keyframes';
import type { Artboard, BezierPath, BoneNode, ShapeNode, Vec2 } from '../model/types';
import { bindShape } from './bind';
import { buildRenderList, type ShapeRenderItem } from './scene';

import { fillOf, strokeOf } from '../model/testing/paintsTestkit';
const straight = (vertices: Vec2[]): BezierPath => ({ vertices, inTangents: vertices.map(() => [0, 0]), outTangents: vertices.map(() => [0, 0]), closed: false });

/** Cadena b1 -> b2 -> b3 de 100 px desde (50, 100) y un trazado de 7 vértices a lo largo de ella. */
function rig() {
  const artboard = createArtboard('Rig', 400, 300);
  const b1 = createBone(100, { x: 50, y: 100 }, 'b1');
  const b2 = createBone(100, { x: 100 }, 'b2');
  const b3 = createBone(100, { x: 100 }, 'b3');
  b2.children.push(b3);
  b1.children.push(b2);
  const shape = createShape({ kind: 'path', paths: [straight([[0, 0], [50, 0], [100, 0], [150, 0], [200, 0], [250, 0], [300, 0]])] }, { x: 50, y: 100 }, 'cinta');
  fillOf(shape).enabled = false;
  strokeOf(shape).enabled = true;
  artboard.children.push(shape, b1);
  expect(bindShape(artboard, shape.id, [b1.id, b2.id, b3.id])).toBeNull();
  return { artboard, shape, b1, b2, b3 };
}

const animate = (artboard: Artboard, boneId: string, property: 'rotation' | 'length', frame0: number, value0: number, frame1: number, value1: number) => {
  const animation = createAnimation('rot');
  upsertKeyframe(animation, boneId, property, { id: 'k0', frame: frame0, value: value0, interpolation: { type: 'linear' } });
  upsertKeyframe(animation, boneId, property, { id: 'k1', frame: frame1, value: value1, interpolation: { type: 'linear' } });
  artboard.animations.push(animation);
  return animation;
};

const worldVertices = (artboard: Artboard, shape: ShapeNode): Vec2[] => {
  const item = buildRenderList(artboard).find((i): i is ShapeRenderItem => i.kind === 'shape' && i.shape.id === shape.id)!;
  const matrix: Matrix = item.matrix;
  return item.paths[0].vertices.map((v) => applyToPoint(matrix, v));
};

const expectNear = (actual: Vec2[], expected: Vec2[]) => {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((v, i) => {
    expect(v[0]).toBeCloseTo(expected[i][0], 3);
    expect(v[1]).toBeCloseTo(expected[i][1], 3);
  });
};

describe('trazado enlazado a una cadena de huesos', () => {
  it('en la pose del bind se ve exactamente el trazado de diseño', () => {
    const { artboard, shape } = rig();
    expectNear(worldVertices(artboard, shape), [[50, 100], [100, 100], [150, 100], [200, 100], [250, 100], [300, 100], [350, 100]]);
  });

  it('cada vértice sigue a su hueso: girar el hueso del medio mueve solo los vértices que lo siguen', () => {
    const { artboard, shape, b2 } = rig();
    const animation = animate(artboard, b2.id, 'rotation', 0, 0, 10, 90);
    const posed = resolveArtboard(artboard, animation, 10);
    const vertices = worldVertices(posed, shape);
    // b1 no gira: sus vértices (los de x local 0, 50 y los que le tocan) quedan donde estaban.
    expectNear(vertices.slice(0, 2), [[50, 100], [100, 100]]);
    // b2 gira 90 grados alrededor de su origen (150, 100): el vértice de (200, 100) acaba 50 px más abajo, en (150, 150).
    expectNear([vertices[2], vertices[3]], [[150, 100], [150, 150]]);
    // b3 cuelga de b2: gira con él y su origen sube a la punta de b2, ahora hacia abajo.
    expectNear([vertices[6]], [[150, 300]]);
  });

  it('animar la rotación de la raíz mueve todos los vértices como un sólido', () => {
    const { artboard, shape, b1 } = rig();
    const animation = animate(artboard, b1.id, 'rotation', 0, 0, 10, 90);
    const vertices = worldVertices(resolveArtboard(artboard, animation, 10), shape);
    // Gira 90 grados alrededor de la raíz (50, 100): el punto a +300 en X acaba 300 px más abajo.
    expectNear(vertices, [[50, 100], [50, 150], [50, 200], [50, 250], [50, 300], [50, 350], [50, 400]]);
  });

  it('alargar un hueso desplaza a sus huesos hijos (la x de un hijo es la longitud del padre) y, con ellos, a su trazado', () => {
    const { artboard, shape, b1, b3 } = rig();
    const animation = animate(artboard, b1.id, 'length', 0, 100, 10, 150);
    const posed = resolveArtboard(artboard, animation, 10);
    const b2Posed = (posed.children[1] as BoneNode).children[0] as BoneNode;
    expect(b2Posed.transform.x).toBe(150);
    // Los vértices de b2 y b3 se desplazan 50 px a la derecha; los de b1 se quedan.
    const vertices = worldVertices(posed, shape);
    expect(vertices[0][0]).toBeCloseTo(50, 3);
    expect(vertices[6][0]).toBeCloseTo(400, 3);
    expect(b3.id).toBeTruthy();
  });

  it('una forma enlazada se mueve con los huesos aunque su propia transformación cambie: Rive la coloca en el artboard', () => {
    const { artboard, shape, b2 } = rig();
    shape.transform.x += 40;
    const posed = resolveArtboard(artboard, animate(artboard, b2.id, 'rotation', 0, 0, 10, 0), 5);
    expectNear(worldVertices(posed, shape), [[50, 100], [100, 100], [150, 100], [200, 100], [250, 100], [300, 100], [350, 100]]);
  });

  it('sin Bind el trazado no se deforma al girar los huesos', () => {
    const { artboard, shape, b2 } = rig();
    shape.skin = undefined;
    const posed = resolveArtboard(artboard, animate(artboard, b2.id, 'rotation', 0, 0, 10, 90), 10);
    expectNear(worldVertices(posed, shape), [[50, 100], [100, 100], [150, 100], [200, 100], [250, 100], [300, 100], [350, 100]]);
  });
});

describe('Bind', () => {
  it('rechaza lo que no es un trazado y avisa si no hay huesos', () => {
    const artboard = createArtboard();
    const rectangle = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 });
    const bone = createBone(10);
    artboard.children.push(rectangle, bone);
    expect(bindShape(artboard, rectangle.id, [bone.id])).toBe('notPath');
    const path = createShape({ kind: 'path', paths: [straight([[0, 0], [10, 0]])] });
    artboard.children.push(path);
    expect(bindShape(artboard, path.id, [])).toBe('noBones');
    expect(path.skin).toBeUndefined();
  });

  it('da a cada vértice el 100 % del hueso más cercano', () => {
    const { shape } = rig();
    expect(shape.skin!.tendons).toHaveLength(3);
    const owners = shape.skin!.weights[0].map((vertex) => vertex[0].tendon);
    expect(owners).toEqual([0, 0, 0, 1, 1, 2, 2]);
    shape.skin!.weights[0].forEach((vertex) => expect(vertex).toHaveLength(1));
  });
});
