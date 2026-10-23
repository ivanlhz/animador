import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editorStore } from '../../store/useEditor';
import { useNumberScrub, type NumberScrubApi, type NumberScrubOptions } from './useNumberScrub';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let api: NumberScrubApi;
let input: HTMLInputElement;
const calls: [number, boolean][] = [];

type Props = Partial<Omit<NumberScrubOptions, 'inputRef' | 'fieldRef' | 'onChange'>>;
let cover: HTMLElement;

function mount(props: Props = {}) {
  function Probe() {
    const ref = useRef<HTMLInputElement>(null);
    const field = useRef<HTMLLabelElement>(null);
    api = useNumberScrub({ value: 10, step: 1, decimals: 1, ...props, inputRef: ref, fieldRef: field, onChange: (value, transient) => calls.push([value, transient]) });
    return (
      <label ref={field}>
        <input ref={ref} />
        <div className="cover" />
      </label>
    );
  }
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<Probe />));
  input = host.querySelector('input')!;
  cover = host.querySelector('.cover')!;
}

const press = (init: Partial<PointerEvent & { button: number }> = {}) =>
  ({ button: 0, clientX: 100, shiftKey: false, ctrlKey: false, pointerType: 'mouse', preventDefault: vi.fn(), currentTarget: document.createElement('span'), ...init }) as unknown as ReactPointerEvent<HTMLElement>;
const move = (clientX: number, init: MouseEventInit & { movementX?: number } = {}) => {
  const { movementX, ...rest } = init;
  const event = new MouseEvent('pointermove', { clientX, ...rest });
  if (movementX !== undefined) Object.defineProperty(event, 'movementX', { value: movementX });
  act(() => void window.dispatchEvent(event));
};
const release = () => act(() => void window.dispatchEvent(new MouseEvent('pointerup')));
const lastValue = () => calls[calls.length - 1]?.[0];

let begin: ReturnType<typeof vi.spyOn>;
let end: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  calls.length = 0;
  begin = vi.spyOn(editorStore, 'beginTransaction');
  end = vi.spyOn(editorStore, 'endTransaction');
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('scrub con el ratón', () => {
  it('cambia el valor en step cada 2 píxeles, transient mientras dura', () => {
    mount();
    act(() => api.startScrub(press()));
    move(110);
    expect(calls).toEqual([[15, true]]);
    move(104);
    expect(lastValue()).toBe(12);
    expect(calls.every(([, transient]) => transient)).toBe(true);
    release();
  });

  it('al soltar confirma el valor final sin transient y cierra la transacción una sola vez', () => {
    mount();
    act(() => api.startScrub(press()));
    move(120);
    move(130);
    release();
    expect(calls[calls.length - 1]).toEqual([25, false]);
    expect(begin).toHaveBeenCalledTimes(1);
    expect(end).toHaveBeenCalledTimes(1);
    move(200);
    expect(calls[calls.length - 1]).toEqual([25, false]);
  });

  it('un clic sin mover no cambia nada ni confirma', () => {
    mount();
    act(() => api.startScrub(press()));
    release();
    expect(calls).toEqual([]);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('Shift multiplica por 10 y Ctrl por 0,1', () => {
    mount();
    act(() => api.startScrub(press()));
    move(102, { shiftKey: true });
    expect(lastValue()).toBe(20);
    move(104, { ctrlKey: true });
    expect(lastValue()).toBe(20.1);
    release();
  });

  it('Shift y Ctrl a la vez se anulan', () => {
    mount();
    act(() => api.startScrub(press()));
    move(102, { shiftKey: true, ctrlKey: true });
    expect(lastValue()).toBe(11);
    release();
  });

  it('respeta min y max', () => {
    mount({ min: 8, max: 12 });
    act(() => api.startScrub(press()));
    move(-100);
    expect(lastValue()).toBe(8);
    move(400);
    expect(lastValue()).toBe(12);
    release();
  });

  it('los movimientos de 1 px se acumulan', () => {
    mount();
    act(() => api.startScrub(press({ clientX: 0 } as never)));
    for (let x = 1; x <= 6; x++) move(x);
    expect(lastValue()).toBe(13);
    release();
  });

  it('en un campo entero redondea y Ctrl no baja de 1', () => {
    mount({ value: 7, decimals: 0 });
    act(() => api.startScrub(press()));
    move(102, { ctrlKey: true });
    expect(lastValue()).toBe(8);
    release();
  });

  it('con pointer lock usa movementX, no la posición', () => {
    mount();
    const target = document.createElement('span');
    target.requestPointerLock = vi.fn();
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => target });
    act(() => api.startScrub(press({ currentTarget: target } as never)));
    expect(target.requestPointerLock).not.toHaveBeenCalled();
    move(100, { movementX: 8 });
    expect(target.requestPointerLock).toHaveBeenCalledTimes(1);
    expect(lastValue()).toBe(14);
    release();
    delete (document as { pointerLockElement?: unknown }).pointerLockElement;
  });

  it('un clic sin mover no pide pointer lock, enfoca el input y no cambia nada', () => {
    mount();
    const target = document.createElement('span');
    target.requestPointerLock = vi.fn();
    act(() => api.startScrub(press({ currentTarget: target } as never)));
    move(101);
    release();
    expect(target.requestPointerLock).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input);
    expect(calls).toEqual([]);
  });

  it('tras arrastrar no enfoca el input', () => {
    mount();
    act(() => api.startScrub(press()));
    move(110);
    release();
    expect(document.activeElement).not.toBe(input);
  });

  it('desactivado no hace nada', () => {
    mount({ disabled: true });
    act(() => api.startScrub(press()));
    move(200);
    expect(calls).toEqual([]);
    expect(begin).not.toHaveBeenCalled();
  });

  it('solo responde al botón principal', () => {
    mount();
    act(() => api.startScrub(press({ button: 2 })));
    move(200);
    expect(calls).toEqual([]);
  });

  it('desmontar a mitad de arrastre cierra la transacción', () => {
    mount();
    act(() => api.startScrub(press()));
    move(110);
    act(() => root!.unmount());
    root = null;
    expect(end).toHaveBeenCalledTimes(1);
  });
});

