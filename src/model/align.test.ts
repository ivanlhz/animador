import { describe, expect, it } from 'vitest';
import { EditorStore } from '../store/editorStore';
import { SHORTCUTS } from '../ui/shortcuts';
import { worldBounds } from './align';
import { findNode } from './tree';

import { strokeOf } from './testing/paintsTestkit';
const rect = (width: number, height: number) => ({ kind: 'rectangle' as const, width, height, cornerRadius: 0 });

/** Artboard de 390x844 con rectángulos centrados en su origen. */
function sceneWith(...shapes: { w: number; h: number; x: number; y: number }[]) {
  const store = new EditorStore();
  const ids = shapes.map((s) => store.addShape(rect(s.w, s.h), { x: s.x, y: s.y }));
  const bounds = (id: string) => worldBounds(store.artboard, id)!;
  return { store, ids, bounds };
}

const centerX = (b: { minX: number; maxX: number }) => (b.minX + b.maxX) / 2;
const centerY = (b: { minY: number; maxY: number }) => (b.minY + b.maxY) / 2;

describe('Align con un elemento: respecto al artboard', () => {
  it('izquierda, centro, derecha, arriba, medio y abajo', () => {
    const { store, ids, bounds } = sceneWith({ w: 100, h: 50, x: 100, y: 200 });
    store.select(ids);
    store.alignSelection('left');
    expect(bounds(ids[0]).minX).toBeCloseTo(0);
    store.alignSelection('right');
    expect(bounds(ids[0]).maxX).toBeCloseTo(390);
    store.alignSelection('centerH');
    expect(centerX(bounds(ids[0]))).toBeCloseTo(195);
    store.alignSelection('top');
    expect(bounds(ids[0]).minY).toBeCloseTo(0);
    store.alignSelection('bottom');
    expect(bounds(ids[0]).maxY).toBeCloseTo(844);
    store.alignSelection('middleV');
    expect(centerY(bounds(ids[0]))).toBeCloseTo(422);
  });

  it('el trazo cuenta como parte de la caja', () => {
    const { store, ids, bounds } = sceneWith({ w: 100, h: 50, x: 100, y: 200 });
    store.updateNode(ids[0], (node) => {
      if (node.type !== 'shape') return;
      strokeOf(node).enabled = true;
      strokeOf(node).width = 10;
    });
    store.select(ids);
    store.alignSelection('left');
    expect(bounds(ids[0]).minX).toBeCloseTo(0);
    expect(findNode(store.artboard, ids[0])!.transform.x).toBeCloseTo(55);
  });
});

describe('Align con varios elementos: respecto a la caja que los envuelve', () => {
  it('alinea a los bordes y al centro de la caja común', () => {
    const { store, ids, bounds } = sceneWith({ w: 40, h: 40, x: 50, y: 50 }, { w: 20, h: 60, x: 200, y: 300 });
    store.select(ids);
    store.alignSelection('left');
    expect(bounds(ids[0]).minX).toBeCloseTo(30);
    expect(bounds(ids[1]).minX).toBeCloseTo(30);
    store.alignSelection('bottom');
    expect(bounds(ids[0]).maxY).toBeCloseTo(330);
    expect(bounds(ids[1]).maxY).toBeCloseTo(330);
    store.alignSelection('middleV');
    expect(centerY(bounds(ids[0]))).toBeCloseTo(centerY(bounds(ids[1])));
  });

  it('un elemento que ya está alineado no genera cambios ni paso de deshacer', () => {
    const { store, ids } = sceneWith({ w: 40, h: 40, x: 50, y: 50 }, { w: 40, h: 40, x: 50, y: 300 });
    store.select(ids);
    const steps = store.getState().history.past.length;
    store.alignSelection('centerH');
    expect(store.getState().history.past.length).toBe(steps);
  });

  it('Distribute reparte espacios iguales y deja fijos los extremos', () => {
    const { store, ids, bounds } = sceneWith({ w: 20, h: 20, x: 10, y: 50 }, { w: 40, h: 20, x: 60, y: 50 }, { w: 20, h: 20, x: 200, y: 90 });
    store.select(ids);
    store.alignSelection('distributeH');
    const [a, b, c] = ids.map(bounds);
    expect(a.minX).toBeCloseTo(0);
    expect(c.maxX).toBeCloseTo(210);
    expect(b.minX - a.maxX).toBeCloseTo(c.minX - b.maxX);
    expect(findNode(store.artboard, ids[2])!.transform.y).toBe(90);
    store.alignSelection('distributeV');
    const [d, e, f] = ids.map(bounds);
    expect(e.minY - d.maxY).toBeCloseTo(f.minY - e.maxY);
  });

  it('Distribute no mueve nada con menos de tres elementos', () => {
    const { store, ids } = sceneWith({ w: 20, h: 20, x: 10, y: 50 }, { w: 20, h: 20, x: 200, y: 50 });
    store.select(ids);
    const steps = store.getState().history.past.length;
    store.alignSelection('distributeH');
    expect(store.getState().history.past.length).toBe(steps);
  });
});

