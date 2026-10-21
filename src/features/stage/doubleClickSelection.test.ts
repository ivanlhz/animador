import { describe, expect, it } from 'vitest';
import { hitTestNode } from '../../geometry/hitTest';
import { EditorStore } from '../../store/editorStore';
import type { Vec2 } from '../../model/types';
import { renderItemNode } from '../../render/scene';
import { descendTarget, pickableItems, selectableNode } from './stageGeometry';

const rect = (store: EditorStore, x: number, y: number, size = 100) => store.addShape({ kind: 'rectangle', width: size, height: size, cornerRadius: 0 }, { x, y });
const group = (store: EditorStore, ids: string[]) => {
  store.select(ids);
  store.groupSelection();
  return store.getState().selection[0];
};

/** Forma de más arriba bajo el punto (el hit-test del Stage usa canvas; aquí vale el de Rive, sin DOM, con los mismos candidatos que el Stage). */
function topShapeAt(store: EditorStore, point: Vec2): string | null {
  const items = pickableItems(store.artboard);
  for (let i = items.length - 1; i >= 0; i--) if (hitTestNode(store.artboard, renderItemNode(items[i]).id, point)) return renderItemNode(items[i]).id;
  return null;
}

/** Lo que hace el Stage: un clic selecciona al nivel actual; el doble clic baja un nivel hacia la forma bajo el puntero. */
function click(store: EditorStore, point: Vec2, deep = false) {
  const shape = topShapeAt(store, point);
  if (!shape) return store.select([]);
  store.select([selectableNode(store.artboard, shape, store.getState().selection, deep)]);
}
function doubleClick(store: EditorStore, point: Vec2) {
  click(store, point);
  click(store, point);
  const shape = topShapeAt(store, point);
  if (!shape) return;
  const inner = descendTarget(store.artboard, shape, store.getState().selection);
  if (inner) store.select([inner]);
  else store.startTextEdit(shape);
}

