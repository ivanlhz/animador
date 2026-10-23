// Imágenes en el Lottie: capas ty 2 con el bitmap embebido, y su transformación contra lottie-web.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { resolveArtboard } from '../engine/evaluate';
import { makeTestPng } from '../importers/testing/pngFixture';
import { createAnimation, createArtboard, createGroup, createImage, createShape } from '../model/factory';
import type { Animation, Artboard, ImageAsset, ImageNode, Keyframe, KeyframeValue } from '../model/types';
import { locateNode } from '../model/tree';
import { worldMatrixOf } from '../render/scene';
import { bytesToBase64 } from '../text/fonts';
import { exportLottie, exportWarnings } from './lottie';
import { compareFrames } from './lottieComparison';
import type { LottieImageAsset, LottieImageLayer, LottieShapeLayer } from './lottieTypes';
import { probeLottie, type LottieProbe } from './testing/lottieWebHarness';

const bytes = makeTestPng(48, 40);
const asset: ImageAsset = { id: 'img_cuerpo', name: 'cuerpo.png', format: 'png', width: 48, height: 40, data: bytesToBase64(bytes.slice().buffer) };

let counter = 0;
const key = (frame: number, value: KeyframeValue, interpolation: Keyframe['interpolation'] = { type: 'linear' }): Keyframe => ({ id: `k${counter++}`, frame, value, interpolation });

function image(name: string, transform: Partial<ImageNode['transform']> = {}): ImageNode {
  return createImage(asset, { x: 100, y: 80, ...transform }, name);
}

const layers = (artboard: Artboard, animation: Animation | null = null) => exportLottie(artboard, animation, { images: [asset], includeBackground: false }).layers;

beforeAll(() => {
  // jsdom no decodifica imágenes y lottie-web espera su evento load antes de pintar: se da por cargada al asignar el src.
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true,
    get() {
      return this.getAttribute('src') ?? '';
    },
    set(value: string) {
      this.setAttribute('src', value);
      queueMicrotask(() => this.dispatchEvent(new Event('load')));
    },
  });
});

let probe: LottieProbe | null = null;
afterEach(() => {
  probe?.destroy();
  probe = null;
});

