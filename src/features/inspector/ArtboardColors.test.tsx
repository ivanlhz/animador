// Sección Colors del artboard (F83): lo que se pinta y que sus botones llamen al store.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDocument, createGroup, createShape } from '../../model/factory';
import { createStrokePaint } from '../../model/paints';
import type { Rgba, ShapeNode } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import { ArtboardColors, SelectedColors } from './ArtboardColors';

import { fillOf } from '../../model/testing/paintsTestkit';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  const doc = createDocument();
  const artboard = doc.artboards[0];
  artboard.background = [1, 1, 1, 1];
  const a = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {}, 'a');
  const b = createShape({ kind: 'ellipse', width: 10, height: 10 }, {}, 'b');
  fillOf(a).paint = { kind: 'solid', color: [1, 0, 0, 1] };
  fillOf(b).paint = { kind: 'solid', color: [1, 0, 0, 1] };
  b.paints.push(createStrokePaint([1, 0, 0, 0.5], 2, true));
  artboard.children.push(a, b);
  editorStore.loadDocument(doc);
  root = createRoot(host);
  act(() => root!.render(<ArtboardColors />));
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

const rows = () => [...host.querySelectorAll<HTMLElement>('.artboard-colors__row')];

describe('ArtboardColors', () => {
  it('pinta una fila por color: muestra, HEX, alfa si no es 100 % y recuento, de más a menos usos', () => {
    expect(rows().map((r) => r.textContent)).toEqual(['#FF00002 usos', '#FFFFFF1 uso', '#FF000050 %1 uso']);
  });

  it('las filas llevan un botón de seleccionar y una muestra que abre el selector de color', () => {
    const first = rows()[0];
    const swatch = first.querySelector<HTMLButtonElement>('.swatch')!;
    expect(swatch.getAttribute('aria-label')).toBe('Cambiar el color #FF0000');
    act(() => swatch.click());
    expect(document.querySelector('[role="dialog"][aria-label="Color picker"]')).not.toBeNull();
    act(() => swatch.click());
    expect(document.querySelector('[role="dialog"][aria-label="Color picker"]')).toBeNull();
  });

  it('el botón de seleccionar selecciona las formas del color', () => {
    const select = rows()[2].querySelector<HTMLButtonElement>('.icon-btn')!;
    act(() => select.click());
    expect(editorStore.getState().selection).toHaveLength(1);
    expect(editorStore.getState().selection[0]).toBe(editorStore.artboard.children[1].id);
  });

  it('el aviso de que no crea keys está en el título de la sección', () => {
    expect(host.querySelector('.section-title')!.getAttribute('title')).toContain('no crea keys nuevas');
  });

  it('muestra la fila con el color de verdad (sin mezclar el alfa en el HEX)', () => {
    const color: Rgba = [1, 0, 0, 0.5];
    const swatchColor = rows()[2].querySelector<HTMLElement>('.swatch span')!.style.backgroundColor;
    expect(swatchColor).toBe(`rgba(255, 0, 0, ${color[3]})`);
  });
});

describe('SelectedColors (F84)', () => {
  function mount() {
    act(() => root!.render(<SelectedColors />));
  }
  const inGroup = () => {
    const group = createGroup([createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {}, 'dentro')]);
    fillOf((group.children[0] as ShapeNode)).paint = { kind: 'solid', color: [0, 0, 1, 1] };
    editorStore.updateActiveArtboard((board) => board.children.push(group));
    return group;
  };

  it('no sale sin selección ni con una sola forma', () => {
    mount();
    expect(host.querySelector('section')).toBeNull();
    act(() => editorStore.select([editorStore.artboard.children[0].id]));
    expect(host.querySelector('section')).toBeNull();
  });

  it('con un grupo seleccionado sale como Selected Colors y lista solo los colores del grupo', () => {
    const group = inGroup();
    act(() => editorStore.select([group.id]));
    mount();
    expect(host.querySelector('.section-title')!.textContent).toBe('Selected Colors');
    expect(rows().map((r) => r.textContent)).toEqual(['#0000FF1 uso']);
    expect(host.querySelector('.section-title')!.getAttribute('title')).toContain('no crea keys nuevas');
  });

  it('con varios elementos seleccionados lista los colores de esos elementos', () => {
    const [a, b] = editorStore.artboard.children;
    act(() => editorStore.select([a.id, b.id]));
    mount();
    expect(rows().map((r) => r.textContent)).toEqual(['#FF00002 usos', '#FF000050 %1 uso']);
  });
});
