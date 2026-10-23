// Recortes (F79) en el Lottie: track mattes. Los píxeles contra lottie-web se miden en check:clip.
import { describe, expect, it } from 'vitest';
import { createAnimation, createArtboard, createGroup, createImage, createShape } from '../model/factory';
import { upsertKeyframe } from '../model/keyframes';
import { addEffect, createFillPaint, createTrimEffect } from '../model/paints';
import type { Artboard, Clip, ImageAsset, ShapeNode } from '../model/types';
import { boneRigExample, BONE_RIG } from '../examples/boneRigExample';
import { makeTestPng } from '../importers/testing/pngFixture';
import { bytesToBase64 } from '../text/fonts';
import { exportLottie, exportWarnings } from './lottie';
import type { LottieImageAsset, LottieLayer, LottiePrecompAsset, LottieShapeLayer } from './lottieTypes';

const rect = (name: string, x = 100, y = 100) => createShape({ kind: 'rectangle', width: 120, height: 80, cornerRadius: 0 }, { x, y }, name);
const circle = (name: string) => createShape({ kind: 'ellipse', width: 60, height: 60 }, { x: 100, y: 100 }, name);
const clip = (source: ShapeNode, patch: Partial<Clip> = {}): Clip => ({ id: `c-${source.name}${patch.invert ? '-i' : ''}`, sourceId: source.id, invert: false, ...patch });

function board(): Artboard {
  return createArtboard('A', 200, 200);
}

describe('Lottie con recortes', () => {
  it('una forma recortada va en una capa con tt = 1 y justo encima su matte (td = 1) con la forma que recorta', () => {
    const artboard = board();
    const slab = rect('Losa');
    const hole = circle('Disco');
    slab.clips = [clip(hole)];
    artboard.children.push(slab, hole);
    const { layers } = exportLottie(artboard, null, { includeBackground: false });
    // De arriba abajo: la capa con la forma Disco (que se pinta), el matte y la losa recortada.
    expect(layers.map((l) => l.nm)).toEqual(['A', 'Disco (recorte)', 'A 3']);
    const matteIndex = layers.findIndex((l) => 'td' in l && l.td === 1);
    expect(matteIndex).toBeGreaterThanOrEqual(0);
    expect((layers[matteIndex + 1] as LottieShapeLayer).tt).toBe(1);
    const matte = layers[matteIndex] as LottieShapeLayer;
    expect(JSON.stringify(matte.shapes)).toContain('"ty":"el"');
    expect(JSON.stringify(matte.shapes)).toContain('"ty":"fl"');
  });

  it('el matte no se pinta aunque la forma esté oculta, y la forma sigue su propia animación', () => {
    const artboard = board();
    const slab = rect('Losa');
    const hole = circle('Disco');
    hole.visible = false;
    slab.clips = [clip(hole)];
    artboard.children.push(slab, hole);
    const animation = createAnimation('Mover', { durationFrames: 30 });
    upsertKeyframe(animation, hole.id, 'x', { id: 'a', frame: 0, value: 40, interpolation: { type: 'linear' } });
    upsertKeyframe(animation, hole.id, 'x', { id: 'b', frame: 30, value: 160, interpolation: { type: 'linear' } });
    const { layers } = exportLottie(artboard, animation, { includeBackground: false });
    const matte = layers.find((l) => 'td' in l && l.td === 1) as LottieShapeLayer;
    expect(matte).toBeDefined();
    // El matte lleva las keys de x (p animado) en el grupo de la forma.
    expect(JSON.stringify(matte.shapes)).toContain('"a":1');
    // La forma oculta no genera capa propia: solo el matte y la losa.
    expect(layers.filter((l) => l.ty === 4)).toHaveLength(2);
  });

  it('la opacidad de la forma o de su grupo no resta recorte: el matte va a opacidad 100', () => {
    const artboard = board();
    const slab = rect('Losa');
    const hole = circle('Disco');
    hole.transform.opacity = 0.2;
    const holder = createGroup([hole], {}, 'Soporte');
    holder.transform.opacity = 0.3;
    slab.clips = [clip(hole)];
    artboard.children.push(slab, holder);
    const matte = exportLottie(artboard, null, { includeBackground: false }).layers.find((l) => 'td' in l && l.td === 1) as LottieShapeLayer;
    const opacities = [...JSON.stringify(matte.shapes).matchAll(/"o":\{"a":0,"k":(\d+)\}/g)].map((m) => Number(m[1]));
    expect(opacities.length).toBeGreaterThan(0);
    expect(new Set(opacities)).toEqual(new Set([100]));
  });

  it('Invert es un matte alfa invertido (tt = 2)', () => {
    const artboard = board();
    const slab = rect('Losa');
    const hole = circle('Disco');
    slab.clips = [clip(hole, { invert: true })];
    artboard.children.push(slab, hole);
    const { layers } = exportLottie(artboard, null, { includeBackground: false });
    const index = layers.findIndex((l) => 'td' in l && l.td === 1);
    expect((layers[index + 1] as LottieShapeLayer).tt).toBe(2);
  });

  it('varios recortes se intersecan: el conjunto ya recortado pasa a una composición que recibe el segundo matte', () => {
    const artboard = board();
    const slab = rect('Losa');
    const a = circle('A');
    const b = rect('B', 120, 100);
    slab.clips = [clip(a), clip(b)];
    artboard.children.push(slab, a, b);
    const json = exportLottie(artboard, null, { includeBackground: false });
    const precomps = json.assets.filter((asset): asset is LottiePrecompAsset => 'layers' in asset);
    expect(precomps).toHaveLength(1);
    const inner = precomps[0].layers as LottieShapeLayer[];
    expect(inner.map((l) => [l.td, l.tt])).toEqual([[1, undefined], [undefined, 1]]);
    const outer = json.layers as LottieLayer[];
    const matteIndex = outer.findIndex((l) => 'td' in l && l.td === 1);
    expect(outer[matteIndex + 1]).toMatchObject({ ty: 0, refId: precomps[0].id, tt: 1 });
  });

  it('un grupo recortado se exporta como una capa con todos sus hijos, y los ancestros se repiten alrededor', () => {
    const artboard = board();
    const a = rect('A');
    const b = rect('B', 130, 130);
    const inner = createGroup([a, b], { x: 10, y: 20 }, 'Interior');
    const outer = createGroup([inner], { x: 5, y: 5 }, 'Exterior');
    const hole = circle('Disco');
    inner.clips = [clip(hole)];
    artboard.children.push(outer, hole);
    const { layers } = exportLottie(artboard, null, { includeBackground: false });
    const matteIndex = layers.findIndex((l) => 'td' in l && l.td === 1);
    const clipped = layers[matteIndex + 1] as LottieShapeLayer;
    expect(clipped.tt).toBe(1);
    // La capa recortada empieza por el grupo Exterior (sus transformaciones) y dentro lleva Interior con sus dos formas.
    const text = JSON.stringify(clipped.shapes);
    expect(text).toContain('Interior');
    expect(text).toContain('"nm":"A"');
    expect(text).toContain('"nm":"B"');
  });

  it('una imagen recortada recibe el matte en su capa', () => {
    const artboard = board();
    const asset: ImageAsset = { id: 'img', name: 'a.png', format: 'png', width: 20, height: 20, data: bytesToBase64(makeTestPng(20, 20).slice().buffer) };
    const image = createImage(asset, { x: 50, y: 50 });
    const hole = circle('Disco');
    image.clips = [clip(hole)];
    artboard.children.push(image, hole);
    const json = exportLottie(artboard, null, { includeBackground: false, images: [asset] });
    const index = json.layers.findIndex((l) => 'td' in l && l.td === 1);
    expect(json.layers[index + 1]).toMatchObject({ ty: 2, tt: 1 });
    expect(json.assets.filter((a) => 'p' in a).map((a) => (a as LottieImageAsset).id)).toEqual(['img']);
  });

  it('un recorte apagado, sin forma o con texto como forma no genera mattes', () => {
    const artboard = board();
    const slab = rect('Losa');
    const hole = circle('Disco');
    slab.clips = [clip(hole, { enabled: false }), { id: 'x', sourceId: null, invert: false }];
    artboard.children.push(slab, hole);
    const { layers } = exportLottie(artboard, null, { includeBackground: false });
    expect(layers.some((l) => 'td' in l && l.td === 1)).toBe(false);
  });

  it('un documento sin recortes no cambia: una capa de formas con el nombre del artboard', () => {
    const artboard = board();
    artboard.children.push(rect('Losa'));
    const json = exportLottie(artboard, null, { includeBackground: false });
    expect(json.layers).toHaveLength(1);
    expect(json.layers[0].nm).toBe('A');
    expect(json.assets).toEqual([]);
  });
});

