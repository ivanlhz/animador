import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PixelSource } from '../../ui/loupe';
import { useColorLoupe, type ColorLoupeApi } from './useColorLoupe';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** 40x20 píxeles a 1:1 desde (0, 0): la mitad izquierda roja y la derecha azul. */
const source: PixelSource = (() => {
  const data = new Uint8ClampedArray(40 * 20 * 4);
  for (let y = 0; y < 20; y++) for (let x = 0; x < 40; x++) data.set(x < 20 ? [255, 0, 0, 255] : [0, 0, 255, 255], (y * 40 + x) * 4);
  return { image: { width: 40, height: 20, data }, rect: { left: 0, top: 0, width: 40, height: 20 } };
})();

let root: Root | null = null;
let api: ColorLoupeApi;

function mount(loadSources: () => Promise<PixelSource[]>, onPick: (color: [number, number, number]) => void, onUnavailable: (reason: string) => void = vi.fn()) {
  function Probe() {
    api = useColorLoupe(loadSources, onPick, onUnavailable);
    return null;
  }
  root = createRoot(document.createElement('div'));
  act(() => root!.render(<Probe />));
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

const move = (x: number, y: number) => act(() => void window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y })));
const click = (x: number, y: number) => act(() => void window.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y, bubbles: true, cancelable: true })));
const open = () => act(async () => api.start({ x: 5, y: 5 }));

describe('useColorLoupe', () => {
  it('al abrir calcula la lupa en el punto del gesto', async () => {
    mount(async () => [source], vi.fn());
    await open();
    expect(api.picking).toBe(true);
    expect(api.lens?.hex).toBe('#FF0000');
  });

  it('sigue al ratón: la lupa cambia con el píxel bajo el puntero', async () => {
    mount(async () => [source], vi.fn());
    await open();
    move(30, 10);
    expect(api.lens?.hex).toBe('#0000FF');
    expect(api.point).toEqual({ x: 30, y: 10 });
  });

  it('el clic entrega el color en 0..1 y cierra la lupa', async () => {
    const onPick = vi.fn();
    mount(async () => [source], onPick);
    await open();
    click(30, 10);
    expect(onPick).toHaveBeenCalledExactlyOnceWith([0, 0, 1]);
    expect(api.picking).toBe(false);
  });

  it('Esc cancela sin entregar nada', async () => {
    const onPick = vi.fn();
    mount(async () => [source], onPick);
    await open();
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true })));
    expect(api.picking).toBe(false);
    click(30, 10);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('un clic donde no hay color (fuera de la imagen) no coge nada y sigue abierta', async () => {
    const onPick = vi.fn();
    mount(async () => [source], onPick);
    await open();
    click(300, 300);
    expect(onPick).not.toHaveBeenCalled();
    expect(api.picking).toBe(true);
  });

  it('perder el foco o cambiar el tamaño de la ventana cancela', async () => {
    mount(async () => [source], vi.fn());
    await open();
    act(() => void window.dispatchEvent(new Event('blur')));
    expect(api.picking).toBe(false);
    await open();
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(api.picking).toBe(false);
  });

  it('sin imagen no se abre y avisa del motivo', async () => {
    const unavailable = vi.fn();
    mount(async () => [], vi.fn(), unavailable);
    await open();
    expect(api.picking).toBe(false);
    expect(unavailable).toHaveBeenCalledExactlyOnceWith('No hay de dónde tomar los píxeles');
  });

  it('si cargar la imagen falla no se abre, no revienta y avisa con el motivo del error cada vez', async () => {
    const unavailable = vi.fn();
    mount(async () => Promise.reject(new Error('sin captura')), vi.fn(), unavailable);
    await open();
    expect(api.picking).toBe(false);
    await open();
    expect(api.picking).toBe(false);
    expect(unavailable).toHaveBeenCalledTimes(2);
    expect(unavailable).toHaveBeenLastCalledWith('sin captura');
  });

  it('un segundo start con la lupa abierta no recarga la imagen', async () => {
    const load = vi.fn(async () => [source]);
    mount(load, vi.fn());
    await open();
    await open();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('desmontar con la lupa abierta quita los escuchadores', async () => {
    const onPick = vi.fn();
    mount(async () => [source], onPick);
    await open();
    act(() => root!.unmount());
    root = null;
    click(30, 10);
    expect(onPick).not.toHaveBeenCalled();
  });
});
