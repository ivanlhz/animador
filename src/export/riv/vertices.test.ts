// Vértices animados en el .riv (F76): StraightVertex con x e y, CubicDetachedVertex con sus seis propiedades.
import { describe, expect, it } from 'vitest';
import { createAnimation, createArtboard, createId, createShape } from '../../model/factory';
import { upsertKeyframe } from '../../model/keyframes';
import type { AnimDocument, AnimatableProperty, Interpolation, ShapeNode, Vec2 } from '../../model/types';
import { classDef, findProperty, type RivClassName } from './defs';
import { RIV_CLASSES } from './defs.generated';
import { decodeRiv } from './file';
import { exportRiv } from './serialize';

const typeName = new Map<number, string>();
for (const name of Object.keys(RIV_CLASSES) as RivClassName[]) typeName.set(classDef(name).typeKey, name);

const zero: Vec2 = [0, 0];

function build(keys: { property: AnimatableProperty; frame: number; value: number; interpolation?: Interpolation }[]) {
  const shape: ShapeNode = createShape({ kind: 'path', paths: [{ vertices: [[0, 0], [100, 0], [200, 0]], inTangents: [zero, [-20, 0], zero], outTangents: [zero, [20, 0], zero], closed: false }] });
  const artboard = createArtboard('A', 400, 300);
  artboard.children.push(shape);
  const animation = createAnimation('Anim', { durationFrames: 60 });
  artboard.animations.push(animation);
  for (const key of keys) upsertKeyframe(animation, shape.id, key.property, { id: createId('key'), frame: key.frame, value: key.value, interpolation: key.interpolation ?? { type: 'linear' } });
  const document: AnimDocument = { version: 1, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
  const { bytes, warnings } = exportRiv(document);
  const objects = decodeRiv(bytes).objects.map((o) => ({ type: typeName.get(o.typeKey)!, o }));
  const get = (entry: (typeof objects)[number], cls: RivClassName, property: string) => entry.o.properties.get(findProperty(cls, property).key);
  return { objects, warnings, get };
}

describe('vértices animados en el .riv', () => {
  it('la x de un vértice recto es una pista de su StraightVertex', () => {
    const { objects, get, warnings } = build([{ property: 'vertex:0:0:x', frame: 0, value: 0 }, { property: 'vertex:0:0:x', frame: 60, value: 50 }]);
    expect(warnings).toEqual([]);
    const straight = objects.map((e, i) => ({ e, i })).filter(({ e }) => e.type === 'StraightVertex');
    expect(straight).toHaveLength(2);
    const keyed = objects.find((e) => e.type === 'KeyedObject')!;
    // Los ids de objeto cuentan desde el artboard, que es el 0.
    expect(get(keyed, 'KeyedObject', 'objectId')).toBe(straight[0].i - objects.findIndex((e) => e.type === 'Artboard'));
    const property = objects.find((e) => e.type === 'KeyedProperty')!;
    expect(get(property, 'KeyedProperty', 'propertyKey')).toBe(findProperty('PathVertex', 'x').key);
    const frames = objects.filter((e) => e.type === 'KeyFrameDouble');
    expect(frames.map((f) => get(f, 'KeyFrameDouble', 'value'))).toEqual([0, 50]);
  });

  it('las asas animadas pasan el vértice a CubicDetachedVertex, con rotación y distancia por pista', () => {
    const { objects, get } = build([
      { property: 'vertex:0:1:outRotation', frame: 0, value: 0 },
      { property: 'vertex:0:1:outRotation', frame: 60, value: 1.5 },
      { property: 'vertex:0:1:outDistance', frame: 0, value: 20 },
      { property: 'vertex:0:1:outDistance', frame: 60, value: 40 },
    ]);
    expect(objects.filter((e) => e.type === 'CubicDetachedVertex')).toHaveLength(1);
    const keys = objects.filter((e) => e.type === 'KeyedProperty').map((e) => get(e, 'KeyedProperty', 'propertyKey'));
    expect(keys).toEqual([findProperty('CubicDetachedVertex', 'outRotation').key, findProperty('CubicDetachedVertex', 'outDistance').key]);
    expect(objects.filter((e) => e.type === 'KeyFrameDouble').map((f) => get(f, 'KeyFrameDouble', 'value'))).toEqual([0, 1.5, 20, 40]);
  });

  it('las asas de entrada animadas usan inRotation e inDistance, no las de salida', () => {
    const { objects, get } = build([
      { property: 'vertex:0:1:inRotation', frame: 0, value: 3 },
      { property: 'vertex:0:1:inRotation', frame: 60, value: 4.5 },
      { property: 'vertex:0:1:inDistance', frame: 0, value: 20 },
      { property: 'vertex:0:1:inDistance', frame: 60, value: 35 },
    ]);
    const keys = objects.filter((e) => e.type === 'KeyedProperty').map((e) => get(e, 'KeyedProperty', 'propertyKey'));
    expect(keys).toEqual([findProperty('CubicDetachedVertex', 'inRotation').key, findProperty('CubicDetachedVertex', 'inDistance').key]);
    expect(keys).not.toContain(findProperty('CubicDetachedVertex', 'outRotation').key);
    expect(objects.filter((e) => e.type === 'KeyFrameDouble').map((f) => get(f, 'KeyFrameDouble', 'value'))).toEqual([3, 4.5, 20, 35]);
  });

  it('un vértice recto con las asas animadas se escribe cúbico aunque en diseño no tenga asas', () => {
    const { objects, get } = build([{ property: 'vertex:0:0:outDistance' as AnimatableProperty, frame: 0, value: 10 }]);
    // El vértice 0 es recto en diseño: la pista de asas no se admite en el modelo (supportsProperty), pero el exportador la respeta si llega.
    const cubic = objects.filter((e) => e.type === 'CubicDetachedVertex');
    expect(cubic).toHaveLength(2);
    expect(get(cubic[0], 'CubicDetachedVertex', 'outDistance')).toBe(0);
  });

  it('la interpolación cúbica de la key va con su interpolador', () => {
    const { objects } = build([
      { property: 'vertex:0:2:y', frame: 0, value: 0, interpolation: { type: 'cubic', x1: 0.42, y1: 0, x2: 0.58, y2: 1 } },
      { property: 'vertex:0:2:y', frame: 60, value: 30 },
    ]);
    expect(objects.filter((e) => e.type === 'CubicEaseInterpolator')).toHaveLength(1);
  });

  it('una pista de un vértice que no existe se omite sin romper ni avisar', () => {
    const { objects, warnings } = build([{ property: 'vertex:0:9:x', frame: 0, value: 1 }]);
    expect(warnings).toEqual([]);
    expect(objects.filter((e) => e.type === 'KeyedProperty')).toHaveLength(0);
  });
});
