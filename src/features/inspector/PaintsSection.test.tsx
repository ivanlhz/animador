// Fills and Strokes del Inspector (F85 fase D): la lista, el «+», Supr, el popover de opciones y los efectos.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDocument, createShape } from '../../model/factory';
import { findNode } from '../../model/tree';
import type { ShapeNode } from '../../model/types';
import { editorStore, useDisplayedArtboard } from '../../store/useEditor';
import { PaintsSection } from './PaintsSection';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement;
let shapeId = '';

function Live() {
  const shape = findNode(useDisplayedArtboard(), shapeId) as ShapeNode;
  return <PaintsSection shape={shape} />;
}

const current = () => findNode(editorStore.artboard, shapeId) as ShapeNode;
const rows = () => [...host.querySelectorAll<HTMLElement>('.paint-row')];
const rowNames = () => rows().map((row) => row.getAttribute('aria-label'));
const click = (element: Element | null) => act(() => (element as HTMLElement).click());
const popover = () => document.querySelector<HTMLElement>('.paint-options');
const byLabel = (scope: ParentNode, label: string) => scope.querySelector<HTMLElement>(`[aria-label="${label}"]`);
const press = (element: HTMLElement, init: KeyboardEventInit) => act(() => void element.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })));

beforeEach(() => {
  const doc = createDocument();
  const shape = createShape({ kind: 'rectangle', width: 100, height: 60, cornerRadius: 0 }, {}, 'Caja');
  doc.artboards[0].children.push(shape);
  shapeId = shape.id;
  editorStore.loadDocument(doc);
  editorStore.select([shapeId]);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Live />));
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
  document.querySelectorAll('.paint-options').forEach((element) => element.remove());
});

function addPaint(kind: 'Fill' | 'Stroke') {
  click(byLabel(host, 'Add'));
  click([...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent?.startsWith(kind)) ?? null);
}

describe('lista Fills and Strokes', () => {
  it('una forma nueva enseña solo su Fill y el + añade un Stroke que queda arriba', () => {
    expect(rowNames()).toEqual(['Fill']);
    addPaint('Stroke');
    expect(rowNames()).toEqual(['Stroke', 'Fill']);
    expect(current().paints.map((paint) => paint.kind)).toEqual(['fill', 'stroke']);
    addPaint('Stroke');
    expect(rowNames()).toEqual(['Stroke 2', 'Stroke', 'Fill']);
  });

  it('cada fila tiene opciones, muestra, HEX y ojo; solo el Stroke tiene grosor', () => {
    addPaint('Stroke');
    const [stroke, fill] = rows();
    for (const row of [stroke, fill]) {
      expect(row.querySelector('.paint-row__options')).not.toBeNull();
      expect(row.querySelector('.swatch')).not.toBeNull();
      expect(row.querySelector('.paint-row__hex')).not.toBeNull();
      expect(row.querySelector('.paint-row__eye')).not.toBeNull();
    }
    expect(stroke.querySelector('.number-field')).not.toBeNull();
    expect(fill.querySelector('.number-field')).toBeNull();
  });

  it('el ojo apaga y enciende la pintura', () => {
    click(byLabel(host, 'Visible Fill'));
    expect(current().paints[0].enabled).toBe(false);
    expect(byLabel(host, 'Visible Fill')!.getAttribute('aria-pressed')).toBe('false');
    click(byLabel(host, 'Visible Fill'));
    expect(current().paints[0].enabled).toBe(true);
  });

  it('Supr con la fila enfocada la elimina sin tocar la capa, y Ctrl+Z la devuelve', () => {
    addPaint('Stroke');
    const strokeRow = rows()[0];
    const reached: string[] = [];
    const spy = (event: KeyboardEvent) => reached.push(event.code);
    window.addEventListener('keydown', spy);
    press(strokeRow, { code: 'Delete', key: 'Delete' });
    window.removeEventListener('keydown', spy);
    expect(reached).toEqual([]);
    expect(rowNames()).toEqual(['Fill']);
    expect(findNode(editorStore.artboard, shapeId)).not.toBeNull();
    act(() => editorStore.undo());
    expect(rowNames()).toEqual(['Stroke', 'Fill']);
  });

  it('Alt con las flechas sube y baja la pintura en pantalla', () => {
    addPaint('Stroke');
    press(rows()[1], { code: 'ArrowUp', altKey: true });
    expect(rowNames()).toEqual(['Fill', 'Stroke']);
    press(rows()[0], { code: 'ArrowDown', altKey: true });
    expect(rowNames()).toEqual(['Stroke', 'Fill']);
  });

  it('escribir un HEX cambia el color de la pintura y conserva el alfa', () => {
    const hex = rows()[0].querySelector<HTMLInputElement>('.paint-row__hex')!;
    act(() => hex.focus());
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(hex, '#FF0000');
      hex.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => hex.blur());
    expect(current().paints[0].paint).toEqual({ kind: 'solid', color: [1, 0, 0, 1] });
  });
});

