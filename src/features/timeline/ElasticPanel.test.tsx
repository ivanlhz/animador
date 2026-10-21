import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseProject, serializeProject } from '../../persistence/projectFile';
import { EditorStore } from '../../store/editorStore';
import { editorStore } from '../../store/useEditor';
import { SHORTCUTS } from '../../ui/shortcuts';
import { InterpolationPanel } from './InterpolationPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function withKeys(store: EditorStore) {
  const id = store.addShape({ kind: 'rectangle', width: 40, height: 40, cornerRadius: 0 }, { x: 10, y: 10 });
  store.addAnimation();
  store.setMode('animate');
  store.setPlayhead(0);
  store.setProperty(id, 'x', 0);
  store.setPlayhead(30);
  store.setProperty(id, 'x', 100);
  const keys = store.animation!.tracks[0].keyframes;
  store.selectKeys(keys.map((k) => k.id));
  return keys;
}

describe('Elastic en el editor de interpolación', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
  });

  it('F10 pone Elastic (Ease Out, amplitud 1, periodo 0,5) en las keys seleccionadas', () => {
    const store = new EditorStore();
    const keys = withKeys(store);
    const event = new KeyboardEvent('keydown', { code: 'F10' });
    SHORTCUTS.find((s) => s.match(event))!.run(store, event);
    expect(store.animation!.tracks[0].keyframes.map((k) => k.interpolation)).toEqual(keys.map(() => ({ type: 'elastic', amplitude: 1, period: 0.5, easing: 'easeOut' })));
  });

  it('el panel enseña la curva y edita Amplitude, Period y el modo', () => {
    withKeys(editorStore);
    const animation = editorStore.animation!;
    act(() => root.render(<InterpolationPanel animation={animation} />));
    const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === label)!;
    act(() => button('Elastic').click());
    expect(editorStore.animation!.tracks[0].keyframes[0].interpolation).toMatchObject({ type: 'elastic', easing: 'easeOut' });
    act(() => root.render(<InterpolationPanel animation={editorStore.animation!} />));
    expect(host.querySelector('svg[aria-label="Curva Elastic"] polyline')).not.toBeNull();
    act(() => button('Ease In Out').click());
    expect(editorStore.animation!.tracks[0].keyframes[0].interpolation).toMatchObject({ easing: 'easeInOut' });
    act(() => root.render(<InterpolationPanel animation={editorStore.animation!} />));
    const amplitude = host.querySelector<HTMLInputElement>('label[title^="Amplitude"] input')!;
    const type = (input: HTMLInputElement, value: string) =>
      act(() => {
        input.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.blur();
      });
    type(amplitude, '2');
    act(() => root.render(<InterpolationPanel animation={editorStore.animation!} />));
    type(host.querySelector<HTMLInputElement>('label[title^="Period"] input')!, '0.3');
    expect(editorStore.animation!.tracks[0].keyframes[0].interpolation).toEqual({ type: 'elastic', amplitude: 2, period: 0.3, easing: 'easeInOut' });
  });

  it('se guarda y se vuelve a leer; un Elastic con valores que no son números se rechaza', () => {
    const store = new EditorStore();
    withKeys(store);
    store.setInterpolation({ type: 'elastic', amplitude: 1.2, period: 0.4, easing: 'easeIn' });
    const text = serializeProject(store.document);
    expect(parseProject(text).artboards[0].animations[0].tracks[0].keyframes[0].interpolation).toEqual({ type: 'elastic', amplitude: 1.2, period: 0.4, easing: 'easeIn' });
    expect(() => parseProject(text.replace('"amplitude": 1.2', '"amplitude": "mucho"'))).toThrow(/Elastic/);
    expect(() => parseProject(text.replace('"easeIn"', '"easeSideways"'))).toThrow(/Elastic/);
  });
});
