import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { findNode } from '../../model/tree';
import { editorStore } from '../../store/useEditor';
import { Inspector } from './Inspector';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.innerHTML = '';
});

function setup(positions: [number, number][]) {
  editorStore.loadDocument(editorStore.getState().history.present);
  const ids = positions.map(([x, y]) => editorStore.addShape({ kind: 'rectangle', width: 40, height: 40, cornerRadius: 0 }, { x, y }));
  editorStore.setMode('design');
  editorStore.select(ids);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<Inspector />));
  const input = (row: string, index = 0) => {
    const r = [...host.querySelectorAll('.field-row')].find((el) => el.querySelector('.field-row__label')?.textContent === row)!;
    return r.querySelectorAll<HTMLInputElement>('input')[index];
  };
  const type = (el: HTMLInputElement, value: string) =>
    act(() => {
      el.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.blur();
    });
  const node = (id: string) => findNode(editorStore.artboard, id)!;
  return { host, ids, input, type, node, unmount: () => act(() => root.unmount()) };
}

describe('Inspector con varios elementos', () => {
  it('resume la selección y muestra Mixto donde los valores difieren y el valor donde coinciden', () => {
    const view = setup([[10, 50], [90, 50]]);
    expect(view.host.textContent).toContain('2 elementos seleccionados');
    expect(view.input('Position', 0).value).toBe('');
    expect(view.input('Position', 0).placeholder).toBe('Mixto');
    expect(view.input('Position', 1).value).toBe('50');
    expect(view.input('Scale', 0).value).toBe('100');
    view.unmount();
  });

  it('escribir un valor lo aplica a todos en una sola entrada de deshacer', () => {
    const view = setup([[10, 50], [90, 80]]);
    view.type(view.input('Position', 0), '200');
    expect(view.ids.map((id) => view.node(id).transform.x)).toEqual([200, 200]);
    expect(view.input('Position', 0).value).toBe('200');
    view.type(view.input('Scale', 0), '150');
    expect(view.ids.map((id) => view.node(id).transform.scaleX)).toEqual([1.5, 1.5]);
    editorStore.undo();
    expect(view.ids.map((id) => view.node(id).transform.scaleX)).toEqual([1, 1]);
    expect(view.ids.map((id) => view.node(id).transform.x)).toEqual([200, 200]);
    editorStore.undo();
    expect(view.ids.map((id) => view.node(id).transform.x)).toEqual([10, 90]);
    view.unmount();
  });

  it('dejar vacío un campo Mixto no cambia nada', () => {
    const view = setup([[10, 50], [90, 80]]);
    view.type(view.input('Position', 0), '');
    expect(view.ids.map((id) => view.node(id).transform.x)).toEqual([10, 90]);
    view.unmount();
  });

  it('en Animate crea una key en cada elemento', () => {
    const view = setup([[10, 50], [90, 80]]);
    editorStore.addAnimation();
    editorStore.setMode('animate');
    editorStore.setPlayhead(12);
    view.type(view.input('Opacity'), '40');
    const tracks = editorStore.animation!.tracks.filter((t) => t.property === 'opacity');
    expect(tracks.map((t) => t.nodeId).sort()).toEqual([...view.ids].sort());
    expect(tracks.every((t) => t.keyframes[0].frame === 12 && Math.abs((t.keyframes[0].value as number) - 0.4) < 1e-9)).toBe(true);
    view.unmount();
  });

  it('con grupos y formas mezclados solo salen las propiedades comunes (sin Fill ni Stroke)', () => {
    const view = setup([[10, 50], [90, 80]]);
    expect(view.host.textContent).toContain('Fill');
    act(() => editorStore.addEmptyGroup([300, 300]));
    const group = editorStore.getState().selection[0];
    act(() => editorStore.select([view.ids[0], group]));
    expect(view.host.textContent).not.toContain('Fill');
    expect(view.host.textContent).toContain('Transform');
    view.unmount();
  });
});
