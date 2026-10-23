// Lógica de la sección Colores del artboard (F83): lista memoizada, reemplazo en un paso de deshacer, selección.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createAnimation, createDocument, createGroup, createShape } from '../../model/factory';
import { findNode } from '../../model/tree';
import { createStrokePaint } from '../../model/paints';
import type { Rgba, ShapeNode } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import { useArtboardColors } from './useArtboardColors';

import { colorProp, fillOf, strokeOf, trimOf } from '../../model/testing/paintsTestkit';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

function render<T>(read: () => T): { current: T } {
  const result = {} as { current: T };
  function Probe() {
    result.current = read();
    return null;
  }
  root = createRoot(document.createElement('div'));
  act(() => root!.render(<Probe />));
  return result;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

const RED: Rgba = [1, 0, 0, 1];
const BLUE: Rgba = [0, 0, 1, 1];
const GREEN: Rgba = [0, 1, 0, 1];

function rect(name: string, fill: Rgba): ShapeNode {
  const node = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {}, name);
  fillOf(node).paint = { kind: 'solid', color: [...fill] as Rgba };
  return node;
}

function load(count = 3) {
  const doc = createDocument();
  const artboard = doc.artboards[0];
  artboard.background = [1, 1, 1, 1];
  const shapes = Array.from({ length: count }, (_, i) => rect(`s${i}`, i % 2 === 0 ? RED : BLUE));
  shapes[0].paints.push(createStrokePaint([...RED] as Rgba, 2, true));
  artboard.children.push(...shapes);
  const animation = createAnimation('A');
  animation.tracks.push({ nodeId: shapes[1].id, property: colorProp(shapes[1], 'fill'), keyframes: [{ id: 'k1', frame: 12, value: [...RED] as Rgba, interpolation: { type: 'linear' } }] });
  artboard.animations.push(animation);
  editorStore.loadDocument(doc);
  return shapes;
}

const fillPaintOf = (id: string) => fillOf(findNode(editorStore.artboard, id) as ShapeNode).paint;

