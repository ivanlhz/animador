// Recortes (F79) en la lista de dibujo: qué regiones lleva cada elemento y dónde deja ver.
import { describe, expect, it } from 'vitest';
import { resolveArtboard } from '../engine/evaluate';
import { pointInClips } from '../geometry/hitTest';
import { createAnimation, createArtboard, createGroup, createShape, createText } from '../model/factory';
import { upsertKeyframe } from '../model/keyframes';
import type { Artboard, Clip, ShapeNode } from '../model/types';
import { INVERT_HALF_SIZE } from './clipping';
import { buildRenderList, clipSourcePaths } from './scene';

import { fillOf, setTrim } from '../model/testing/paintsTestkit';
const rect = (name: string, x: number, y: number, w = 100, h = 100) => createShape({ kind: 'rectangle', width: w, height: h, cornerRadius: 0 }, { x: x + w / 2, y: y + h / 2 }, name);
const clipOf = (source: ShapeNode, patch: Partial<Clip> = {}): Clip => ({ id: `c-${source.id}`, sourceId: source.id, invert: false, ...patch });

function bounds(paths: { vertices: [number, number][] }[]) {
  const points = paths.flatMap((p) => p.vertices);
  return { minX: Math.min(...points.map((p) => p[0])), maxX: Math.max(...points.map((p) => p[0])), minY: Math.min(...points.map((p) => p[1])), maxY: Math.max(...points.map((p) => p[1])) };
}

function scene(): { artboard: Artboard; clipped: ShapeNode; source: ShapeNode } {
  const artboard = createArtboard('A', 400, 400);
  const clipped = rect('Recortada', 0, 0, 400, 400);
  const source = rect('Fuente', 100, 100, 100, 100);
  clipped.clips = [clipOf(source)];
  artboard.children.push(clipped, source);
  return { artboard, clipped, source };
}

