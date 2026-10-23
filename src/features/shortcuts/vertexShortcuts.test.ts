// Atajos de Edit Vertices (F76): Enter, Esc, Supr y Shift+K.
import { describe, expect, it } from 'vitest';
import { createShape } from '../../model/factory';
import { EditorStore } from '../../store/editorStore';
import { deleteCurrentSelection, SHORTCUTS } from '../../ui/shortcuts';

const press = (store: EditorStore, code: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { code, ...init });
  const shortcut = SHORTCUTS.find((s) => s.match(event));
  shortcut?.run(store, event);
  return shortcut !== undefined;
};

function withPath() {
  const store = new EditorStore();
  const zero: [number, number] = [0, 0];
  store.insertNode(createShape({ kind: 'path', paths: [{ vertices: [[0, 0], [50, 0], [100, 40]], inTangents: [zero, zero, zero], outTangents: [zero, zero, zero], closed: false }] }));
  return store;
}

describe('atajos de Edit Vertices', () => {
  it('Enter entra con un trazado seleccionado y vuelve a salir', () => {
    const store = withPath();
    expect(press(store, 'Enter')).toBe(true);
    expect(store.getState().vertexEdit).not.toBeNull();
    press(store, 'NumpadEnter');
    expect(store.getState().vertexEdit).toBeNull();
  });

  it('Esc sale del modo y no sube al padre; fuera del modo sigue siendo seleccionar el padre', () => {
    const store = withPath();
    const id = store.getState().selection[0];
    press(store, 'Enter');
    press(store, 'Escape');
    expect(store.getState().vertexEdit).toBeNull();
    expect(store.getState().selection).toEqual([id]);
    press(store, 'Escape');
    expect(store.getState().selection).toEqual([]);
  });

  it('Enter con otra cosa seleccionada avisa y no entra', () => {
    const store = new EditorStore();
    store.addShape({ kind: 'rectangle', width: 40, height: 40, cornerRadius: 0 }, {});
    press(store, 'Enter');
    expect(store.getState().vertexEdit).toBeNull();
    expect(store.getState().notice).not.toBeNull();
  });

  it('Supr borra vértices y, sin ninguno seleccionado, no borra el trazado', () => {
    const store = withPath();
    store.enterVertexEdit();
    deleteCurrentSelection(store);
    expect(store.getState().selection).toHaveLength(1);
    store.selectVertices([{ path: 0, index: 1 }]);
    deleteCurrentSelection(store);
    const shape = store.vertexEditShape!;
    expect(shape.geometry.kind === 'path' && shape.geometry.paths[0].vertices).toHaveLength(2);
  });

  it('en Animate, con keys seleccionadas en el Timeline, Supr borra las keys y no los vértices', () => {
    const store = withPath();
    store.enterVertexEdit();
    store.keyAllVertices();
    store.selectVertices([{ path: 0, index: 1 }]);
    const track = store.animation!.tracks[0];
    store.selectKeys([track.keyframes[0].id]);
    const tracks = store.animation!.tracks.length;
    deleteCurrentSelection(store);
    expect(store.animation!.tracks.length).toBe(tracks - 1);
    const shape = store.vertexEditShape!;
    expect(shape.geometry.kind === 'path' && shape.geometry.paths[0].vertices).toHaveLength(3);
    // Sin keys seleccionadas va a los vértices, y en Animate avisa de que se borran en Design.
    deleteCurrentSelection(store);
    expect(store.getState().notice?.text).toMatch(/Design/);
  });

  it('Shift+K pone key a los vértices', () => {
    const store = withPath();
    press(store, 'KeyK', { shiftKey: true });
    expect(store.getState().mode).toBe('animate');
    expect(store.animation?.tracks).toHaveLength(6);
  });
});