describe('exportLottie: imágenes', () => {
  it('una imagen es una capa ty 2 que apunta a un asset con el PNG tal cual en un data URI', () => {
    const artboard = createArtboard('A', 300, 200);
    artboard.children.push(image('Cuerpo'));
    const json = exportLottie(artboard, null, { images: [asset] });
    const layer = json.layers[0] as LottieImageLayer;
    expect(layer).toMatchObject({ ty: 2, nm: 'Cuerpo', refId: asset.id, ip: 0, op: json.op });
    expect(json.assets).toEqual([{ id: asset.id, nm: 'cuerpo.png', w: 48, h: 40, u: '', p: `data:image/png;base64,${asset.data}`, e: 1 }]);
    expect((json.assets[0] as LottieImageAsset).p.split(',')[1]).toBe(bytesToBase64(bytes.slice().buffer));
    // Transformación de la capa: posición, ancla (el origen en el bitmap), escala, giro y opacidad.
    expect(layer.ks).toMatchObject({ p: { a: 0, k: [100, 80] }, a: { a: 0, k: [24, 20] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } });
    expect(json.layers[json.layers.length - 1].nm).toBe('Background');
  });

  it('la misma imagen dos veces lleva un solo asset', () => {
    const artboard = createArtboard('A', 300, 200);
    artboard.children.push(image('Ojo izquierdo'), image('Ojo derecho', { x: 160 }));
    const json = exportLottie(artboard, null, { images: [asset] });
    expect(json.assets).toHaveLength(1);
    expect(json.layers.filter((l) => l.ty === 2).map((l) => (l as LottieImageLayer).refId)).toEqual([asset.id, asset.id]);
  });

  it('respeta el orden de pintado entre formas e imágenes: lo de encima va primero', () => {
    const artboard = createArtboard('A', 300, 200);
    const below = createShape({ kind: 'rectangle', width: 20, height: 20, cornerRadius: 0 });
    below.name = 'debajo';
    const above = createShape({ kind: 'ellipse', width: 20, height: 20 });
    above.name = 'encima';
    artboard.children.push(below, image('medio'), above);
    const result = layers(artboard);
    expect(result.map((layer) => layer.ty)).toEqual([4, 2, 4]);
    expect(result.map((layer) => layer.ind)).toEqual([1, 2, 3]);
    const names = (layer: unknown) => ((layer as LottieShapeLayer).shapes as { nm: string }[]).map((s) => s.nm);
    expect(names(result[0])).toEqual(['encima']);
    expect(names(result[2])).toEqual(['debajo']);
  });

  it('sin imágenes la salida es la de siempre: una capa de formas y los assets vacíos', () => {
    const artboard = createArtboard('A', 300, 200);
    artboard.children.push(createShape({ kind: 'rectangle', width: 20, height: 20, cornerRadius: 0 }));
    const json = exportLottie(artboard, null);
    expect(json.assets).toEqual([]);
    expect(json.layers.map((l) => [l.ty, l.ind])).toEqual([[4, 1], [4, 2]]);
  });

  it('una imagen oculta no se exporta; sin su asset tampoco', () => {
    const artboard = createArtboard('A', 300, 200);
    const hidden = image('oculta');
    hidden.visible = false;
    artboard.children.push(hidden, image('sin asset'));
    expect(exportLottie(artboard, null, { images: [asset] }).layers.filter((l) => l.ty === 2)).toHaveLength(1);
    expect(exportLottie(artboard, null).layers.filter((l) => l.ty === 2)).toHaveLength(0);
  });

  it('posición, escala, giro y opacidad animados van como keys de la capa', () => {
    const artboard = createArtboard('A', 300, 200);
    const node = image('Cuerpo');
    artboard.children.push(node);
    const animation = createAnimation('Mover', { fps: 30, durationFrames: 30, loop: 'oneShot' });
    animation.tracks.push(
      { nodeId: node.id, property: 'x', keyframes: [key(0, 50), key(30, 250)] },
      { nodeId: node.id, property: 'scaleX', keyframes: [key(0, 1), key(30, 2)] },
      { nodeId: node.id, property: 'scaleY', keyframes: [key(0, 1), key(30, 2)] },
      { nodeId: node.id, property: 'rotation', keyframes: [key(0, 0), key(30, 90)] },
      { nodeId: node.id, property: 'opacity', keyframes: [key(0, 1), key(30, 0.25)] },
    );
    const layer = layers(artboard, animation)[0] as LottieImageLayer;
    expect(layer.ks.p).toMatchObject({ a: 1 });
    expect(layer.ks.s).toMatchObject({ a: 1 });
    expect(layer.ks.r).toMatchObject({ a: 1 });
    expect(layer.ks.o).toMatchObject({ a: 1 });
  });
});

/** Fotogramas de muestra, sin el último (lottie-web no pinta op). */
const frames = (animation: Animation) => [0, 0.5, 7, 15.25, 22, animation.durationFrames - 0.5];

async function expectMatchesEngine(artboard: Artboard, animation: Animation, node: ImageNode): Promise<void> {
  probe = await probeLottie(exportLottie(artboard, animation, { images: [asset], includeBackground: false }));
  for (const frame of frames(animation)) {
    probe.goTo(frame);
    const resolved = resolveArtboard(artboard, animation, frame);
    const expected = worldMatrixOf(resolved, node.id)!;
    probe.matrixOf(node.id).forEach((value, i) => expect(Math.abs(value - expected[i]), `frame ${frame} componente ${i}: lottie ${value} motor ${expected[i]}`).toBeLessThan(i >= 4 ? 0.05 : 0.002));
    const location = locateNode(resolved, node.id)!;
    const opacity = [...location.ancestors, location.node].reduce((o, n) => o * n.transform.opacity, 1);
    expect(probe.opacityOf(node.id)).toBeCloseTo(opacity, 2);
  }
}