describe('useArtboardColors', () => {
  it('lista los colores con su recuento, de más a menos usos', () => {
    load();
    const hook = render(() => useArtboardColors());
    expect(hook.current.groups.map((g) => [g.color, g.uses.length])).toEqual([
      [RED, 4],
      [[1, 1, 1, 1], 1],
      [BLUE, 1],
    ]);
  });

  it('no recalcula la lista al mover el playhead, reproducir ni cambiar de modo; sí al editar', () => {
    const shapes = load(200);
    const hook = render(() => useArtboardColors());
    const first = hook.current.groups;
    act(() => editorStore.setMode('animate'));
    act(() => editorStore.setPlayhead(7));
    act(() => editorStore.setPlayhead(30));
    expect(hook.current.groups).toBe(first);
    act(() => editorStore.updateNode(shapes[0].id, (n) => (trimOf((n as ShapeNode)).end = 0.5)));
    expect(hook.current.groups).not.toBe(first);
  });

  it('cambiar un color reemplaza todas sus apariciones, también la key, en un solo paso de deshacer', () => {
    const shapes = load();
    const hook = render(() => useArtboardColors());
    act(() => hook.current.beginEdit(hook.current.groups[0]));
    act(() => hook.current.change(GREEN, false));
    expect(fillPaintOf(shapes[0].id)).toEqual({ kind: 'solid', color: GREEN });
    expect(fillPaintOf(shapes[2].id)).toEqual({ kind: 'solid', color: GREEN });
    expect(strokeOf((findNode(editorStore.artboard, shapes[0].id) as ShapeNode)).paint).toEqual({ kind: 'solid', color: GREEN });
    expect(editorStore.artboard.animations[0].tracks[0].keyframes[0].value).toEqual(GREEN);
    expect(fillPaintOf(shapes[1].id)).toEqual({ kind: 'solid', color: BLUE });
    act(() => editorStore.undo());
    expect(fillPaintOf(shapes[0].id)).toEqual({ kind: 'solid', color: RED });
    expect(editorStore.artboard.animations[0].tracks[0].keyframes[0].value).toEqual(RED);
  });

  it('un arrastre (transacción con pasos transient) es un solo paso de deshacer', () => {
    const shapes = load();
    const hook = render(() => useArtboardColors());
    const pastBefore = editorStore.getState().history.past.length;
    act(() => hook.current.beginEdit(hook.current.groups[0]));
    editorStore.beginTransaction();
    act(() => hook.current.change([0.5, 0, 0, 1], true));
    act(() => hook.current.change([0.7, 0.1, 0, 1], true));
    act(() => hook.current.change(GREEN, true));
    expect(fillPaintOf(shapes[0].id)).toEqual({ kind: 'solid', color: GREEN });
    editorStore.endTransaction();
    expect(editorStore.getState().history.past.length).toBe(pastBefore + 1);
    act(() => editorStore.undo());
    expect(fillPaintOf(shapes[0].id)).toEqual({ kind: 'solid', color: RED });
  });

  it('se escribe el RGBA del selector: el alfa solo cambia si se toca, y el mismo RGB con otro alfa no se toca', () => {
    const shapes = load();
    const translucent = rect('translucente', [0, 0, 1, 0.5]);
    editorStore.updateActiveArtboard((board) => board.children.push(translucent));
    const hook = render(() => useArtboardColors());
    const blue = hook.current.groups.find((g) => g.color[0] === 0 && g.color[2] === 1 && g.color[3] === 1)!;
    act(() => hook.current.beginEdit(blue));
    act(() => hook.current.change([0, 0.5, 1, 1], false));
    expect(fillPaintOf(shapes[1].id)).toEqual({ kind: 'solid', color: [0, 0.5, 1, 1] });
    act(() => hook.current.change([0, 0.5, 1, 0.4], false));
    expect(fillPaintOf(shapes[1].id)).toEqual({ kind: 'solid', color: [0, 0.5, 1, 0.4] });
    expect(fillPaintOf(translucent.id)).toEqual({ kind: 'solid', color: [0, 0, 1, 0.5] });
  });

  it('en Animate reemplaza diseño y keys sin crear keys nuevas', () => {
    const shapes = load();
    act(() => editorStore.setMode('animate'));
    const hook = render(() => useArtboardColors());
    const keysBefore = editorStore.artboard.animations[0].tracks.flatMap((t) => t.keyframes).length;
    act(() => hook.current.beginEdit(hook.current.groups[0]));
    act(() => hook.current.change(GREEN, false));
    expect(fillPaintOf(shapes[0].id)).toEqual({ kind: 'solid', color: GREEN });
    expect(editorStore.artboard.animations[0].tracks.flatMap((t) => t.keyframes)).toHaveLength(keysBefore);
    expect(editorStore.artboard.animations[0].tracks).toHaveLength(1);
  });

  it('cambiar a un color sin efecto no crea un paso de deshacer', () => {
    load();
    const hook = render(() => useArtboardColors());
    const past = editorStore.getState().history.past.length;
    act(() => hook.current.beginEdit(hook.current.groups[0]));
    act(() => hook.current.change(RED, false));
    expect(editorStore.getState().history.past.length).toBe(past);
  });

  it('selectUsers selecciona las formas del color, o el artboard si solo lo usa el fondo', () => {
    const shapes = load();
    const hook = render(() => useArtboardColors());
    act(() => hook.current.selectUsers(hook.current.groups[0]));
    expect(editorStore.getState().selection.sort()).toEqual([shapes[0].id, shapes[1].id, shapes[2].id].sort());
    act(() => editorStore.selectArtboard());
    act(() => hook.current.selectUsers(hook.current.groups.find((g) => g.uses[0].kind === 'background')!));
    expect(editorStore.getState().selection).toEqual([]);
    expect(editorStore.getState().artboardSelected).toBe(true);
  });

  it('la fila en edición conserva su clave mientras cambia el color', () => {
    load();
    const hook = render(() => useArtboardColors());
    const group = hook.current.groups[0];
    const before = hook.current.rowKey(group);
    act(() => hook.current.beginEdit(group));
    act(() => hook.current.change(GREEN, true));
    const moved = hook.current.groups.find((g) => g.color[1] === 1)!;
    expect(hook.current.rowKey(moved)).toBe(before);
    act(() => hook.current.endEdit());
    expect(hook.current.rowKey(moved)).not.toBe(before);
  });
});

