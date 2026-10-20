import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { findNode } from '../../model/tree';
import { editorStore } from '../../store/useEditor';
import { percentToScale, scaleToPercent } from '../../ui/units';
import { Inspector } from './Inspector';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('conversión factor <-> porcentaje', () => {
  it('100 % es el factor 1, 150 % es 1,5 y 50 % es 0,5', () => {
    expect(scaleToPercent(1)).toBe(100);
    expect(scaleToPercent(1.5)).toBe(150);
    expect(scaleToPercent(0.5)).toBe(50);
    expect(percentToScale(100)).toBe(1);
    expect(percentToScale(150)).toBe(1.5);
    expect(percentToScale(50)).toBe(0.5);
  });

  it('no arrastra ruido de coma flotante al ir y volver', () => {
    expect(scaleToPercent(1.1)).toBe(110);
    expect(scaleToPercent(0.07)).toBe(7);
    expect(percentToScale(scaleToPercent(1.1))).toBe(1.1);
  });
});

function mountInspector() {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<Inspector />));
  const scaleInputs = () => {
    const row = [...host.querySelectorAll('.field-row')].find((r) => r.querySelector('.field-row__label')?.textContent === 'Scale')!;
    return [...row.querySelectorAll<HTMLInputElement>('input')];
  };
  const type = (input: HTMLInputElement, value: string) =>
    act(() => {
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
    });
  return { host, scaleInputs, type, unmount: () => act(() => root.unmount()) };
}

describe('Scale del Inspector en porcentaje', () => {
  it('muestra el factor como % con sufijo y escribir 150 guarda el factor 1,5', () => {
    const id = editorStore.addShape({ kind: 'rectangle', width: 100, height: 50, cornerRadius: 0 }, { x: 0, y: 0 });
    editorStore.select([id]);
    editorStore.setMode('design');
    const view = mountInspector();
    const [x, y] = view.scaleInputs();
    expect(x.value).toBe('100');
    expect(y.value).toBe('100');
    expect(view.host.querySelectorAll('.number-field__suffix')).not.toHaveLength(0);
    expect(view.scaleInputs()[0].closest('.number-field')!.textContent).toContain('%');

    view.type(x, '150');
    expect(findNode(editorStore.artboard, id)!.transform.scaleX).toBe(1.5);
    expect(view.scaleInputs()[0].value).toBe('150');

    view.type(view.scaleInputs()[1], '50');
    expect(findNode(editorStore.artboard, id)!.transform.scaleY).toBe(0.5);
    view.unmount();
  });

  it('en Animate la key de escala guarda el factor, no el porcentaje', () => {
    const id = editorStore.addShape({ kind: 'rectangle', width: 100, height: 50, cornerRadius: 0 }, { x: 0, y: 0 });
    editorStore.select([id]);
    editorStore.addAnimation();
    editorStore.setMode('animate');
    editorStore.setPlayhead(10);
    const view = mountInspector();
    view.type(view.scaleInputs()[0], '110');
    const track = editorStore.animation!.tracks.find((t) => t.nodeId === id && t.property === 'scaleX')!;
    expect(track.keyframes[0].value).toBeCloseTo(1.1, 10);
    view.unmount();
  });
});
