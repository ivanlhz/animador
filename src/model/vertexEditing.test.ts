import { describe, expect, it } from 'vitest';
import { createAnimation, createArtboard, createId, createShape } from './factory';
import { upsertKeyframe } from './keyframes';
import type { Animation, Artboard, ShapeNode, Vec2 } from './types';
import { allVertexProperties, insertVertexIn, patchChannels, removeVerticesIn, setVertexTypesIn, writeVertexPatches } from './vertexEditing';
import { vertexProperty } from './vertexTracks';

const zero: Vec2 = [0, 0];

function scene(): { artboard: Artboard; shape: ShapeNode; animation: Animation } {
  const shape = createShape({
    kind: 'path',
    paths: [{ vertices: [[0, 0], [100, 0], [200, 0], [300, 0]], inTangents: [zero, [-20, 0], zero, zero], outTangents: [zero, [20, 0], zero, zero], closed: false }],
  });
  const artboard = createArtboard('A', 400, 300);
  artboard.children.push(shape);
  const animation = createAnimation('Anim');
  artboard.animations.push(animation);
  return { artboard, shape, animation };
}

const key = (animation: Animation, shape: ShapeNode, property: ReturnType<typeof vertexProperty>, value = 1) =>
  upsertKeyframe(animation, shape.id, property, { id: createId('key'), frame: 0, value, interpolation: { type: 'linear' } });

const tracksOf = (animation: Animation) => animation.tracks.map((t) => t.property).sort();
const vertices = (shape: ShapeNode) => (shape.geometry.kind === 'path' ? shape.geometry.paths[0].vertices : []);

describe('writeVertexPatches', () => {
  it('escribe posición y asas', () => {
    const { shape } = scene();
    writeVertexPatches(shape, [{ path: 0, index: 1, position: [101, 2], inTangent: [-5, 0], outTangent: [5, 0] }]);
    const path = shape.geometry.kind === 'path' ? shape.geometry.paths[0] : null;
    expect(path?.vertices[1]).toEqual([101, 2]);
    expect(path?.inTangents[1]).toEqual([-5, 0]);
    expect(path?.outTangents[1]).toEqual([5, 0]);
  });
});

describe('patchChannels', () => {
  it('una posición da x e y', () => {
    const channels = patchChannels([{ path: 0, index: 2, position: [7, 8] }], () => 0);
    expect(channels).toEqual([
      { property: 'vertex:0:2:x', value: 7 },
      { property: 'vertex:0:2:y', value: 8 },
    ]);
  });

  it('un asa da rotación y distancia, y la rotación no da la vuelta larga', () => {
    const [rotation, distance] = patchChannels([{ path: 0, index: 1, outTangent: [-10, -0.0001] }], () => Math.PI + 0.3);
    expect(rotation.property).toBe('vertex:0:1:outRotation');
    expect(rotation.value).toBeCloseTo(Math.PI, 3);
    expect(Math.abs(rotation.value - (Math.PI + 0.3))).toBeLessThan(Math.PI);
    expect(distance.value).toBeCloseTo(10);
  });

  it('un asa sin longitud conserva la rotación de referencia', () => {
    const [rotation, distance] = patchChannels([{ path: 0, index: 1, inTangent: [0, 0] }], () => 1.25);
    expect(rotation.value).toBe(1.25);
    expect(distance.value).toBe(0);
  });
});

describe('allVertexProperties (Shift+K)', () => {
  it('x e y de los rectos y las seis de los curvos', () => {
    const { shape } = scene();
    const properties = allVertexProperties(shape);
    expect(properties.filter((p) => p.startsWith('vertex:0:0:'))).toEqual(['vertex:0:0:x', 'vertex:0:0:y']);
    expect(properties.filter((p) => p.startsWith('vertex:0:1:'))).toHaveLength(6);
    expect(properties).toHaveLength(2 + 6 + 2 + 2);
  });
});

describe('insertVertexIn', () => {
  it('renumera las pistas de los vértices de después y quita las asas de los vecinos del corte', () => {
    const { artboard, shape, animation } = scene();
    key(animation, shape, 'vertex:0:1:outDistance');
    key(animation, shape, 'vertex:0:1:x');
    key(animation, shape, 'vertex:0:2:x');
    key(animation, shape, 'vertex:0:3:y');
    const index = insertVertexIn(artboard, shape, 0, 1, 0.5);
    expect(index).toBe(2);
    expect(vertices(shape)).toHaveLength(5);
    expect(tracksOf(animation)).toEqual(['vertex:0:1:x', 'vertex:0:3:x', 'vertex:0:4:y']);
  });

  it('un tramo recto no pierde ninguna pista de asa', () => {
    const { artboard, shape, animation } = scene();
    key(animation, shape, 'vertex:0:1:outDistance');
    insertVertexIn(artboard, shape, 0, 2, 0.5);
    expect(tracksOf(animation)).toEqual(['vertex:0:1:outDistance']);
  });

  it('rechaza un tramo que no existe', () => {
    const { artboard, shape } = scene();
    expect(insertVertexIn(artboard, shape, 0, 3, 0.5)).toBeNull();
    expect(insertVertexIn(artboard, shape, 2, 0, 0.5)).toBeNull();
  });
});

describe('removeVerticesIn', () => {
  it('quita las pistas del vértice borrado y renumera las demás', () => {
    const { artboard, shape, animation } = scene();
    key(animation, shape, 'vertex:0:1:x');
    key(animation, shape, 'vertex:0:2:x');
    key(animation, shape, 'vertex:0:3:y');
    expect(removeVerticesIn(artboard, shape, 0, [1])).toBe(true);
    expect(vertices(shape)).toHaveLength(3);
    expect(tracksOf(animation)).toEqual(['vertex:0:1:x', 'vertex:0:2:y']);
  });

  it('no deja un trazado con menos de 2 vértices', () => {
    const { artboard, shape } = scene();
    expect(removeVerticesIn(artboard, shape, 0, [0, 1, 2])).toBe(false);
    expect(vertices(shape)).toHaveLength(4);
  });
});

describe('setVertexTypesIn', () => {
  it('pasar a Straight quita las pistas de las asas pero no las de la posición', () => {
    const { artboard, shape, animation } = scene();
    key(animation, shape, 'vertex:0:1:outDistance');
    key(animation, shape, 'vertex:0:1:x');
    setVertexTypesIn(artboard, shape, [{ path: 0, index: 1 }], 'straight');
    expect(tracksOf(animation)).toEqual(['vertex:0:1:x']);
    expect(shape.geometry.kind === 'path' && shape.geometry.paths[0].outTangents[1]).toEqual([0, 0]);
  });
});
