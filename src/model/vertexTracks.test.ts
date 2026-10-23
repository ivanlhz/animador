import { describe, expect, it } from 'vitest';
import { evaluateProperty, resolveArtboard } from '../engine/evaluate';
import { createAnimation, createArtboard, createId, createShape } from './factory';
import { upsertKeyframe } from './keyframes';
import { readProperty, supportsProperty, writeProperty } from './properties';
import type { Animation, Artboard, BezierPath, ShapeNode, Vec2 } from './types';
import {
  applyVertexValues,
  dropVertexTracks,
  parseVertexProperty,
  propertyOrder,
  remapVertexTracks,
  vertexProperty,
  vertexPropertyLabel,
  type PathGeometry,
} from './vertexTracks';

const zero: Vec2 = [0, 0];

const path = (): BezierPath => ({
  vertices: [[0, 0], [100, 0], [200, 0]],
  inTangents: [zero, [-20, 0], zero],
  outTangents: [zero, [20, 0], zero],
  closed: false,
});

function setup(): { artboard: Artboard; shape: ShapeNode; animation: Animation } {
  const shape = createShape({ kind: 'path', paths: [path()] });
  const artboard = createArtboard('A', 400, 300);
  artboard.children.push(shape);
  const animation = createAnimation('Anim', { durationFrames: 60 });
  artboard.animations.push(animation);
  return { artboard, shape, animation };
}

const key = (animation: Animation, nodeId: string, property: ReturnType<typeof vertexProperty>, frame: number, value: number) =>
  upsertKeyframe(animation, nodeId, property, { id: createId('key'), frame, value, interpolation: { type: 'linear' } });

describe('nombre de la propiedad', () => {
  it('se escribe y se lee de vuelta', () => {
    const property = vertexProperty(1, 3, 'outRotation');
    expect(property).toBe('vertex:1:3:outRotation');
    expect(parseVertexProperty(property)).toEqual({ path: 1, index: 3, channel: 'outRotation' });
  });

  it('rechaza lo que no es una propiedad de vértice', () => {
    expect(parseVertexProperty('x')).toBeNull();
    expect(parseVertexProperty('vertex:0:1:zoom')).toBeNull();
    expect(parseVertexProperty('vertex:a:1:x')).toBeNull();
  });

  it('tiene etiqueta para el Timeline y va después de las propiedades de la capa', () => {
    expect(vertexPropertyLabel('vertex:0:2:x')).toBe('Vertex 3 X');
    expect(vertexPropertyLabel('vertex:1:0:inDistance')).toBe('Path 2 · Vertex 1 In Distance');
    expect(vertexPropertyLabel('opacity')).toBeNull();
    const base = ['x', 'y', 'opacity'];
    expect(propertyOrder('opacity', base)).toBeLessThan(propertyOrder('vertex:0:0:x', base));
    expect(propertyOrder('vertex:0:0:y', base)).toBeLessThan(propertyOrder('vertex:0:1:x', base));
  });
});

describe('applyVertexValues', () => {
  it('mueve el vértice sin tocar el original', () => {
    const geometry: PathGeometry = { kind: 'path', paths: [path()] };
    const moved = applyVertexValues(geometry, [{ path: 0, index: 0, channel: 'x', value: 10 }, { path: 0, index: 0, channel: 'y', value: -5 }]);
    expect(moved.paths[0].vertices[0]).toEqual([10, -5]);
    expect(geometry.paths[0].vertices[0]).toEqual([0, 0]);
  });

  it('las asas se interpolan en polar: rotación y distancia', () => {
    const geometry: PathGeometry = { kind: 'path', paths: [path()] };
    const turned = applyVertexValues(geometry, [{ path: 0, index: 1, channel: 'outRotation', value: Math.PI / 2 }]);
    expect(turned.paths[0].outTangents[1][0]).toBeCloseTo(0);
    expect(turned.paths[0].outTangents[1][1]).toBeCloseTo(20);
    expect(turned.paths[0].inTangents[1]).toEqual([-20, 0]);
  });

  it('la asa de entrada gira y se alarga sin tocar la de salida (espejo de la de salida)', () => {
    const geometry: PathGeometry = { kind: 'path', paths: [path()] };
    const turned = applyVertexValues(geometry, [{ path: 0, index: 1, channel: 'inRotation', value: Math.PI / 2 }]);
    expect(turned.paths[0].inTangents[1][0]).toBeCloseTo(0, 9);
    expect(turned.paths[0].inTangents[1][1]).toBeCloseTo(20, 9);
    expect(turned.paths[0].outTangents[1]).toEqual([20, 0]);
    const longer = applyVertexValues(geometry, [{ path: 0, index: 1, channel: 'inDistance', value: 50 }]);
    expect(longer.paths[0].inTangents[1][0]).toBeCloseTo(-50, 9);
    expect(longer.paths[0].inTangents[1][1]).toBeCloseTo(0, 9);
    expect(longer.paths[0].outTangents[1]).toEqual([20, 0]);
  });

  it('inRotation e inDistance juntas dan la asa de entrada exacta', () => {
    const geometry: PathGeometry = { kind: 'path', paths: [path()] };
    const result = applyVertexValues(geometry, [
      { path: 0, index: 1, channel: 'inRotation', value: 1 },
      { path: 0, index: 1, channel: 'inDistance', value: 30 },
    ]);
    expect(result.paths[0].inTangents[1][0]).toBeCloseTo(30 * Math.cos(1), 9);
    expect(result.paths[0].inTangents[1][1]).toBeCloseTo(30 * Math.sin(1), 9);
  });

  it('distancia y rotación de una asa se aplican juntas aunque la distancia sea 0', () => {
    const geometry: PathGeometry = { kind: 'path', paths: [path()] };
    const result = applyVertexValues(geometry, [
      { path: 0, index: 1, channel: 'outDistance', value: 0 },
      { path: 0, index: 1, channel: 'outRotation', value: 1 },
    ]);
    expect(Math.hypot(...result.paths[0].outTangents[1])).toBe(0);
    const later = applyVertexValues(result, [{ path: 0, index: 1, channel: 'outDistance', value: 10 }]);
    expect(Math.hypot(...later.paths[0].outTangents[1])).toBeCloseTo(10);
  });

  it('ignora un vértice que no existe', () => {
    const geometry: PathGeometry = { kind: 'path', paths: [path()] };
    expect(applyVertexValues(geometry, [{ path: 0, index: 9, channel: 'x', value: 1 }, { path: 4, index: 0, channel: 'x', value: 1 }]).paths[0].vertices).toEqual(geometry.paths[0].vertices);
  });
});