describe('avisos de recortes en Lottie', () => {
  it('una forma enlazada a huesos recorta sin deformar y se avisa', () => {
    const document = boneRigExample();
    const artboard = document.artboards[0];
    const ribbon = artboard.children.find((n) => n.name === BONE_RIG.shape)!;
    const slab = rect('Mancha');
    slab.clips = [clip(ribbon as ShapeNode)];
    artboard.children.push(slab);
    const warnings = exportWarnings(artboard.animations[0], artboard);
    expect(warnings.some((w) => w.includes('Recorte con una forma enlazada a huesos') && w.includes(BONE_RIG.shape))).toBe(true);
  });

  it('una fuente con varios Fill de Trim distinto avisa de que Lottie solo usa el del primero', () => {
    const artboard = board();
    const slab = rect('Losa');
    const hole = circle('Disco');
    hole.paints = [createFillPaint(), createFillPaint()];
    addEffect(hole.paints[0], createTrimEffect({ start: 0, end: 0.5 }));
    addEffect(hole.paints[1], createTrimEffect({ start: 0.5, end: 1 }));
    slab.clips = [clip(hole)];
    artboard.children.push(slab, hole);
    expect(exportWarnings(null, artboard).some((w) => w.includes('varios Fill de Trim distinto') && w.includes('Disco'))).toBe(true);
    hole.paints[1].effects = hole.paints[0].effects.map((effect) => ({ ...effect }));
    expect(exportWarnings(null, artboard).some((w) => w.includes('varios Fill'))).toBe(false);
  });

  it('sin recortes problemáticos no hay avisos de recorte', () => {
    const artboard = board();
    const slab = rect('Losa');
    const hole = circle('Disco');
    slab.clips = [clip(hole)];
    artboard.children.push(slab, hole);
    expect(exportWarnings(null, artboard).filter((w) => w.startsWith('Recorte'))).toEqual([]);
  });
});
