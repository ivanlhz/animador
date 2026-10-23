import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FieldRow, NumberField } from './fields';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

function render(node: React.ReactNode) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(node));
  return host;
}

afterEach(() => {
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
