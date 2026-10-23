import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Rgba } from '../../model/types';
import { useEyeDropper, type EyeDropperApi } from './useEyeDropper';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Win = { EyeDropper?: unknown };
const win = window as unknown as Win;

let root: Root | null = null;
let api: EyeDropperApi;

function mount(current: Rgba, onPick: (color: Rgba) => void) {
  function Probe() {
    api = useEyeDropper(current, onPick);
    return null;
  }
  const host = document.createElement('div');
  root = createRoot(host);
  act(() => root!.render(<Probe />));
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  delete win.EyeDropper;
});

describe('useEyeDropper', () => {
  it('sin window.EyeDropper no es compatible y pick no hace nada', async () => {
    const onPick = vi.fn();
    mount([0, 0, 0, 1], onPick);
    expect(api.supported).toBe(false);
    await act(async () => api.pick());
    expect(onPick).not.toHaveBeenCalled();
  });

  it('éxito: entrega el color elegido conservando el alfa actual', async () => {
    win.EyeDropper = class {
      open = async () => ({ sRGBHex: '#ff8000' });
    };
    const onPick = vi.fn();
    mount([0.1, 0.2, 0.3, 0.4], onPick);
    expect(api.supported).toBe(true);
    await act(async () => api.pick());
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick.mock.calls[0][0]).toEqual([1, 128 / 255, 0, 0.4]);
    expect(api.picking).toBe(false);
  });

  it('cancelación (Esc): no cambia nada', async () => {
    win.EyeDropper = class {
      open = async () => {
        throw new DOMException('cancelado', 'AbortError');
      };
    };
    const onPick = vi.fn();
    mount([0, 0, 0, 1], onPick);
    await act(async () => api.pick());
    expect(onPick).not.toHaveBeenCalled();
    expect(api.picking).toBe(false);
  });

  it('un resultado que no es HEX válido se ignora', async () => {
    win.EyeDropper = class {
      open = async () => ({ sRGBHex: 'rojo' });
    };
    const onPick = vi.fn();
    mount([0, 0, 0, 1], onPick);
    await act(async () => api.pick());
    expect(onPick).not.toHaveBeenCalled();
  });

  it('picking es true mientras el selector está abierto y no se abren dos a la vez', async () => {
    let finish: (value: { sRGBHex: string }) => void = () => {};
    const open = vi.fn(() => new Promise<{ sRGBHex: string }>((resolve) => (finish = resolve)));
    win.EyeDropper = class {
      open = open;
    };
    const onPick = vi.fn();
    mount([0, 0, 0, 1], onPick);
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = api.pick();
      void api.pick();
    });
    expect(api.picking).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish({ sRGBHex: '#000000' });
      await first;
    });
    expect(api.picking).toBe(false);
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it('al desmontar con el selector abierto se aborta y no se entrega nada', async () => {
    let signal: AbortSignal | undefined;
    let finish: (value: { sRGBHex: string }) => void = () => {};
    win.EyeDropper = class {
      open = (options?: { signal?: AbortSignal }) => {
        signal = options?.signal;
        return new Promise<{ sRGBHex: string }>((resolve) => (finish = resolve));
      };
    };
    const onPick = vi.fn();
    mount([0, 0, 0, 1], onPick);
    act(() => void api.pick());
    act(() => root!.unmount());
    root = null;
    expect(signal?.aborted).toBe(true);
    await act(async () => finish({ sRGBHex: '#ffffff' }));
    expect(onPick).not.toHaveBeenCalled();
  });
});