describe('popover de opciones', () => {
  it('un Stroke ofrece nombre, Apply transform, cap, join y efectos Trim y Dash; Esc lo cierra', () => {
    addPaint('Stroke');
    click(byLabel(rows()[0], 'Stroke Options'));
    const box = popover()!;
    expect(box.getAttribute('aria-label')).toBe('Stroke Options');
    expect(byLabel(box, 'Name')).not.toBeNull();
    expect(byLabel(box, 'Apply transform')).not.toBeNull();
    expect(byLabel(box, 'Cap Butt')).not.toBeNull();
    expect(byLabel(box, 'Join Miter')).not.toBeNull();
    expect([...box.querySelectorAll('.paint-effects__head button')].map((button) => button.textContent?.trim())).toEqual(['Trim', 'Dash']);
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true })));
    expect(popover()).toBeNull();
  });

  it('un Fill solo ofrece nombre y Trim', () => {
    click(byLabel(rows()[0], 'Fill Options'));
    const box = popover()!;
    expect(byLabel(box, 'Apply transform')).toBeNull();
    expect(byLabel(box, 'Cap Round')).toBeNull();
    expect([...box.querySelectorAll('.paint-effects__head button')].map((button) => button.textContent?.trim())).toEqual(['Trim']);
  });

  it('cap, join y Apply transform se escriben en la pintura', () => {
    addPaint('Stroke');
    click(byLabel(rows()[0], 'Stroke Options'));
    click(byLabel(popover()!, 'Cap Square'));
    click(byLabel(popover()!, 'Join Bevel'));
    click(byLabel(popover()!, 'Apply transform'));
    expect(current().paints[1]).toMatchObject({ cap: 'square', join: 'bevel', transformAffectsStroke: false });
  });

  it('añade Trim y Dash, los reordena y los quita', () => {
    addPaint('Stroke');
    click(byLabel(rows()[0], 'Stroke Options'));
    const buttons = () => [...popover()!.querySelectorAll<HTMLElement>('.paint-effects__head button')];
    click(buttons()[0]);
    click(buttons()[1]);
    expect(current().paints[1].effects.map((effect) => effect.kind)).toEqual(['trim', 'dash']);
    click(byLabel(popover()!, 'Subir efecto 2'));
    expect(current().paints[1].effects.map((effect) => effect.kind)).toEqual(['dash', 'trim']);
    click(byLabel(popover()!, 'Quitar efecto 1'));
    expect(current().paints[1].effects.map((effect) => effect.kind)).toEqual(['trim']);
  });

  it('el Dash admite varias parejas y cada longitud cambia de px a %', () => {
    addPaint('Stroke');
    click(byLabel(rows()[0], 'Stroke Options'));
    click([...popover()!.querySelectorAll<HTMLElement>('.paint-effects__head button')][1]);
    click([...popover()!.querySelectorAll<HTMLElement>('.btn')].find((button) => button.textContent?.includes('Tramo')) ?? null);
    const dash = () => current().paints[1].effects[0] as Extract<ShapeNode['paints'][number]['effects'][number], { kind: 'dash' }>;
    expect(dash().dashes).toHaveLength(4);
    click(byLabel(popover()!, 'Dash 2: px'));
    expect(dash().dashes[2]).toEqual({ length: 0.1, isPercentage: true });
    click(byLabel(popover()!, 'Dash offset: px'));
    expect(dash().offsetIsPercentage).toBe(true);
    click(byLabel(popover()!, 'Quitar tramo 2'));
    expect(dash().dashes).toHaveLength(2);
  });

  it('Eliminar quita la pintura y cierra el popover', () => {
    addPaint('Stroke');
    click(byLabel(rows()[0], 'Stroke Options'));
    click([...popover()!.querySelectorAll<HTMLElement>('.paint-options__remove')][0]);
    expect(rowNames()).toEqual(['Fill']);
    expect(popover()).toBeNull();
  });
});

describe('keys en Animate', () => {
  it('color, grosor y parámetros de efecto tienen rombo de key', () => {
    addPaint('Stroke');
    click(byLabel(rows()[0], 'Stroke Options'));
    click([...popover()!.querySelectorAll<HTMLElement>('.paint-effects__head button')][0]);
    click(byLabel(rows()[0], 'Key Stroke color'));
    click(byLabel(rows()[0], 'Key Stroke width'));
    click(byLabel(popover()!, 'Key Trim Start'));
    const properties = editorStore.animation!.tracks.map((track) => track.property.split(':').slice(2).join(':'));
    expect(properties.filter((property) => property === 'color' || property === 'width')).toHaveLength(2);
    expect(properties.some((property) => property.endsWith(':trimStart'))).toBe(true);
    expect(editorStore.getState().mode).toBe('animate');
  });
});