describe('useArtboardColors con selección (Selected Colors, F84)', () => {
  // Grupo con a (rojo, key roja) y b (azul); fuera: c (rojo) y d (azul).
  function loadScene() {
    const doc = createDocument();
    const artboard = doc.artboards[0];
    artboard.background = [1, 1, 1, 1];
    const a = rect('a', RED);
    const b = rect('b', BLUE);
    const group = createGroup([a, b]);
    const c = rect('c', RED);
    const d = rect('d', BLUE);
    artboard.children.push(group, c, d);
    const animation = createAnimation('A');
    animation.tracks.push({ nodeId: a.id, property: colorProp(a, 'fill'), keyframes: [{ id: 'k1', frame: 12, value: [...RED] as Rgba, interpolation: { type: 'linear' } }] });
    artboard.animations.push(animation);
    editorStore.loadDocument(doc);
    return { group, a, b, c, d };
  }

  it('lista solo los colores de la selección y sus descendientes, sin el fondo', () => {
    const { group } = loadScene();
    const hook = render(() => useArtboardColors([group.id]));
    expect(hook.current.groups.map((g) => [g.color, g.uses.length])).toEqual([
      [RED, 2],
      [BLUE, 1],
    ]);
  });

  it('cambiar un color cambia dentro de la selección (key incluida) y no fuera, en un solo deshacer', () => {
    const { group, a, b, c, d } = loadScene();
    const hook = render(() => useArtboardColors([group.id]));
    const past = editorStore.getState().history.past.length;
    act(() => hook.current.beginEdit(hook.current.groups[0]));
    act(() => hook.current.change(GREEN, false));
    expect(fillPaintOf(a.id)).toEqual({ kind: 'solid', color: GREEN });
    expect(editorStore.artboard.animations[0].tracks[0].keyframes[0].value).toEqual(GREEN);
    expect(fillPaintOf(b.id)).toEqual({ kind: 'solid', color: BLUE });
    expect(fillPaintOf(c.id)).toEqual({ kind: 'solid', color: RED });
    expect(fillPaintOf(d.id)).toEqual({ kind: 'solid', color: BLUE });
    expect(editorStore.getState().history.past.length).toBe(past + 1);
    act(() => editorStore.undo());
    expect(fillPaintOf(a.id)).toEqual({ kind: 'solid', color: RED });
    expect(editorStore.artboard.animations[0].tracks[0].keyframes[0].value).toEqual(RED);
  });

  it('con varias formas seleccionadas el ámbito son solo esas formas', () => {
    const { a, c, d } = loadScene();
    const hook = render(() => useArtboardColors([c.id, d.id]));
    expect(hook.current.groups.map((g) => [g.color, g.uses.length])).toEqual([
      [RED, 1],
      [BLUE, 1],
    ]);
    act(() => hook.current.beginEdit(hook.current.groups[0]));
    act(() => hook.current.change(GREEN, false));
    expect(fillPaintOf(c.id)).toEqual({ kind: 'solid', color: GREEN });
    expect(fillPaintOf(a.id)).toEqual({ kind: 'solid', color: RED });
  });

  it('no recalcula al mover el playhead con la misma selección', () => {
    const { group } = loadScene();
    const selection = [group.id];
    const hook = render(() => useArtboardColors(selection));
    const first = hook.current.groups;
    act(() => editorStore.setMode('animate'));
    act(() => editorStore.setPlayhead(9));
    expect(hook.current.groups).toBe(first);
  });

  it('selectUsers selecciona dentro de la selección actual', () => {
    const { group, a } = loadScene();
    const hook = render(() => useArtboardColors([group.id]));
    act(() => hook.current.selectUsers(hook.current.groups[0]));
    expect(editorStore.getState().selection).toEqual([a.id]);
  });
});