describe('doble clic en un grupo', () => {
  it('entra en el grupo y selecciona el hijo bajo el puntero, en cada posición de tres hijos solapados', () => {
    const store = new EditorStore();
    const a = rect(store, 100, 100); // 50..150
    const b = rect(store, 160, 100); // 110..210, encima de a
    const c = rect(store, 130, 170); // 80..180 x 120..220, encima de las dos
    const g = group(store, [a, b, c]);
    const sel = () => store.getState().selection;

    click(store, [60, 60]);
    expect(sel()).toEqual([g]);
    doubleClick(store, [60, 60]);
    expect(sel()).toEqual([a]);

    store.select([]);
    doubleClick(store, [200, 60]);
    expect(sel()).toEqual([b]);

    store.select([]);
    doubleClick(store, [130, 200]);
    expect(sel()).toEqual([c]);

    // Donde a y b se solapan gana el de arriba en el orden de capas.
    store.select([]);
    doubleClick(store, [130, 100]);
    expect(sel()).toEqual([b]);
  });

  it('con grupos anidados cada doble clic baja un nivel', () => {
    const store = new EditorStore();
    const a = rect(store, 100, 100);
    const b = rect(store, 160, 100);
    const inner = group(store, [a, b]);
    const c = rect(store, 400, 100);
    const outer = group(store, [inner, c]);
    const sel = () => store.getState().selection;

    store.select([]);
    doubleClick(store, [60, 60]);
    expect(sel()).toEqual([inner]);
    doubleClick(store, [60, 60]);
    expect(sel()).toEqual([a]);
    // En la hoja no hay nada más que bajar.
    expect(descendTarget(store.artboard, a, [a])).toBeNull();

    store.select([]);
    click(store, [400, 100]);
    expect(sel()).toEqual([outer]);
    doubleClick(store, [400, 100]);
    expect(sel()).toEqual([c]);
  });

  it('después de entrar, un clic elige entre los hermanos de ese nivel y un clic en el vacío vuelve al primer nivel', () => {
    const store = new EditorStore();
    const a = rect(store, 100, 100);
    const b = rect(store, 300, 100);
    const g = group(store, [a, b]);
    const other = rect(store, 100, 400);
    doubleClick(store, [60, 60]);
    expect(store.getState().selection).toEqual([a]);
    click(store, [300, 100]);
    expect(store.getState().selection).toEqual([b]);
    // Un clic en otra forma de fuera del grupo selecciona esa, no entra en nada.
    click(store, [100, 400]);
    expect(store.getState().selection).toEqual([other]);
    click(store, [900, 900]);
    expect(store.getState().selection).toEqual([]);
    click(store, [300, 100]);
    expect(store.getState().selection).toEqual([g]);
  });

  it('Esc sube un nivel desde dentro del grupo y, en el primer nivel, selecciona el artboard', () => {
    const store = new EditorStore();
    const a = rect(store, 100, 100);
    const b = rect(store, 160, 100);
    const inner = group(store, [a, b]);
    const c = rect(store, 400, 100);
    const outer = group(store, [inner, c]);
    store.select([a]);
    store.selectParent();
    expect(store.getState().selection).toEqual([inner]);
    store.selectParent();
    expect(store.getState().selection).toEqual([outer]);
    store.selectParent();
    expect(store.getState().selection).toEqual([]);
    expect(store.getState().artboardSelected).toBe(true);
  });

  describe('qué hay bajo el puntero', () => {
    const sel = (store: EditorStore) => store.getState().selection;
    // a (50..150) con c encima (mismo sitio); a y b en un grupo, c suelto por encima.
    function setup() {
      const store = new EditorStore();
      const a = rect(store, 100, 100);
      const b = rect(store, 300, 100);
      const g = group(store, [a, b]);
      const c = rect(store, 100, 100);
      return { store, a, b, g, c };
    }

    it('un nodo bloqueado bajo el puntero se ignora y se baja a lo que hay debajo', () => {
      const { store, a, g, c } = setup();
      store.toggleLock(c);
      store.select([]);
      click(store, [100, 100]);
      expect(sel(store)).toEqual([g]);
      doubleClick(store, [100, 100]);
      expect(sel(store)).toEqual([a]);
    });

    it('un hijo bloqueado de un grupo se salta y gana el hermano de debajo; sin nada debajo no se selecciona nada', () => {
      const store = new EditorStore();
      const a = rect(store, 100, 100);
      const b = rect(store, 160, 100); // encima de a, solapa en 110..150
      const g = group(store, [a, b]);
      store.toggleLock(b);
      store.select([]);
      click(store, [130, 100]);
      expect(sel(store)).toEqual([g]);
      doubleClick(store, [130, 100]);
      expect(sel(store)).toEqual([a]);
      store.select([]);
      doubleClick(store, [200, 100]); // solo b, bloqueado
      expect(sel(store)).toEqual([]);
    });

    it('un nodo oculto no cuenta', () => {
      const { store, a, g, c } = setup();
      store.toggleVisibility(c);
      store.select([]);
      click(store, [100, 100]);
      expect(sel(store)).toEqual([g]);
      doubleClick(store, [100, 100]);
      expect(sel(store)).toEqual([a]);
    });

    it('un nodo con opacidad 0 no cuenta', () => {
      const { store, a, g, c } = setup();
      store.setProperty(c, 'opacity', 0);
      store.select([]);
      click(store, [100, 100]);
      expect(sel(store)).toEqual([g]);
      doubleClick(store, [100, 100]);
      expect(sel(store)).toEqual([a]);
    });
  });

  describe('modo Animate', () => {
    it('baja igual que en Design, nivel a nivel', () => {
      const store = new EditorStore();
      const a = rect(store, 100, 100);
      const b = rect(store, 160, 100);
      const inner = group(store, [a, b]);
      const c = rect(store, 400, 100);
      const outer = group(store, [inner, c]);
      store.setMode('animate');
      expect(store.getState().mode).toBe('animate');
      store.select([]);
      click(store, [60, 60]);
      expect(store.getState().selection).toEqual([outer]);
      doubleClick(store, [60, 60]);
      expect(store.getState().selection).toEqual([inner]);
      doubleClick(store, [60, 60]);
      expect(store.getState().selection).toEqual([a]);
    });
  });

  describe('texto dentro de un grupo', () => {
    it('el primer doble clic baja al texto y el segundo lo edita', () => {
      const store = new EditorStore();
      const a = rect(store, 100, 100);
      const text = store.addText([300, 300], null, 'Hola');
      store.endTextEdit();
      const g = group(store, [a, text]);
      store.select([]);
      const hit = topShapeAt(store, [310, 310]);
      expect(hit).toBe(text);
      click(store, [310, 310]);
      expect(store.getState().selection).toEqual([g]);
      doubleClick(store, [310, 310]); // baja al texto
      expect(store.getState().selection).toEqual([text]);
      expect(store.getState().textEdit).toBeNull();
      doubleClick(store, [310, 310]); // ya seleccionado: lo edita
      expect(store.getState().textEdit?.nodeId).toBe(text);
    });
  });

  describe('descendTarget', () => {
    it('sin selección o con una selección ajena entra por el primer nivel', () => {
      const store = new EditorStore();
      const a = rect(store, 100, 100);
      const b = rect(store, 160, 100);
      const g = group(store, [a, b]);
      const lone = rect(store, 500, 500);
      expect(descendTarget(store.artboard, a, [])).toBe(g);
      expect(descendTarget(store.artboard, a, [lone])).toBe(g);
    });

    it('una forma suelta ya seleccionada no baja a ninguna parte (el doble clic edita)', () => {
      const store = new EditorStore();
      const lone = rect(store, 500, 500);
      expect(descendTarget(store.artboard, lone, [lone])).toBeNull();
    });

    it('con selección múltiple cuenta el seleccionado que contiene la forma, esté en la posición que esté', () => {
      const store = new EditorStore();
      const a = rect(store, 100, 100);
      const b = rect(store, 160, 100);
      const g = group(store, [a, b]);
      const lone = rect(store, 500, 500);
      expect(descendTarget(store.artboard, b, [lone, g])).toBe(b);
      expect(descendTarget(store.artboard, b, [g, lone])).toBe(b);
      expect(descendTarget(store.artboard, a, [g, lone])).toBe(a);
      expect(descendTarget(store.artboard, a, [lone, g])).toBe(a);
    });

    it('con dos seleccionados en la misma cadena manda el más profundo, en cualquier orden', () => {
      const store = new EditorStore();
      const a = rect(store, 100, 100);
      const b = rect(store, 160, 100);
      const inner = group(store, [a, b]);
      const c = rect(store, 300, 100);
      const outer = group(store, [inner, c]);
      expect(descendTarget(store.artboard, a, [outer, inner])).toBe(a);
      expect(descendTarget(store.artboard, a, [inner, outer])).toBe(a);
      expect(descendTarget(store.artboard, a, [outer])).toBe(inner);
    });
  });
});
