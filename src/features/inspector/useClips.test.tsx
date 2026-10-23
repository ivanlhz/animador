// Lógica de la sección Clipping del Inspector (F79): añadir, elegir la forma, Invert, apagar y quitar, con deshacer.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createArtboard, createDocument, createShape, createText } from '../../model/factory';
import { findNode } from '../../model/tree';
import type { SceneNode } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import { useClips } from './useClips';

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

function load() {
  const document_ = createDocument();
  const artboard = document_.artboards[0] as ReturnType<typeof createArtboard>;
  const slab = createShape({ kind: 'rectangle', width: 100, height: 60, cornerRadius: 0 }, {}, 'Losa');
  const hole = createShape({ kind: 'ellipse', width: 40, height: 40 }, {}, 'Disco');
  const text = createText('Hola');
  artboard.children.push(slab, hole, text);
  editorStore.loadDocument(document_);
  return { slab, hole, text };
}

const current = (id: string): SceneNode => findNode(editorStore.artboard, id)!;

describe('useClips', () => {
  it('añadir crea un recorte sin forma, y elegir la forma, Invert y apagar lo editan', () => {
    const { slab, hole } = load();
    const hook = render(() => useClips(current(slab.id)));
    act(() => hook.current.add());
    const [clip] = current(slab.id).clips!;
    expect(clip).toMatchObject({ sourceId: null, invert: false });
    act(() => hook.current.setSource(clip.id, hole.id));
    act(() => hook.current.setInvert(clip.id, true));
    act(() => hook.current.setEnabled(clip.id, false));
    expect(current(slab.id).clips![0]).toMatchObject({ sourceId: hole.id, invert: true, enabled: false });
    act(() => hook.current.setEnabled(clip.id, true));
    expect(current(slab.id).clips![0].enabled).toBeUndefined();
  });

  it('cada cambio es un paso de deshacer', () => {
    const { slab, hole } = load();
    const hook = render(() => useClips(current(slab.id)));
    act(() => hook.current.add());
    const id = current(slab.id).clips![0].id;
    act(() => hook.current.setSource(id, hole.id));
    act(() => editorStore.undo());
    expect(current(slab.id).clips![0].sourceId).toBeNull();
    act(() => editorStore.undo());
    expect(current(slab.id).clips).toBeUndefined();
    act(() => editorStore.redo());
    expect(current(slab.id).clips).toHaveLength(1);
  });

  it('quitar el último recorte deja el nodo sin lista', () => {
    const { slab } = load();
    const hook = render(() => useClips(current(slab.id)));
    act(() => hook.current.add());
    act(() => hook.current.add());
    const [first] = current(slab.id).clips!;
    act(() => hook.current.remove(first.id));
    expect(current(slab.id).clips).toHaveLength(1);
    act(() => hook.current.remove(current(slab.id).clips![0].id));
    expect(current(slab.id).clips).toBeUndefined();
  });

  it('solo ofrece formas que no sean texto ni el propio nodo', () => {
    const { slab, hole, text } = load();
    const hook = render(() => useClips(current(slab.id)));
    expect(hook.current.canUseAsSource(hole.id)).toBe(true);
    expect(hook.current.canUseAsSource(slab.id)).toBe(false);
    expect(hook.current.canUseAsSource(text.id)).toBe(false);
  });

  it('borrar la forma que recorta quita el recorte, y deshacer lo devuelve', () => {
    const { slab, hole } = load();
    const hook = render(() => useClips(current(slab.id)));
    act(() => hook.current.add());
    act(() => hook.current.setSource(current(slab.id).clips![0].id, hole.id));
    act(() => {
      editorStore.select([hole.id]);
      editorStore.deleteSelection();
    });
    expect(current(slab.id).clips).toBeUndefined();
    act(() => editorStore.undo());
    expect(current(slab.id).clips![0].sourceId).toBe(hole.id);
  });

  it('el nombre de la forma sale del artboard', () => {
    const { slab, hole } = load();
    const hook = render(() => useClips(current(slab.id)));
    act(() => hook.current.add());
    act(() => hook.current.setSource(current(slab.id).clips![0].id, hole.id));
    expect(hook.current.sourceName(current(slab.id).clips![0])).toBe('Disco');
  });
});
