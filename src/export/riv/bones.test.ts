// .riv de F61: Bone, RootBone, Skin, Tendon, Weight y CubicWeight. El runtime oficial los verifica en check:riv (escenas bones-*).
import { describe, expect, it } from 'vitest';
import { BONE_RIG, boneRigExample } from '../../examples/boneRigExample';
import { packWeights } from '../../geometry/skinning';
import { makeTestPng } from '../../importers/testing/pngFixture';
import { createArtboard, createBone, createDocument, createGroup, createImage, createShape } from '../../model/factory';
import { bytesToBase64 } from '../../text/fonts';
import type { AnimDocument, ShapeNode } from '../../model/types';
import { exportLottie, exportWarnings } from '../lottie';
import { classDef, findProperty, type RivClassName } from './defs';
import { RIV_CLASSES } from './defs.generated';
import { decodeRiv } from './file';
import { exportRiv } from './serialize';

const typeName = new Map<number, string>();
for (const name of Object.keys(RIV_CLASSES) as RivClassName[]) typeName.set(classDef(name).typeKey, name);

function decode(document: AnimDocument) {
  const { bytes, warnings } = exportRiv(document);
  const objects = decodeRiv(bytes).objects.map((o) => ({ type: typeName.get(o.typeKey)!, get: (cls: RivClassName, property: string) => o.properties.get(findProperty(cls, property).key) }));
  const base = objects.findIndex((o) => o.type === 'Artboard');
  const at = (type: string) => objects.flatMap((o, i) => (o.type === type ? [{ index: i - base, object: o }] : []));
  return { objects, warnings, at, base };
}

describe('huesos', () => {
  it('el hueso raíz es un RootBone con su posición y longitud; los hijos, Bone sin x ni y', () => {
    const { at } = decode(boneRigExample());
    const [root] = at('RootBone');
    expect(root.object.get('RootBone', 'x')).toBe(BONE_RIG.root[0]);
    expect(root.object.get('RootBone', 'y')).toBe(BONE_RIG.root[1]);
    expect(root.object.get('Bone', 'length')).toBe(BONE_RIG.length);
    const bones = at('Bone');
    expect(bones).toHaveLength(2);
    // Un Bone hijo calcula su x: no se escribe (la clave de Node.x no existe en su clase).
    for (const { object } of bones) {
      expect(object.get('Bone', 'length')).toBe(BONE_RIG.length);
      expect(object.get('Node', 'x')).toBeUndefined();
    }
  });

  it('cada hueso cuelga de su padre: el raíz del artboard, el segundo del raíz y el tercero del segundo', () => {
    const { at } = decode(boneRigExample());
    const [root] = at('RootBone');
    const [second, third] = at('Bone');
    expect(root.object.get('Component', 'parentId')).toBe(0);
    expect(second.object.get('Component', 'parentId')).toBe(root.index);
    expect(third.object.get('Component', 'parentId')).toBe(second.index);
    expect(root.object.get('Component', 'name')).toBe('Hueso 1');
  });

  it('un grupo, una forma o una imagen colgados de un hueso son sus hijos en el .riv y no llevan aviso en Lottie', () => {
    const document = createDocument();
    const artboard = document.artboards[0];
    const bone = createBone(80, { x: 10, y: 20 });
    const rectangle = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, { x: 40 }, 'Caja');
    const group = createGroup([], { x: 60 }, 'Grupo');
    bone.children.push(rectangle, group);
    artboard.children.push(bone);
    const { at, warnings } = decode(document);
    const [rootBone] = at('RootBone');
    expect(warnings).toEqual([]);
    const [shape] = at('Shape');
    expect(shape.object.get('Component', 'parentId')).toBe(rootBone.index);
    expect(at('Node').some(({ object }) => object.get('Component', 'parentId') === rootBone.index)).toBe(true);
    expect(exportWarnings(null, artboard)).toEqual([]);
  });

  it('una imagen colgada de un hueso es su hija en el .riv y en Lottie es solo una transformación', () => {
    const document = createDocument();
    const asset = { id: 'img_ojo', name: 'ojo.png', format: 'png' as const, width: 24, height: 20, data: bytesToBase64(makeTestPng(24, 20).slice().buffer) };
    document.images = [asset];
    const artboard = document.artboards[0];
    const bone = createBone(60, { x: 30, y: 40 });
    bone.children.push(createImage(asset, { x: 30 }, 'Ojo'));
    artboard.children.push(bone);
    const { at, warnings } = decode(document);
    expect(warnings).toEqual([]);
    expect(at('Image')[0].object.get('Component', 'parentId')).toBe(at('RootBone')[0].index);
    expect(exportWarnings(null, artboard)).toEqual([]);
    expect(exportLottie(artboard, null, { images: [asset] }).layers.some((layer) => layer.ty === 2 && layer.nm === 'Ojo')).toBe(true);
  });

  it('las keys de x e y del hueso raíz usan las propiedades de RootBone, y la longitud y el giro las de Bone y TransformComponent', () => {
    const { objects, at } = decode(boneRigExample());
    const [root] = at('RootBone');
    const [second] = at('Bone');
    const keyed = (objectIndex: number) => {
      const start = objects.findIndex((o, i) => o.type === 'KeyedObject' && o.get('KeyedObject', 'objectId') === objectIndex && i > 0);
      const keys: number[] = [];
      for (let i = start + 1; i < objects.length && objects[i].type !== 'KeyedObject'; i++) if (objects[i].type === 'KeyedProperty') keys.push(objects[i].get('KeyedProperty', 'propertyKey') as number);
      return keys;
    };
    const rootKeys = keyed(root.index);
    expect(rootKeys).toContain(findProperty('RootBone', 'x').key);
    expect(rootKeys).toContain(findProperty('TransformComponent', 'rotation').key);
    expect(rootKeys).not.toContain(findProperty('Node', 'x').key);
    expect(keyed(second.index)).toContain(findProperty('Bone', 'length').key);
  });
});

