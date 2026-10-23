import { describe, expect, it } from 'vitest';
import { createAnimation, createArtboard, createShape } from '../model/factory';
import type { LottieShapeItem, LottieShapeLayer } from './lottieTypes';
import { exportLottie, exportWarnings } from './lottie';

import { fillOf, setTrim, strokeOf } from '../model/testing/paintsTestkit';
function items(json: ReturnType<typeof exportLottie>): LottieShapeItem[] {
  const flat: LottieShapeItem[] = [];
  const visit = (list: LottieShapeItem[]) => {
    for (const item of list) {
      flat.push(item);
      if (item.ty === 'gr') visit(item.it);
    }
  };
  visit((json.layers[0] as LottieShapeLayer).shapes);
  return flat;
}

describe('exportLottie: estructura', () => {
  it('exporta cabecera, duración y fps', () => {
    const artboard = createArtboard('Icono', 512, 512);
    const animation = createAnimation('Entrada', { fps: 30, durationFrames: 45, loop: 'oneShot' });
    const json = exportLottie(artboard, animation);
    // One-Shot: op exclusivo + 1 para que el último frame (45) se pinte.
    expect(json).toMatchObject({ fr: 30, ip: 0, op: 46, w: 512, h: 512, meta: { loop: 'oneShot' } });
    expect(exportLottie(artboard, { ...animation, loop: 'loop' }).op).toBe(45);
  });

  it('Playback Speed positivo multiplica fr', () => {
    const json = exportLottie(createArtboard(), createAnimation('a', { fps: 60, speed: 2 }));
    expect(json.fr).toBe(120);
  });

  it('Playback Speed negativo: fr con el valor absoluto, dirección en meta y aviso para el usuario', () => {
    const animation = createAnimation('a', { fps: 60, speed: -2 });
    const json = exportLottie(createArtboard(), animation);
    expect(json.fr).toBe(120);
    expect(json.meta.direction).toBe(-1);
    expect(exportWarnings(animation)).toHaveLength(1);
    expect(exportWarnings(animation)[0]).toContain('Lottie no guarda la dirección');
    expect(exportWarnings(createAnimation('b', { speed: 1.5 }))).toEqual([]);
  });

  it('cada primitiva usa su tipo de Lottie', () => {
    const artboard = createArtboard();
    artboard.children.push(
      createShape({ kind: 'rectangle', width: 10, height: 20, cornerRadius: 4 }),
      createShape({ kind: 'ellipse', width: 10, height: 10 }),
      createShape({ kind: 'polygon', points: 6, radius: 10 }),
      createShape({ kind: 'star', points: 5, outerRadius: 10, innerRadius: 4 }),
      createShape({ kind: 'path', paths: [{ vertices: [[0, 0], [10, 0]], inTangents: [[0, 0], [0, 0]], outTangents: [[0, 0], [0, 0]], closed: false }] }),
    );
    const types = items(exportLottie(artboard, null)).map((item) => item.ty);
    expect(types).toEqual(expect.arrayContaining(['el', 'sr', 'sh', 'fl', 'tr']));
    // El rectángulo va como trazado: el 'rc' de lottie-web empieza por otro vértice que Rectangle de Rive y Trim Path recortaría otra parte.
    expect(types).not.toContain('rc');
    const stars = items(exportLottie(artboard, null)).filter((item) => item.ty === 'sr') as { sy: number }[];
    expect(stars.map((s) => s.sy).sort()).toEqual([1, 2]);
  });

  it('degradados lineal y radial, stroke y trim path', () => {
    const artboard = createArtboard();
    const shape = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 });
    fillOf(shape).paint = { kind: 'linear', start: [-5, 0], end: [5, 0], stops: [{ offset: 0, color: [1, 0, 0, 1] }, { offset: 1, color: [0, 0, 1, 0.5] }] };
    Object.assign(strokeOf(shape), { enabled: true, width: 3, cap: 'butt', join: 'bevel', paint: { kind: 'radial', center: [0, 0], radius: 5, stops: [{ offset: 0, color: [1, 1, 1, 1] }, { offset: 1, color: [0, 0, 0, 1] }] } });
    setTrim(shape, { start: 0.1, end: 0.9, offset: 0.5, mode: 'sequential' });
    artboard.children.push(shape);
    const all = items(exportLottie(artboard, null));
    const gf = all.find((item) => item.ty === 'gf') as Extract<LottieShapeItem, { ty: 'gf' }>;
    expect(gf.t).toBe(1);
    expect(gf.g).toEqual({ p: 2, k: { a: 0, k: [0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 1, 0.5] } });
    const gs = all.find((item) => item.ty === 'gs') as Extract<LottieShapeItem, { ty: 'gs' }>;
    expect(gs).toMatchObject({ t: 2, lc: 1, lj: 3, w: { a: 0, k: 3 }, e: { a: 0, k: [5, 0] } });
    const tm = all.find((item) => item.ty === 'tm') as Extract<LottieShapeItem, { ty: 'tm' }>;
    expect(tm).toMatchObject({ m: 2, s: { a: 0, k: 10 }, e: { a: 0, k: 90 }, o: { a: 0, k: 180 } });
  });

  it('easing cubic como o/i y Hold como h: 1', () => {
    const artboard = createArtboard();
    const shape = createShape({ kind: 'ellipse', width: 10, height: 10 });
    artboard.children.push(shape);
    const animation = createAnimation();
    animation.tracks.push({
      nodeId: shape.id,
      property: 'rotation',
      keyframes: [
        { id: 'a', frame: 0, value: 0, interpolation: { type: 'cubic', x1: 0.42, y1: 0, x2: 0.58, y2: 1 } },
        { id: 'b', frame: 10, value: 90, interpolation: { type: 'hold' } },
        { id: 'c', frame: 20, value: 180, interpolation: { type: 'linear' } },
      ],
    });
    const tr = items(exportLottie(artboard, animation)).find((item) => item.ty === 'tr' && item.r.a === 1) as Extract<LottieShapeItem, { ty: 'tr' }>;
    expect(tr.r).toEqual({
      a: 1,
      k: [
        { t: 0, s: [0], o: { x: [0.42], y: [0] }, i: { x: [0.58], y: [1] } },
        { t: 10, s: [90], h: 1 },
        { t: 20, s: [180] },
      ],
    });
  });

  it('Ping-Pong duplica la duración e invierte las curvas en la vuelta', () => {
    const artboard = createArtboard();
    const shape = createShape({ kind: 'ellipse', width: 10, height: 10 });
    artboard.children.push(shape);
    const animation = createAnimation('pp', { durationFrames: 20, loop: 'pingPong' });
    animation.tracks.push({
      nodeId: shape.id,
      property: 'opacity',
      keyframes: [
        { id: 'a', frame: 0, value: 0, interpolation: { type: 'cubic', x1: 0.42, y1: 0, x2: 1, y2: 1 } },
        { id: 'b', frame: 20, value: 1, interpolation: { type: 'linear' } },
      ],
    });
    const json = exportLottie(artboard, animation);
    expect(json.op).toBe(40);
    const tr = items(json).find((item) => item.ty === 'tr' && item.o.a === 1) as Extract<LottieShapeItem, { ty: 'tr' }>;
    expect(tr.o).toEqual({
      a: 1,
      k: [
        { t: 0, s: [0], o: { x: [0.42], y: [0] }, i: { x: [1], y: [1] } },
        { t: 20, s: [100], o: { x: [0], y: [0] }, i: { x: [0.58], y: [1] } },
        { t: 40, s: [0] },
      ],
    });
  });

  it('las capas ocultas no se exportan', () => {
    const artboard = createArtboard();
    const shape = createShape({ kind: 'ellipse', width: 10, height: 10 });
    shape.visible = false;
    artboard.children.push(shape);
    expect((exportLottie(artboard, null).layers[0] as LottieShapeLayer).shapes).toEqual([]);
  });
});

