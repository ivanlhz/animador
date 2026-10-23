import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { editorStore } from '../../store/useEditor';
import { ArtboardInspector } from './ArtboardInspector';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const win = window as unknown as { EyeDropper?: unknown };

describe('selector de color: cuentagotas nativo del navegador', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    editorStore.updateActiveArtboard((a) => (a.background = [0.1, 0.2, 0.3, 0.5]));
    act(() => root.render(<ArtboardInspector />));
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Color picker"]')!.click());
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    delete win.EyeDropper;
  });

  const eyedropper = () => document.querySelector<HTMLButtonElement>('button[aria-label="Screen eyedropper"]')!;

  it('aplica el color elegido al fondo, conserva el alfa y se deshace de una vez', async () => {
    win.EyeDropper = class {
      open = async () => ({ sRGBHex: '#ff0000' });
    };
    await act(async () => void 0);
    act(() => root.render(<ArtboardInspector />));
    expect(eyedropper().disabled).toBe(false);
    await act(async () => eyedropper().click());
    expect(editorStore.artboard.background).toEqual([1, 0, 0, 0.5]);
    act(() => editorStore.undo());
    expect(editorStore.artboard.background).toEqual([0.1, 0.2, 0.3, 0.5]);
  });

  it('cancelar no cambia el fondo ni crea un paso de deshacer', async () => {
    win.EyeDropper = class {
      open = async () => {
        throw new DOMException('cancelado', 'AbortError');
      };
    };
    act(() => root.render(<ArtboardInspector />));
    const before = editorStore.getState().history.past.length;
    await act(async () => eyedropper().click());
    expect(editorStore.artboard.background).toEqual([0.1, 0.2, 0.3, 0.5]);
    expect(editorStore.getState().history.past.length).toBe(before);
  });

  it('sin EyeDropper no hay botón nativo', () => {
    expect(eyedropper()).toBeNull();
  });

  it('el popover no se cierra mientras el selector nativo está abierto, ni con Esc, clic fuera o resize', async () => {
    let finish: (value: { sRGBHex: string }) => void = () => {};
    win.EyeDropper = class {
      open = () => new Promise<{ sRGBHex: string }>((resolve) => (finish = resolve));
    };
    act(() => root.render(<ArtboardInspector />));
    await act(async () => eyedropper().click());
    act(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
      window.dispatchEvent(new Event('resize'));
    });
    expect(document.querySelector('.cp')).not.toBeNull();
    await act(async () => finish({ sRGBHex: '#00ff00' }));
    expect(editorStore.artboard.background).toEqual([0, 1, 0, 0.5]);
  });
});