describe('Align con grupos y transformaciones', () => {
  it('alinea la caja visible aunque el elemento esté en un grupo girado y escalado', () => {
    const { store, ids, bounds } = sceneWith({ w: 40, h: 20, x: 10, y: 10 }, { w: 40, h: 20, x: 100, y: 100 });
    store.select([ids[1]]);
    store.groupSelection();
    const group = store.getState().selection[0];
    store.setProperties(group, { rotation: 30, scaleX: 2, scaleY: 0.5 });
    store.select([ids[0], ids[1]]);
    store.alignSelection('left');
    expect(bounds(ids[0]).minX).toBeCloseTo(bounds(ids[1]).minX);
    store.alignSelection('bottom');
    expect(bounds(ids[0]).maxY).toBeCloseTo(bounds(ids[1]).maxY);
  });

  it('con un grupo y su hijo seleccionados solo se mueve el grupo', () => {
    const { store, ids, bounds } = sceneWith({ w: 40, h: 20, x: 100, y: 100 });
    store.select(ids);
    store.groupSelection();
    const group = store.getState().selection[0];
    store.select([group, ids[0]]);
    store.alignSelection('left');
    expect(bounds(ids[0]).minX).toBeCloseTo(0);
    expect(findNode(store.artboard, ids[0])!.transform.x).toBe(100);
  });

  it('también alinea una capa bloqueada: es una edición del Inspector, no del Stage', () => {
    const { store, ids, bounds } = sceneWith({ w: 40, h: 20, x: 100, y: 100 });
    store.toggleLock(ids[0]);
    store.select(ids);
    store.alignSelection('left');
    expect(bounds(ids[0]).minX).toBeCloseTo(0);
  });
});

describe('Align en Animate', () => {
  it('crea una key de x en el playhead, solo en el eje que cambia, y es un paso de deshacer', () => {
    const { store, ids } = sceneWith({ w: 40, h: 20, x: 100, y: 100 }, { w: 40, h: 20, x: 200, y: 150 });
    store.addAnimation();
    store.setMode('animate');
    store.setPlayhead(24);
    store.select(ids);
    const steps = store.getState().history.past.length;
    store.alignSelection('left');
    const tracks = store.animation!.tracks;
    expect(tracks.map((t) => `${t.nodeId === ids[1] ? 'segundo' : 'primero'}.${t.property}@${t.keyframes[0].frame}`)).toEqual(['segundo.x@24']);
    expect(findNode(store.artboard, ids[1])!.transform.x).toBe(200);
    expect(store.getState().history.past.length).toBe(steps + 1);
    expect(store.displayedValue(findNode(store.artboard, ids[1])!, 'x')).toBe(100);
    store.undo();
    expect(store.animation!.tracks).toHaveLength(0);
  });
});

describe('atajos de Align (rive-flujo §2)', () => {
  it('Shift+A/D/W/S son Left/Right/Top/Bottom y Shift+H/V son Center y Middle', () => {
    const { store, ids, bounds } = sceneWith({ w: 100, h: 50, x: 100, y: 200 });
    store.select(ids);
    const press = (code: string) => {
      const event = new KeyboardEvent('keydown', { code, shiftKey: true });
      SHORTCUTS.find((s) => s.match(event))!.run(store, event);
    };
    press('KeyA');
    expect(bounds(ids[0]).minX).toBeCloseTo(0);
    press('KeyD');
    expect(bounds(ids[0]).maxX).toBeCloseTo(390);
    press('KeyH');
    expect(centerX(bounds(ids[0]))).toBeCloseTo(195);
    press('KeyW');
    expect(bounds(ids[0]).minY).toBeCloseTo(0);
    press('KeyS');
    expect(bounds(ids[0]).maxY).toBeCloseTo(844);
    press('KeyV');
    expect(centerY(bounds(ids[0]))).toBeCloseTo(422);
  });

  it('las teclas sin Shift siguen siendo las herramientas', () => {
    const event = new KeyboardEvent('keydown', { code: 'KeyW' });
    expect(SHORTCUTS.find((s) => s.match(event))!.description).toContain('Rotate');
  });
});
