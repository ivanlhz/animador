import { describe, expect, it } from 'vitest';
import { findNode } from '../../model/tree';
import { EditorStore } from '../../store/editorStore';
import { SHORTCUTS } from '../../ui/shortcuts';

const press = (store: EditorStore, init: KeyboardEventInit) => {
  const event = new KeyboardEvent('keydown', init);
  const shortcut = SHORTCUTS.find((s) => s.match(event));
  shortcut?.run(store, event);
  return shortcut;
};

/** Un rectángulo en (100, 100) seleccionado y, si `animated`, una animación de 60 frames en Animate. */
function setup(animated: boolean) {
  const store = new EditorStore();
  const id = store.addShape({ kind: 'rectangle', width: 40, height: 40, cornerRadius: 0 }, { x: 100, y: 100 });
  store.select([id]);
  if (animated) {
    store.addAnimation();
    store.setMode('animate');
  }
  return { store, id, x: () => findNode(store.artboard, id)!.transform.x, y: () => findNode(store.artboard, id)!.transform.y };
}

describe('navegar frames con las flechas (Animate con timeline)', () => {
  it('← y → mueven el playhead un frame y Shift diez', () => {
    const { store } = setup(true);
    press(store, { code: 'ArrowRight' });
    press(store, { code: 'ArrowRight' });
    expect(store.getState().playheadFrame).toBe(2);
    press(store, { code: 'ArrowLeft' });
    expect(store.getState().playheadFrame).toBe(1);
    press(store, { code: 'ArrowRight', shiftKey: true });
    expect(store.getState().playheadFrame).toBe(11);
    press(store, { code: 'ArrowLeft', shiftKey: true });
    expect(store.getState().playheadFrame).toBe(1);
  });

  it('no se sale de la animación: se queda en 0 y en el último frame', () => {
    const { store } = setup(true);
    press(store, { code: 'ArrowLeft', shiftKey: true });
    expect(store.getState().playheadFrame).toBe(0);
    store.setPlayhead(store.animation!.durationFrames - 3);
    press(store, { code: 'ArrowRight', shiftKey: true });
    expect(store.getState().playheadFrame).toBe(store.animation!.durationFrames);
  });

  it('Inicio y Fin van al primer y al último frame', () => {
    const { store } = setup(true);
    store.setPlayhead(25);
    press(store, { code: 'End' });
    expect(store.getState().playheadFrame).toBe(store.animation!.durationFrames);
    press(store, { code: 'Home' });
    expect(store.getState().playheadFrame).toBe(0);
  });

  it('no empujan el elemento: su posición no cambia', () => {
    const { store, x, y } = setup(true);
    press(store, { code: 'ArrowRight' });
    press(store, { code: 'End' });
    expect([x(), y()]).toEqual([100, 100]);
    expect(store.animation!.tracks).toHaveLength(0);
  });

  it('el playhead en marcha se para al avanzar a mano', () => {
    const { store } = setup(true);
    store.setPlaying(true);
    press(store, { code: 'ArrowRight' });
    expect(store.getState().playing).toBe(false);
  });
});

describe('las flechas siguen empujando el elemento donde no hay timeline', () => {
  it('en Design ← → ↑ ↓ empujan 1 y Shift 10, y Inicio / Fin no hacen nada', () => {
    const { store, x, y } = setup(false);
    press(store, { code: 'ArrowRight' });
    press(store, { code: 'ArrowDown', shiftKey: true });
    expect([x(), y()]).toEqual([101, 110]);
    store.setPlayhead(0);
    press(store, { code: 'End' });
    expect(store.getState().playheadFrame).toBe(0);
  });

  it('en Animate sin ninguna animación también empujan (no hay playhead que mover)', () => {
    const { store, x } = setup(false);
    store.setMode('animate');
    press(store, { code: 'ArrowLeft' });
    expect(x()).toBe(99);
  });

  it('con el Graph de una State Machine abierto también empujan', () => {
    const { store, x } = setup(true);
    store.addStateMachine();
    press(store, { code: 'ArrowRight' });
    expect(x()).toBe(101);
    expect(store.getState().playheadFrame).toBe(0);
  });

  it('en Animate ↑ y ↓ siguen empujando y crean keys de y', () => {
    const { store, y } = setup(true);
    press(store, { code: 'ArrowUp' });
    expect(y()).toBe(100);
    expect(store.animation!.tracks.some((t) => t.property === 'y')).toBe(true);
  });

  it('en Animate Alt + ← / → empuja en horizontal (lo que las flechas ya no hacen)', () => {
    const { store, x } = setup(true);
    press(store, { code: 'ArrowRight', altKey: true });
    expect(x()).toBe(100);
    expect(store.animation!.tracks.find((t) => t.property === 'x')!.keyframes[0].value).toBe(101);
    expect(store.getState().playheadFrame).toBe(0);
  });
});

describe('sin choques con otros atajos', () => {
  it('Ctrl + ↑ / ↓ siguen siendo el orden de capas', () => {
    const { store } = setup(true);
    const shortcut = press(store, { code: 'ArrowUp', ctrlKey: true });
    expect(shortcut?.description).toMatch(/orden de capas/);
    expect(store.getState().playheadFrame).toBe(0);
  });

  it('Ctrl + ← / → no mueven el playhead', () => {
    const { store } = setup(true);
    press(store, { code: 'ArrowRight', ctrlKey: true });
    expect(store.getState().playheadFrame).toBe(0);
  });

  it(', y . siguen moviendo el playhead (Rive)', () => {
    const { store } = setup(true);
    press(store, { code: 'Period' });
    expect(store.getState().playheadFrame).toBe(1);
  });
});