describe('Lottie de imágenes contra lottie-web', () => {
  it('transformación y opacidad de una imagen animada con curvas, giro y escala', async () => {
    const artboard = createArtboard('A', 300, 200);
    const node = image('Cuerpo', { rotation: 10 });
    artboard.children.push(node);
    const animation = createAnimation('Mover', { fps: 30, durationFrames: 30, loop: 'oneShot' });
    animation.tracks.push(
      { nodeId: node.id, property: 'x', keyframes: [key(0, 50, { type: 'cubic', x1: 0.42, y1: 0, x2: 0.58, y2: 1 }), key(30, 250)] },
      { nodeId: node.id, property: 'y', keyframes: [key(0, 80), key(30, 120)] },
      { nodeId: node.id, property: 'scaleX', keyframes: [key(0, 1), key(30, 2)] },
      { nodeId: node.id, property: 'scaleY', keyframes: [key(0, 1), key(30, 0.5)] },
      { nodeId: node.id, property: 'rotation', keyframes: [key(0, 10), key(30, 100)] },
      { nodeId: node.id, property: 'opacity', keyframes: [key(0, 1), key(30, 0.25)] },
    );
    await expectMatchesEngine(artboard, animation, node);
  });

  it('x e y con keys distintas (que Lottie no puede emparejar) se hornean fotograma a fotograma y siguen coincidiendo', async () => {
    const artboard = createArtboard('A', 300, 200);
    const node = image('Cuerpo');
    artboard.children.push(node);
    const animation = createAnimation('Mover', { fps: 30, durationFrames: 30, loop: 'oneShot' });
    animation.tracks.push(
      { nodeId: node.id, property: 'x', keyframes: [key(0, 50), key(30, 250)] },
      { nodeId: node.id, property: 'y', keyframes: [key(0, 80), key(10, 40), key(30, 120)] },
    );
    await expectMatchesEngine(artboard, animation, node);
  });

  it('una imagen dentro de un grupo animado lleva la transformación de mundo (giro continuo, sin saltos de 180°)', async () => {
    const artboard = createArtboard('A', 300, 200);
    const node = image('Mano', { x: 40, y: 0 });
    const group = createGroup([node], { x: 150, y: 100 });
    artboard.children.push(group);
    const animation = createAnimation('Girar', { fps: 30, durationFrames: 30, loop: 'loop' });
    animation.tracks.push(
      { nodeId: group.id, property: 'rotation', keyframes: [key(0, 0), key(30, 340)] },
      { nodeId: group.id, property: 'opacity', keyframes: [key(0, 1), key(30, 0.5)] },
      { nodeId: node.id, property: 'scaleX', keyframes: [key(0, 1), key(30, 1.5)] },
    );
    await expectMatchesEngine(artboard, animation, node);
    const rotations = ((exportLottie(artboard, animation, { images: [asset] }).layers[0] as LottieImageLayer).ks.r as { k: { s: number[] }[] }).k.map((k) => k.s[0]);
    expect(Math.max(...rotations.slice(1).map((r, i) => Math.abs(r - rotations[i])))).toBeLessThan(20);
  });

  it('un grupo con formas e imagen mezcladas conserva el orden y la transformación del grupo en cada tramo de formas', async () => {
    const artboard = createArtboard('A', 300, 200);
    const base = createShape({ kind: 'rectangle', width: 30, height: 30, cornerRadius: 0 }, { x: 0, y: 0 });
    const node = image('Medio', { x: 20, y: 0 });
    const top = createShape({ kind: 'ellipse', width: 30, height: 30 }, { x: 40, y: 0 });
    const group = createGroup([base, node, top], { x: 120, y: 100 });
    artboard.children.push(group);
    const animation = createAnimation('Mover', { fps: 30, durationFrames: 30, loop: 'loop' });
    animation.tracks.push({ nodeId: group.id, property: 'x', keyframes: [key(0, 120), key(30, 200)] });
    const result = layers(artboard, animation);
    expect(result.map((layer) => layer.ty)).toEqual([4, 2, 4]);
    probe = await probeLottie(exportLottie(artboard, animation, { images: [asset], includeBackground: false }));
    probe.goTo(15);
    expect(probe.matrixOf(group.id)[4]).toBeCloseTo(160, 1);
    const rows = compareFrames(probe, artboard, animation, [0, 10, 20]);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.ok), JSON.stringify(rows.filter((r) => !r.ok))).toBe(true);
  });

  it('el <image> del SVG de lottie-web lleva el data URI del PNG', async () => {
    const artboard = createArtboard('A', 300, 200);
    artboard.children.push(image('Cuerpo'));
    probe = await probeLottie(exportLottie(artboard, null, { images: [asset], includeBackground: false }));
    const href = document.querySelector('image')?.getAttribute('href') ?? document.querySelector('image')?.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
    expect(href).toBe(`data:image/png;base64,${asset.data}`);
  });
});

describe('avisos de Lottie con imágenes', () => {
  it('avisa de una imagen en un grupo con escala no uniforme y giro, donde la matriz se inclina', () => {
    const artboard = createArtboard('A', 300, 200);
    const node = image('Mano');
    node.transform.rotation = 30;
    const group = createGroup([node], { x: 100, y: 100, scaleX: 2, scaleY: 1 });
    artboard.children.push(group);
    expect(exportWarnings(null, artboard).join(' ')).toContain('Mano');
    group.transform.scaleY = 2;
    expect(exportWarnings(null, artboard)).toEqual([]);
  });
});