describe('steppers', () => {
  it('un clic corto da un paso y es una transacción', () => {
    mount();
    act(() => api.startHold(1, press()));
    release();
    expect(calls).toEqual([[11, true], [11, false]]);
    expect(begin).toHaveBeenCalledTimes(1);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('hacia abajo resta y con Shift salta de 10 en 10', () => {
    mount();
    act(() => api.startHold(-1, press({ shiftKey: true })));
    release();
    expect(lastValue()).toBe(0);
  });

  it('mantener pulsado repite con aceleración y todo es un solo paso de deshacer', () => {
    vi.useFakeTimers();
    mount();
    act(() => api.startHold(1, press()));
    expect(lastValue()).toBe(11);
    act(() => void vi.advanceTimersByTime(399));
    expect(lastValue()).toBe(11);
    act(() => void vi.advanceTimersByTime(1));
    expect(lastValue()).toBe(12);
    act(() => void vi.advanceTimersByTime(4000));
    const held = lastValue()!;
    expect(held).toBeGreaterThan(40);
    release();
    expect(calls[calls.length - 1]).toEqual([held, false]);
    expect(begin).toHaveBeenCalledTimes(1);
    expect(end).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(1000));
    expect(lastValue()).toBe(held);
  });

  it('se detiene en el límite', () => {
    vi.useFakeTimers();
    mount({ max: 13 });
    act(() => api.startHold(1, press()));
    act(() => void vi.advanceTimersByTime(3000));
    expect(lastValue()).toBe(13);
    release();
  });
});

describe('teclado', () => {
  const key = (name: string, init: Partial<KeyboardEvent> = {}) => {
    const event = { key: name, shiftKey: false, ctrlKey: false, preventDefault: vi.fn(), ...init } as unknown as KeyboardEvent<HTMLInputElement>;
    act(() => api.onKeyDown(event));
    return event;
  };

  it('flecha arriba y abajo cambian un paso, confirmando', () => {
    mount();
    const event = key('ArrowUp');
    expect(event.preventDefault).toHaveBeenCalled();
    expect(calls).toEqual([[11, false]]);
    key('ArrowDown');
    expect(lastValue()).toBe(9);
  });

  it('Shift x10 y Ctrl x0,1', () => {
    mount();
    key('ArrowUp', { shiftKey: true });
    expect(lastValue()).toBe(20);
    key('ArrowUp', { ctrlKey: true });
    expect(lastValue()).toBe(10.1);
  });

  it('otras teclas no hacen nada', () => {
    mount();
    const event = key('a');
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });
});

describe('rueda', () => {
  const wheel = (deltaY: number, init: WheelEventInit = {}) => {
    const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true, ...init });
    act(() => void input.dispatchEvent(event));
    return event;
  };

  it('sin foco no toca el valor ni bloquea el scroll', () => {
    mount();
    const event = wheel(-100);
    expect(calls).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });

  it('con foco una muesca hacia arriba suma y bloquea el scroll del panel', () => {
    mount();
    input.focus();
    const event = wheel(-100);
    expect(event.defaultPrevented).toBe(true);
    expect(lastValue()).toBe(11);
    wheel(100);
    expect(lastValue()).toBe(10);
  });

  it('con un stepper (o cualquier cosa del campo) encima del input la rueda sigue funcionando', () => {
    mount();
    input.focus();
    const event = new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true });
    act(() => void cover.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    expect(lastValue()).toBe(11);
  });

  it('una muesca da un paso a escala 1, 1,5 y 2 (deltaY 100, 67 y 50)', () => {
    mount();
    input.focus();
    for (const delta of [-100, -67, -50]) {
      calls.length = 0;
      wheel(delta);
      expect(lastValue()).toBe(11);
      act(() => void input.blur());
      input.focus();
    }
  });

  it('en deltaMode de línea cada evento es un paso', () => {
    mount();
    input.focus();
    wheel(-3, { deltaMode: 1 });
    expect(lastValue()).toBe(11);
  });

  it('Shift x10', () => {
    mount();
    input.focus();
    wheel(-100, { shiftKey: true });
    expect(lastValue()).toBe(20);
  });

  it('un gesto de rueda es una transacción que se cierra al quedar quieta', () => {
    vi.useFakeTimers();
    mount();
    input.focus();
    wheel(-100);
    wheel(-100);
    wheel(-100);
    expect(begin).toHaveBeenCalledTimes(1);
    expect(end).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(500));
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('desactivado no responde', () => {
    mount({ disabled: true });
    input.focus();
    const event = wheel(-100);
    expect(calls).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });
});