describe('lista de dibujo con recortes', () => {
  it('el elemento recortado lleva el trazado de la fuente en coordenadas de artboard; la fuente, ninguno', () => {
    const { artboard, source } = scene();
    const [clipped, sourceItem] = buildRenderList(artboard);
    expect(clipped.clips).toHaveLength(1);
    expect(bounds(clipped.clips[0].paths)).toMatchObject({ minX: 100, maxX: 200, minY: 100, maxY: 200 });
    expect(clipped.clips[0].invert).toBe(false);
    expect(sourceItem.clips).toEqual([]);
    expect(clipSourcePaths(artboard, source.id)).not.toBeNull();
  });

  it('una fuente oculta sigue recortando', () => {
    const { artboard, source } = scene();
    source.visible = false;
    const items = buildRenderList(artboard);
    expect(items).toHaveLength(1);
    expect(items[0].clips).toHaveLength(1);
  });

  it('un grupo recortado pasa sus recortes a todos los hijos, y se suman a los de cada hijo', () => {
    const artboard = createArtboard('A', 400, 400);
    const a = rect('A', 0, 0);
    const b = rect('B', 50, 50);
    const first = rect('Primera', 10, 10, 200, 200);
    const second = rect('Segunda', 60, 60, 200, 200);
    b.clips = [clipOf(second)];
    const group = createGroup([a, b]);
    group.clips = [clipOf(first)];
    artboard.children.push(group, first, second);
    const items = buildRenderList(artboard);
    expect(items[0].clips).toHaveLength(1);
    expect(items[1].clips).toHaveLength(2);
    expect(items[2].clips).toEqual([]);
  });

  it('la fuente usa su matriz de mundo, con la de sus padres', () => {
    const artboard = createArtboard('A', 400, 400);
    const clipped = rect('Recortada', 0, 0, 400, 400);
    const source = rect('Fuente', 10, 10, 20, 20);
    const holder = createGroup([source], { x: 100, y: 200, scaleX: 2, scaleY: 2 });
    clipped.clips = [clipOf(source)];
    artboard.children.push(clipped, holder);
    expect(bounds(buildRenderList(artboard)[0].clips[0].paths)).toMatchObject({ minX: 120, maxX: 160, minY: 220, maxY: 260 });
  });

  it('en una pose animada la región sigue a la fuente', () => {
    const { artboard, source } = scene();
    const animation = createAnimation('Mover', { durationFrames: 60 });
    upsertKeyframe(animation, source.id, 'x', { id: 'k0', frame: 0, value: 100, interpolation: { type: 'linear' } });
    upsertKeyframe(animation, source.id, 'x', { id: 'k1', frame: 60, value: 300, interpolation: { type: 'linear' } });
    artboard.animations.push(animation);
    const pose = resolveArtboard(artboard, animation, 30);
    expect(bounds(buildRenderList(pose)[0].clips[0].paths).minX).toBeCloseTo(150, 9);
    expect(bounds(buildRenderList(artboard)[0].clips[0].paths).minX).toBeCloseTo(100, 9);
  });

  it('un recorte apagado, sin fuente o con fuente que ya no es una forma no recorta', () => {
    const { artboard, clipped, source } = scene();
    clipped.clips = [clipOf(source, { enabled: false }), { id: 'x', sourceId: null, invert: false }, { id: 'y', sourceId: 'no-existe', invert: false }];
    expect(buildRenderList(artboard)[0].clips).toEqual([]);
    const text = createText('Hola');
    artboard.children.push(text);
    clipped.clips = [{ id: 'z', sourceId: text.id, invert: false }];
    expect(buildRenderList(artboard)[0].clips).toEqual([]);
  });

  it('el Trim Path del Fill de la forma que recorta cuenta, también con el Fill apagado (medido en el runtime 2.45.0)', () => {
    const { artboard, source } = scene();
    const inside = (artboardToTest: Artboard) => pointInClips(buildRenderList(artboardToTest)[0].clips, [120, 120]);
    expect(inside(artboard)).toBe(true);
    setTrim(source, { start: 0, end: 0.5, offset: 0, mode: 'synced' });
    // Media vuelta del rectángulo (arriba y derecha, desde la esquina superior izquierda) cerrada por la diagonal: el rincón de abajo a la izquierda queda fuera.
    expect(pointInClips(buildRenderList(structuredClone(artboard))[0].clips, [120, 180])).toBe(false);
    expect(pointInClips(buildRenderList(structuredClone(artboard))[0].clips, [180, 120])).toBe(true);
    fillOf(source).enabled = false;
    expect(pointInClips(buildRenderList(structuredClone(artboard))[0].clips, [120, 180])).toBe(false);
    expect(pointInClips(buildRenderList(structuredClone(artboard))[0].clips, [180, 120])).toBe(true);
  });

  it('el trazado de una fuente girada es el girado', () => {
    const { artboard, source } = scene();
    source.transform.rotation = 45;
    const paths = clipSourcePaths(artboard, source.id)!;
    const b = bounds(paths);
    expect(b.maxX - b.minX).toBeCloseTo(100 * Math.SQRT2, 6);
  });
});

describe('dónde deja ver un recorte', () => {
  it('dentro de la forma, sí; fuera, no', () => {
    const { artboard } = scene();
    const { clips } = buildRenderList(artboard)[0];
    expect(pointInClips(clips, [150, 150])).toBe(true);
    expect(pointInClips(clips, [250, 150])).toBe(false);
  });

  it('invertido es al revés', () => {
    const { artboard, clipped } = scene();
    clipped.clips![0].invert = true;
    const { clips } = buildRenderList(artboard)[0];
    expect(pointInClips(clips, [150, 150])).toBe(false);
    expect(pointInClips(clips, [250, 150])).toBe(true);
    expect(INVERT_HALF_SIZE).toBeGreaterThan(10000);
  });

  it('varios recortes se intersecan', () => {
    const { artboard, clipped } = scene();
    const other = rect('Otra', 150, 150, 100, 100);
    artboard.children.push(other);
    clipped.clips!.push(clipOf(other));
    const { clips } = buildRenderList(artboard)[0];
    expect(pointInClips(clips, [175, 175])).toBe(true);
    expect(pointInClips(clips, [125, 125])).toBe(false);
    expect(pointInClips(clips, [225, 225])).toBe(false);
  });
});
