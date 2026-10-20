// Mover el origen (pivote) no mueve el dibujo: ni en el mundo, ni en las keys de posición, ni en el Lottie exportado.
import { describe, expect, it } from 'vitest';
import { resolveArtboard } from '../engine/evaluate';
import { exportLottie } from '../export/lottie';
import { compareFrames, engineFrame, sampleFrames } from '../export/lottieComparison';
import { probeLottie } from '../export/testing/lottieWebHarness';
import { applyToPoint } from '../geometry/matrix';
import { localBounds } from '../model/editing';
import { findNode } from '../model/tree';
import type { Artboard, Vec2 } from '../model/types';
import { worldMatrixOf } from '../render/scene';
import { EditorStore } from './editorStore';

/** Las cuatro esquinas de la caja local del nodo, en el mundo. */
function worldCorners(artboard: Artboard, id: string): Vec2[] {
  const node = findNode(artboard, id)!;
  const b = localBounds(node);
  const world = worldMatrixOf(artboard, id)!;
  return ([[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]] as Vec2[]).map((p) => applyToPoint(world, p));
}

const expectSame = (a: Vec2[], b: Vec2[]) => {
  a.forEach((p, i) => {
    expect(p[0]).toBeCloseTo(b[i][0], 6);
    expect(p[1]).toBeCloseTo(b[i][1], 6);
  });
};

/** Forma girada 30 grados y escalada (2, 0.5) dentro de un grupo girado y escalado. */
function rotatedScaledInGroup() {
  const store = new EditorStore();
  const shape = store.addShape({ kind: 'rectangle', width: 100, height: 60, cornerRadius: 0 }, { x: 40, y: 30 });
  store.select([shape]);
  store.groupSelection();
  const group = store.artboard.children[0].id;
  store.setProperties(group, { rotation: 20, scaleX: 1.5, scaleY: 0.8, x: 200, y: 150 });
  store.setProperties(shape, { rotation: 30, scaleX: 2, scaleY: 0.5 });
  return { store, shape, group };
}