describe('esquinas redondeadas', () => {
  const items = (shape: ReturnType<typeof createShape>) => {
    const artboard = createArtboard('A', 100, 100);
    artboard.children.push(shape);
    const layer = exportLottie(artboard, null).layers[0] as unknown as { shapes: { it: { ty: string; ks?: { k: { v: unknown[] } } }[] }[] };
    return layer.shapes[0].it;
  };

  it('un polígono o una estrella con cornerRadius se hornea como trazado (sh); sin él sigue siendo sr', () => {
    expect(items(createShape({ kind: 'polygon', points: 3, radius: 40, cornerRadius: 8 })).map((i) => i.ty).filter((t) => t === 'sr' || t === 'sh')).toEqual(['sh']);
    expect(items(createShape({ kind: 'star', points: 5, outerRadius: 40, innerRadius: 18, cornerRadius: 4 })).filter((i) => i.ty === 'sh')[0].ks!.k.v).toHaveLength(20);
    expect(items(createShape({ kind: 'polygon', points: 3, radius: 40 })).map((i) => i.ty)).toContain('sr');
  });

  it('un trazado con radios se exporta con la geometría ya redondeada', () => {
    const path = { vertices: [[0, 0], [100, 0], [100, 100], [0, 100]] as [number, number][], inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]] as [number, number][], outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]] as [number, number][], closed: true, radii: [0, 20, 0, 0] };
    expect(items(createShape({ kind: 'path', paths: [path] })).find((i) => i.ty === 'sh')!.ks!.k.v).toHaveLength(5);
  });
});

describe('exportLottie: Elastic horneado', () => {
  const elastic = { type: 'elastic' as const, amplitude: 1, period: 0.5, easing: 'easeOut' as const };
  function animated() {
    const artboard = createArtboard('E', 300, 100);
    const shape = createShape({ kind: 'rectangle', width: 20, height: 20, cornerRadius: 0 }, { x: 10, y: 50 });
    artboard.children.push(shape);
    const animation = createAnimation('Mover', { durationFrames: 60 });
    animation.tracks.push({
      nodeId: shape.id,
      property: 'x',
      keyframes: [
        { id: 'a', frame: 0, value: 10, interpolation: elastic },
        { id: 'b', frame: 60, value: 210, interpolation: { type: 'linear' } },
      ],
    });
    return { artboard, animation };
  }

  it('sustituye el tramo por keys lineales intermedias que acaban en el valor final', () => {
    const { artboard, animation } = animated();
    const json = exportLottie(artboard, animation);
    const position = items(json).find((item) => item.ty === 'tr')!.p as { a: number; k: { t: number; s: number[]; o?: unknown }[] };
    expect(position.a).toBe(1);
    expect(position.k.length).toBeGreaterThan(20);
    expect(position.k[0]).toMatchObject({ t: 0, s: [10, 50] });
    expect(position.k[position.k.length - 1]).toMatchObject({ t: 60, s: [210, 50] });
    // El valor horneado en la oscilación se pasa del final, como el Elastic.
    expect(Math.max(...position.k.map((k) => k.s[0]))).toBeGreaterThan(215);
  });

  it('avisa de que se hornea, con el número de tramos y el error medido', () => {
    const { animation } = animated();
    const [warning] = exportWarnings(animation);
    expect(warning).toMatch(/Elastic: Lottie no lo tiene/);
    expect(warning).toMatch(/1 tramo con/);
    expect(warning).toMatch(/error máximo 0,0\d|error máximo 0\.0\d/);
    expect(exportWarnings(createAnimation('x'))).toEqual([]);
  });
});