describe('Skin, Tendon y pesos', () => {
  it('el Skin cuelga del PointsPath con la matriz de mundo que tenía la forma al hacer el Bind', () => {
    const document = boneRigExample();
    const { at } = decode(document);
    const [path] = at('PointsPath');
    const [skin] = at('Skin');
    expect(skin.object.get('Component', 'parentId')).toBe(path.index);
    const shape = document.artboards[0].children[0] as ShapeNode;
    const [xx, xy, yx, yy, tx, ty] = shape.skin!.bind;
    for (const [property, value] of [['xx', xx], ['xy', xy], ['yx', yx], ['yy', yy], ['tx', tx], ['ty', ty]] as const) {
      expect(skin.object.get('Skin', property)).toBeCloseTo(value, 5);
    }
    // Los defaults de Rive son xx = yy = 1 y el resto 0: se escriben siempre, aunque coincidan con ellos.
    expect(skin.object.get('Skin', 'xx')).toBe(1);
    expect(skin.object.get('Skin', 'tx')).toBe(BONE_RIG.root[0]);
  });

  it('un Tendon por hueso, tras los nodos, que apunta al hueso y lleva su matriz de mundo del bind', () => {
    const { at } = decode(boneRigExample());
    const [skin] = at('Skin');
    const tendons = at('Tendon');
    const bones = [at('RootBone')[0], ...at('Bone')];
    expect(tendons).toHaveLength(3);
    tendons.forEach(({ index, object }, i) => {
      expect(object.get('Component', 'parentId')).toBe(skin.index);
      expect(object.get('Tendon', 'boneId')).toBe(bones[i].index);
      expect(object.get('Tendon', 'xx')).toBe(1);
      expect(object.get('Tendon', 'tx')).toBe(BONE_RIG.root[0] + i * BONE_RIG.length);
      expect(object.get('Tendon', 'ty')).toBe(BONE_RIG.root[1]);
      expect(index).toBeGreaterThan(bones[i].index);
    });
  });

  it('los vértices rectos llevan Weight y los cúbicos CubicWeight con los mismos pesos para el vértice y sus dos puntos de control', () => {
    const document = boneRigExample();
    const shape = document.artboards[0].children[0] as ShapeNode;
    const { at, objects } = decode(document);
    const straight = at('StraightVertex');
    const cubic = at('CubicDetachedVertex');
    expect(cubic).toHaveLength(5);
    expect(straight).toHaveLength(9);
    expect(at('Weight')).toHaveLength(9);
    expect(at('CubicWeight')).toHaveLength(5);
    const vertexOrder = [...at('StraightVertex'), ...at('CubicDetachedVertex')].sort((a, b) => a.index - b.index);
    vertexOrder.forEach(({ index, object }, i) => {
      const packed = packWeights(shape.skin!.weights[0][i]);
      const weightType = object.get('Vertex', 'x') !== undefined && at('CubicDetachedVertex').some((c) => c.index === index) ? 'CubicWeight' : 'Weight';
      const weight = at(weightType).find(({ object: w }) => w.get('Component', 'parentId') === index)!;
      expect(weight.object.get('Weight', 'values')).toBe(packed.values);
      expect(weight.object.get('Weight', 'indices')).toBe(packed.indices);
      if (weightType === 'CubicWeight') {
        expect(weight.object.get('CubicWeight', 'inValues')).toBe(packed.values);
        expect(weight.object.get('CubicWeight', 'outIndices')).toBe(packed.indices);
      }
    });
    expect(objects.some((o) => o.type === 'Weight')).toBe(true);
  });

  it('el reparto 30/70 se escribe en bytes que suman 255 y los índices empiezan en 1', () => {
    const { values, indices } = packWeights([{ tendon: 0, weight: 0.3 }, { tendon: 1, weight: 0.7 }]);
    expect(values & 0xff).toBe(77);
    expect((values >>> 8) & 0xff).toBe(178);
    expect(indices).toBe(1 | (2 << 8));
  });

  it('una forma sin Bind no lleva Skin, y una forma ya enlazada tampoco tiene avisos', () => {
    const document = boneRigExample();
    const warnings = exportRiv(document).warnings;
    expect(warnings).toEqual([]);
    const plain = createDocument();
    plain.artboards[0] = createArtboard('A');
    plain.artboards[0].children.push(createShape({ kind: 'path', paths: [{ vertices: [[0, 0], [10, 0]], inTangents: [[0, 0], [0, 0]], outTangents: [[0, 0], [0, 0]], closed: false }] }));
    const { at } = decode(plain);
    expect(at('Skin')).toHaveLength(0);
  });
});

describe('Lottie con huesos', () => {
  it('avisa de los trazados enlazados (se exportan sin deformar) y de la longitud animada', () => {
    const document = boneRigExample();
    const artboard = document.artboards[0];
    const warnings = exportWarnings(artboard.animations[0], artboard);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toContain('Cinta');
    expect(warnings[0]).toContain('sin deformar');
    expect(warnings[1]).toContain('Hueso 2');
    expect(warnings[1]).toContain('Longitud animada');
  });
});