describe('mover el origen no mueve el dibujo', () => {
  it('una forma con rotación y escala distintas de 1 queda en el mismo sitio del mundo', () => {
    const { store, shape } = rotatedScaledInGroup();
    const before = worldCorners(store.artboard, shape);
    store.setOrigin(shape, [-30, 25]);
    expect(findNode(store.artboard, shape)!.transform).toMatchObject({ originX: -30, originY: 25 });
    expectSame(worldCorners(store.artboard, shape), before);
  });

  it('un grupo con hijos: mover su origen deja quietos a sus hijos (Freeze)', () => {
    const { store, shape, group } = rotatedScaledInGroup();
    const before = worldCorners(store.artboard, shape);
    store.setOrigin(group, [80, -40]);
    expectSame(worldCorners(store.artboard, shape), before);
    expect(findNode(store.artboard, group)!.transform).toMatchObject({ originX: 80, originY: -40 });
  });

  it('en varios pasos seguidos (un arrastre) y con un solo deshacer', () => {
    const { store, shape } = rotatedScaledInGroup();
    const before = worldCorners(store.artboard, shape);
    store.beginTransaction();
    for (const o of [[5, 5], [20, 12], [40, 30]] as Vec2[]) store.setOrigin(shape, o, { transient: true });
    store.endTransaction();
    expectSame(worldCorners(store.artboard, shape), before);
    store.undo();
    expect(findNode(store.artboard, shape)!.transform).toMatchObject({ originX: 0, originY: 0 });
  });

  it('las keys de x e y se compensan: la forma sigue en el mismo sitio en cada fotograma', () => {
    const store = new EditorStore();
    const shape = store.addShape({ kind: 'rectangle', width: 100, height: 60, cornerRadius: 0 }, { x: 100, y: 100 });
    store.setProperties(shape, { rotation: 30, scaleX: 2, scaleY: 0.5 });
    store.addAnimation();
    store.setMode('animate');
    store.setPlayhead(0);
    store.setProperties(shape, { x: 100, y: 100 });
    store.setPlayhead(30);
    store.setProperties(shape, { x: 300, y: 220 });
    const animation = store.animation!;
    const at = (frame: number) => worldCorners(resolveArtboard(store.artboard, animation, frame), shape);
    const before = [0, 7, 15, 22, 30].map(at);
    store.setMode('design');
    store.setOrigin(shape, [-25, 40]);
    [0, 7, 15, 22, 30].forEach((frame, i) => expectSame(worldCorners(resolveArtboard(store.artboard, store.animation!, frame), shape), before[i]));
  });

  it('el Lottie exportado se ve igual tras mover el origen y sigue coincidiendo con lottie-web', async () => {
    const store = new EditorStore();
    const shape = store.addShape({ kind: 'rectangle', width: 100, height: 60, cornerRadius: 0 }, { x: 100, y: 100 });
    store.setProperties(shape, { rotation: 30, scaleX: 2, scaleY: 0.5 });
    store.addAnimation();
    store.setMode('animate');
    store.setPlayhead(0);
    store.setProperties(shape, { x: 100, y: 100, opacity: 1 });
    store.setPlayhead(30);
    store.setProperties(shape, { x: 300, y: 220, opacity: 0.5 });
    const sample = async (artboard: Artboard) => {
      const animation = artboard.animations[0];
      const json = exportLottie(artboard, animation);
      const probe = await probeLottie(json);
      try {
        const frames = sampleFrames(json.op, 12);
        const corners = frames.map((frame) => {
          probe.goTo(frame);
          const node = findNode(artboard, shape)!;
          const b = localBounds(node);
          const m = probe.matrixOf(shape);
          return ([[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]] as Vec2[]).map((p) => applyToPoint(m, p));
        });
        const failures = compareFrames(probe, artboard, animation, frames).filter((row) => !row.ok);
        return { corners, failures };
      } finally {
        probe.destroy();
      }
    };
    const before = await sample(store.artboard);
    store.setMode('design');
    store.setOrigin(shape, [-25, 40]);
    const after = await sample(store.artboard);
    expect(after.failures).toEqual([]);
    before.corners.forEach((frameCorners, i) => frameCorners.forEach((p, j) => {
      expect(after.corners[i][j][0]).toBeCloseTo(p[0], 1);
      expect(after.corners[i][j][1]).toBeCloseTo(p[1], 1);
    }));
    expect(engineFrame(store.animation!, 0)).toBe(0);
  });
});

describe('modo origen (Y)', () => {
  it('se activa y desactiva con la tecla Y, y solo en Design', async () => {
    const { SHORTCUTS } = await import('../ui/shortcuts');
    const store = new EditorStore();
    const press = (init: KeyboardEventInit) => {
      const event = new KeyboardEvent('keydown', init);
      SHORTCUTS.find((s) => s.match(event))?.run(store, event);
    };
    press({ code: 'KeyY' });
    expect(store.getState().originMode).toBe(true);
    press({ code: 'KeyY' });
    expect(store.getState().originMode).toBe(false);
    // Ctrl+Y sigue siendo Rehacer y no cambia el modo
    press({ code: 'KeyY', ctrlKey: true });
    expect(store.getState().originMode).toBe(false);
    store.setMode('animate');
    press({ code: 'KeyY' });
    expect(store.getState().originMode).toBe(false);
    expect(store.getState().notice?.text).toMatch(/Design/);
  });

  it('pasar a Animate lo desactiva', () => {
    const store = new EditorStore();
    store.toggleOriginMode();
    expect(store.getState().originMode).toBe(true);
    store.setMode('animate');
    expect(store.getState().originMode).toBe(false);
    store.setMode('design');
    expect(store.getState().originMode).toBe(false);
  });
});
