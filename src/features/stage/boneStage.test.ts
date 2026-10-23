import { describe, expect, it } from 'vitest';
import { createArtboard, createBone, createGroup } from '../../model/factory';
import type { Artboard, BoneNode } from '../../model/types';
import { boneOutlinePoints, bones, boneTip, hitBone, hitBoneTip } from './boneStage';

/** Cadena de 2 huesos de 100 px hacia la derecha desde (100, 100), y la segunda girada 90 grados. */
function rig(): { artboard: Artboard; a: BoneNode; b: BoneNode } {
  const artboard = createArtboard('A', 400, 300);
  const a = createBone(100, { x: 100, y: 100 });
  const b = createBone(100, { x: 100, rotation: 90 });
  a.children.push(b);
  artboard.children.push(a);
  return { artboard, a, b };
}

describe('bones (lista para pintar y elegir)', () => {
  it('da cada hueso con su matriz de mundo y su longitud, de la raíz a las hojas', () => {
    const { artboard, a, b } = rig();
    const list = bones(artboard);
    expect(list.map((bone) => bone.id)).toEqual([a.id, b.id]);
    expect(list[1].world[4]).toBeCloseTo(200, 6);
    expect(list[1].world[5]).toBeCloseTo(100, 6);
    expect(list[1].length).toBe(100);
  });

  it('los huesos ocultos o colgados de un grupo oculto no se pintan ni se eligen', () => {
    const { artboard, b } = rig();
    b.visible = false;
    expect(bones(artboard)).toHaveLength(1);
    const hidden = createGroup([createBone(30, { x: 5, y: 5 })], {}, 'oculto');
    hidden.visible = false;
    artboard.children.push(hidden);
    expect(bones(artboard)).toHaveLength(1);
  });

  it('los bloqueados se pintan pero no se eligen', () => {
    const { artboard, a } = rig();
    a.locked = true;
    expect(bones(artboard).every((bone) => bone.locked)).toBe(true);
    expect(hitBone(artboard, [150, 100], 1)).toBeNull();
  });
});

describe('boneTip y boneOutlinePoints', () => {
  it('la punta es el origen más la longitud sobre el eje X del hueso', () => {
    const { artboard, a, b } = rig();
    const [first, second] = bones(artboard);
    expect(boneTip(first)).toEqual([200, 100]);
    const tip = boneTip(second);
    expect(tip[0]).toBeCloseTo(200, 6);
    expect(tip[1]).toBeCloseTo(200, 6);
    expect(a.id).not.toBe(b.id);
  });

  it('el contorno empieza en el origen y acaba en la punta', () => {
    const { artboard } = rig();
    const points = boneOutlinePoints(bones(artboard)[0]);
    expect(points[0]).toEqual([100, 100]);
    expect(points[2]).toEqual([200, 100]);
    expect(points).toHaveLength(4);
  });
});

describe('hitBone', () => {
  it('elige el hueso bajo el punto, con un margen de unos píxeles de pantalla', () => {
    const { artboard, a, b } = rig();
    expect(hitBone(artboard, [140, 100], 1)).toBe(a.id);
    expect(hitBone(artboard, [200, 160], 1)).toBe(b.id);
    expect(hitBone(artboard, [140, 106], 1)).toBe(a.id); // a 6 px del eje, dentro del rombo y su margen
    expect(hitBone(artboard, [140, 160], 1)).toBeNull();
  });

  it('el margen es el mismo en pantalla a cualquier zoom', () => {
    const { artboard } = rig();
    // A 4x, 6 px de pantalla son 1,5 px de artboard: fuera del rombo (que mide ~14 px de ancho) y de su margen.
    expect(hitBone(artboard, [150, 100 + 20], 4)).toBeNull();
    expect(hitBone(artboard, [150, 100 + 5], 4)).not.toBeNull();
  });

  it('en la junta gana el hueso más cercano', () => {
    const { artboard, a, b } = rig();
    expect(hitBone(artboard, [196, 100], 1)).toBe(a.id);
    expect(hitBone(artboard, [200, 104], 1)).toBe(b.id);
  });
});

describe('hitBoneTip', () => {
  it('encuentra el hueso cuya punta está a pocos píxeles de pantalla del punto', () => {
    const { artboard, b } = rig();
    expect(hitBoneTip(artboard, [201, 201], 1)).toBe(b.id);
    expect(hitBoneTip(artboard, [260, 200], 1)).toBeNull();
    expect(hitBoneTip(artboard, [201, 215], 4)).toBeNull();
  });
});
