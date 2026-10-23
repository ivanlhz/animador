import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FieldRow, NumberField } from './fields';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let inputWidth = 176;

/** jsdom no mide: el ResizeObserver de mentira informa del ancho que fije cada prueba. */
class FakeResizeObserver {
  constructor(private callback: (entries: { contentRect: { width: number } }[]) => void) {}
  observe() {
    this.callback([{ contentRect: { width: inputWidth } }]);
  }
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', FakeResizeObserver);

function render(node: React.ReactNode) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(node));
  return host;
}

afterEach(() => {
  inputWidth = 176;
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

const pointer = (type: string, init: MouseEventInit = {}) => new MouseEvent(type, { bubbles: true, cancelable: true, ...init });

describe('NumberField: accesibilidad', () => {
  it('es un spinbutton con valor, mínimo y máximo', () => {
    const host = render(<NumberField label="Opacidad" value={40} min={0} max={100} decimals={0} onChange={() => {}} />);
    const input = host.querySelector('input')!;
    expect(input.getAttribute('role')).toBe('spinbutton');
    expect(input.getAttribute('aria-valuenow')).toBe('40');
    expect(input.getAttribute('aria-valuemin')).toBe('0');
    expect(input.getAttribute('aria-valuemax')).toBe('100');
  });

  it('sin límites no declara aria-valuemin ni aria-valuemax', () => {
    const input = render(<NumberField label="X" value={3} onChange={() => {}} />).querySelector('input')!;
    expect(input.hasAttribute('aria-valuemin')).toBe(false);
    expect(input.hasAttribute('aria-valuemax')).toBe(false);
  });

  it('Mixto no tiene aria-valuenow y lo dice en aria-valuetext', () => {
    const input = render(<NumberField label="X" value={3} mixed onChange={() => {}} />).querySelector('input')!;
    expect(input.hasAttribute('aria-valuenow')).toBe(false);
    expect(input.getAttribute('aria-valuetext')).toBe('Mixto');
  });

  it('los steppers tienen nombre, no se tabulan y quedan fuera del árbol de accesibilidad', () => {
    const host = render(<NumberField label="X" value={3} onChange={() => {}} />);
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('.number-field__step')];
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Aumentar', 'Disminuir']);
    expect(buttons.every((b) => b.tabIndex === -1)).toBe(true);
    expect(host.querySelector('.number-field__steppers')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('en un campo estrecho (W/H, X/Y) no hay steppers que tapen el número', () => {
    inputWidth = 48;
    const host = render(<NumberField label="W" prefix="W" value={1234.5} onChange={() => {}} />);
    expect(host.querySelector('.number-field__steppers')).toBeNull();
  });

  it('desactivado no tiene steppers', () => {
    const host = render(<NumberField label="X" value={3} disabled onChange={() => {}} />);
    expect(host.querySelector('.number-field__steppers')).toBeNull();
  });
});

describe('NumberField: edición', () => {
  it('un clic en un stepper cambia el valor y el texto', () => {
    const onChange = vi.fn();
    const host = render(<NumberField label="X" value={5} onChange={onChange} />);
    const up = host.querySelector<HTMLButtonElement>('.number-field__step')!;
    act(() => void up.dispatchEvent(pointer('pointerdown', { button: 0 })));
    act(() => void window.dispatchEvent(pointer('pointerup')));
    expect(onChange).toHaveBeenLastCalledWith(6, false);
    expect(host.querySelector('input')!.value).toBe('6');
  });

  it('arrastrar el prefijo cambia el valor', () => {
    const onChange = vi.fn();
    const host = render(<NumberField prefix="X" label="X" value={5} onChange={onChange} />);
    const prefix = host.querySelector('span')!;
    act(() => void prefix.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 10 })));
    act(() => void window.dispatchEvent(pointer('pointermove', { clientX: 20 })));
    expect(onChange).toHaveBeenLastCalledWith(10, true);
    act(() => void window.dispatchEvent(pointer('pointerup')));
    expect(onChange).toHaveBeenLastCalledWith(10, false);
  });

  it('un campo sin prefijo se arrastra desde la etiqueta de su fila', () => {
    const onChange = vi.fn();
    const host = render(
      <FieldRow label="Thickness">
        <NumberField value={2} onChange={onChange} />
      </FieldRow>,
    );
    const label = host.querySelector<HTMLElement>('.field-row__label')!;
    expect(label.className).toContain('field-row__label--scrub');
    act(() => void label.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 0 })));
    act(() => void window.dispatchEvent(pointer('pointermove', { clientX: 6 })));
    act(() => void window.dispatchEvent(pointer('pointerup')));
    expect(onChange).toHaveBeenLastCalledWith(5, false);
  });

  it('un campo sin prefijo ni fila (Duration del Timeline) se arrastra desde el propio input sin foco', () => {
    const onChange = vi.fn();
    const host = render(<NumberField value={10} decimals={0} onChange={onChange} />);
    const input = host.querySelector('input')!;
    expect(host.querySelector('.number-field')!.className).toContain('number-field--drag');
    const down = pointer('mousedown');
    act(() => void input.dispatchEvent(down));
    expect(down.defaultPrevented).toBe(true);
    act(() => void input.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 0 })));
    act(() => void window.dispatchEvent(pointer('pointermove', { clientX: 1 })));
    expect(onChange).not.toHaveBeenCalled();
    act(() => void window.dispatchEvent(pointer('pointermove', { clientX: 8 })));
    expect(onChange).toHaveBeenLastCalledWith(14, true);
    act(() => void window.dispatchEvent(pointer('pointerup')));
    expect(onChange).toHaveBeenLastCalledWith(14, false);
    expect(document.activeElement).not.toBe(input);
  });

  it('un clic sin mover en ese input lo enfoca para escribir', () => {
    const onChange = vi.fn();
    const host = render(<NumberField value={10} decimals={0} onChange={onChange} />);
    const input = host.querySelector('input')!;
    act(() => void input.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 5 })));
    act(() => void window.dispatchEvent(pointer('pointerup')));
    expect(document.activeElement).toBe(input);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('el botón derecho sobre ese input no se cancela (enfoca y el menú contextual puede pegar)', () => {
    const onChange = vi.fn();
    const host = render(<NumberField value={10} decimals={0} onChange={onChange} />);
    const input = host.querySelector('input')!;
    const down = pointer('mousedown', { button: 2 });
    act(() => void input.dispatchEvent(down));
    expect(down.defaultPrevented).toBe(false);
    act(() => void input.dispatchEvent(pointer('pointerdown', { button: 2, clientX: 0 })));
    act(() => void window.dispatchEvent(pointer('pointermove', { clientX: 30 })));
    act(() => void window.dispatchEvent(pointer('pointerup')));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('con el foco puesto arrastrar en el input no cambia el valor (selecciona texto)', () => {
    const onChange = vi.fn();
    const host = render(<NumberField value={10} decimals={0} onChange={onChange} />);
    const input = host.querySelector('input')!;
    act(() => input.focus());
    const down = pointer('mousedown');
    act(() => void input.dispatchEvent(down));
    expect(down.defaultPrevented).toBe(false);
    act(() => void input.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 0 })));
    act(() => void window.dispatchEvent(pointer('pointermove', { clientX: 30 })));
    act(() => void window.dispatchEvent(pointer('pointerup')));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('con prefijo el input no se arrastra (se arrastra el prefijo)', () => {
    const onChange = vi.fn();
    const host = render(<NumberField prefix="X" value={10} onChange={onChange} />);
    expect(host.querySelector('.number-field')!.className).not.toContain('number-field--drag');
    act(() => void host.querySelector('input')!.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 0 })));
    act(() => void window.dispatchEvent(pointer('pointermove', { clientX: 30 })));
    act(() => void window.dispatchEvent(pointer('pointerup')));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('con prefijo la etiqueta de la fila no se arrastra', () => {
    const onChange = vi.fn();
    const host = render(
      <FieldRow label="Position">
        <NumberField prefix="X" value={2} onChange={onChange} />
      </FieldRow>,
    );
    const label = host.querySelector<HTMLElement>('.field-row__label')!;
    expect(label.className).not.toContain('field-row__label--scrub');
    act(() => void label.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 0 })));
    act(() => void window.dispatchEvent(pointer('pointermove', { clientX: 6 })));
    act(() => void window.dispatchEvent(pointer('pointerup')));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('dos campos sin prefijo en la misma fila: manda el primero', () => {
    const first = vi.fn();
    const second = vi.fn();
    const host = render(
      <FieldRow label="Par">
        <NumberField value={1} onChange={first} />
        <NumberField value={1} onChange={second} />
      </FieldRow>,
    );
    const label = host.querySelector<HTMLElement>('.field-row__label')!;
    act(() => void label.dispatchEvent(pointer('pointerdown', { button: 0, clientX: 0 })));
    act(() => void window.dispatchEvent(pointer('pointermove', { clientX: 2 })));
    act(() => void window.dispatchEvent(pointer('pointerup')));
    expect(first).toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
  });

  it('un campo entero redondea lo que se escribe', () => {
    const onChange = vi.fn();
    const host = render(<NumberField label="Frames" value={5} decimals={0} min={0} max={50} onChange={onChange} />);
    const input = host.querySelector('input')!;
    act(() => input.focus());
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setter.call(input, '12,6');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => input.blur());
    expect(onChange).toHaveBeenLastCalledWith(13, false);
  });

  const type = (input: HTMLInputElement, text: string) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setter.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const enter = (input: HTMLInputElement) => act(() => void input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })));

  it('Enter confirma siempre, aunque lo escrito coincida con lo mostrado (así crea la key en Animate)', () => {
    const onChange = vi.fn();
    const input = render(<NumberField label="X" value={4} onChange={onChange} />).querySelector('input')!;
    act(() => input.focus());
    enter(input);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(4, false);
  });

  it('Enter confirma una sola vez (la salida del campo no repite)', () => {
    const onChange = vi.fn();
    const input = render(<NumberField label="X" value={4} onChange={onChange} />).querySelector('input')!;
    act(() => input.focus());
    type(input, '9');
    enter(input);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(9, false);
  });

  it('escribir 184.7 sobre 184.7073 y pulsar Enter aplica 184.7', () => {
    const onChange = vi.fn();
    const input = render(<NumberField label="X" value={184.7073} onChange={onChange} />).querySelector('input')!;
    act(() => input.focus());
    type(input, '184.7');
    enter(input);
    expect(onChange).toHaveBeenLastCalledWith(184.7, false);
  });

  it('al salir, "4.0" sobre 4 no confirma (no gasta un paso de deshacer)', () => {
    const onChange = vi.fn();
    const input = render(<NumberField label="X" value={4} onChange={onChange} />).querySelector('input')!;
    act(() => input.focus());
    type(input, '4.0');
    act(() => input.blur());
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe('4');
  });

  it('al salir, un número distinto sí confirma', () => {
    const onChange = vi.fn();
    const input = render(<NumberField label="X" value={4} onChange={onChange} />).querySelector('input')!;
    act(() => input.focus());
    type(input, '5');
    act(() => input.blur());
    expect(onChange).toHaveBeenLastCalledWith(5, false);
  });

  it('la rueda sobre el stepper (que tapa parte del input) cambia el valor con el foco', () => {
    const onChange = vi.fn();
    const host = render(<NumberField label="X" value={4} onChange={onChange} />);
    act(() => host.querySelector('input')!.focus());
    const event = new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true });
    act(() => void host.querySelector('.number-field__steppers')!.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(5, true);
  });

  it('enfocar y salir sin teclear no confirma nada', () => {
    const onChange = vi.fn();
    const host = render(<NumberField label="X" value={33.3} decimals={0} onChange={onChange} />);
    const input = host.querySelector('input')!;
    act(() => input.focus());
    act(() => input.blur());
    expect(onChange).not.toHaveBeenCalled();
  });

  it('la flecha con Ctrl afina x0,1', () => {
    const onChange = vi.fn();
    const host = render(<NumberField label="X" value={5} onChange={onChange} />);
    const input = host.querySelector('input')!;
    act(() => void input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', ctrlKey: true, bubbles: true, cancelable: true })));
    expect(onChange).toHaveBeenLastCalledWith(5.1, false);
    expect(input.value).toBe('5.1');
  });
});