describe('leer, escribir y soportar propiedades de vértice', () => {
  it('lee x, y y las asas en polar', () => {
    const { shape } = setup();
    expect(readProperty(shape, 'vertex:0:1:x')).toBe(100);
    expect(readProperty(shape, 'vertex:0:1:outDistance')).toBeCloseTo(20);
    expect(readProperty(shape, 'vertex:0:1:inRotation')).toBeCloseTo(Math.PI);
    expect(readProperty(shape, 'vertex:0:7:x')).toBe(0);
  });

  it('escribe en la geometría', () => {
    const { shape } = setup();
    writeProperty(shape, 'vertex:0:2:y', 33);
    expect(shape.geometry.kind === 'path' && shape.geometry.paths[0].vertices[2]).toEqual([200, 33]);
  });

  it('un vértice recto solo anima x e y', () => {
    const { shape } = setup();
    expect(supportsProperty(shape, 'vertex:0:0:x')).toBe(true);
    expect(supportsProperty(shape, 'vertex:0:0:outDistance')).toBe(false);
    expect(supportsProperty(shape, 'vertex:0:1:outDistance')).toBe(true);
    expect(supportsProperty(shape, 'vertex:0:5:x')).toBe(false);
  });

  it('una forma que no es un trazado no tiene vértices', () => {
    const rectangle = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 });
    expect(supportsProperty(rectangle, 'vertex:0:0:x')).toBe(false);
  });
});

describe('evaluar la animación', () => {
  it('interpola la posición del vértice y deja el diseño intacto', () => {
    const { artboard, shape, animation } = setup();
    key(animation, shape.id, 'vertex:0:0:x', 0, 0);
    key(animation, shape.id, 'vertex:0:0:x', 60, 60);
    const pose = resolveArtboard(artboard, animation, 30);
    const posed = pose.children[0] as ShapeNode;
    expect(posed.geometry.kind === 'path' && posed.geometry.paths[0].vertices[0][0]).toBeCloseTo(30);
    expect(shape.geometry.kind === 'path' && shape.geometry.paths[0].vertices[0][0]).toBe(0);
  });

  it('mezcla en polar: media vuelta de una asa pasa por el cuarto, no por el centro', () => {
    const { artboard, shape, animation } = setup();
    key(animation, shape.id, 'vertex:0:1:outRotation', 0, 0);
    key(animation, shape.id, 'vertex:0:1:outRotation', 60, Math.PI);
    const posed = resolveArtboard(artboard, animation, 30).children[0] as ShapeNode;
    const out = posed.geometry.kind === 'path' ? posed.geometry.paths[0].outTangents[1] : [NaN, NaN];
    expect(out[0]).toBeCloseTo(0);
    expect(out[1]).toBeCloseTo(20);
  });

  it('evaluateProperty devuelve el valor animado', () => {
    const { shape, animation } = setup();
    key(animation, shape.id, 'vertex:0:2:y', 0, 0);
    key(animation, shape.id, 'vertex:0:2:y', 60, 80);
    expect(evaluateProperty(shape, animation, 'vertex:0:2:y', 15)).toBeCloseTo(20);
  });

  it('ignora la pista de las asas de un vértice recto', () => {
    const { artboard, shape, animation } = setup();
    key(animation, shape.id, 'vertex:0:0:outDistance', 0, 50);
    const posed = resolveArtboard(artboard, animation, 0).children[0] as ShapeNode;
    expect(posed.geometry.kind === 'path' && posed.geometry.paths[0].outTangents[0]).toEqual([0, 0]);
  });
});

describe('mantener las pistas al cambiar los vértices', () => {
  it('remapVertexTracks renombra y quita', () => {
    const { shape, animation } = setup();
    key(animation, shape.id, 'vertex:0:1:x', 0, 1);
    key(animation, shape.id, 'vertex:0:2:x', 0, 2);
    key(animation, shape.id, 'vertex:1:2:x', 0, 3);
    key(animation, shape.id, 'opacity' as never, 0, 1);
    remapVertexTracks([animation], shape.id, 0, (i) => (i === 1 ? null : i > 1 ? i - 1 : i));
    expect(animation.tracks.map((t) => t.property).sort()).toEqual(['opacity', 'vertex:0:1:x', 'vertex:1:2:x']);
  });

  it('dropVertexTracks quita solo los canales pedidos de ese vértice', () => {
    const { shape, animation } = setup();
    key(animation, shape.id, 'vertex:0:1:x', 0, 1);
    key(animation, shape.id, 'vertex:0:1:outDistance', 0, 1);
    dropVertexTracks([animation], shape.id, { path: 0, index: 1 }, ['outDistance']);
    expect(animation.tracks.map((t) => t.property)).toEqual(['vertex:0:1:x']);
  });
});
