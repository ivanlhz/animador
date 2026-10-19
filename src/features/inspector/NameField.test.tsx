import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useKeyboardShortcuts } from '../shortcuts/useKeyboardShortcuts';
import { NameField } from './fields';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.innerHTML = '';
});

/** NameField con los atajos globales montados: con el foco en un campo, Esc hace blur (como en la app). */
function Harness({ onCommit }: { onCommit: (name: string) => void }) {
  useKeyboardShortcuts();
  // Como el store: guardar cambia el valor que recibe el campo.
  const [name, setName] = useState('Idle');
  return (
    <NameField
      value={name}
      label="Nombre"
      onCommit={(next) => {
        onCommit(next);
        setName(next);
      }}
    />
  );
}

function mount(onCommit: (name: string) => void) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<Harness onCommit={onCommit} />));
  const input = host.querySelector('input')!;
  return { input, unmount: () => act(() => root.unmount()) };
}

const press = (input: HTMLInputElement, code: string, key: string) =>
  act(() => {
    input.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true }));
  });

describe('NameField (Name del estado y del listener en el Inspector)', () => {
  it('Escape cancela: no guarda y vuelve al nombre anterior', () => {
    const onCommit = vi.fn();
    const { input, unmount } = mount(onCommit);
    act(() => input.focus());
    input.value = 'Otro';
    press(input, 'Escape', 'Escape');
    expect(document.activeElement).not.toBe(input);
    expect(onCommit).not.toHaveBeenCalled();
    expect(input.value).toBe('Idle');
    unmount();
  });

  it('Enter y salir del campo guardan el nombre nuevo; sin cambios no guarda', () => {
    const onCommit = vi.fn();
    const { input, unmount } = mount(onCommit);
    act(() => input.focus());
    input.value = 'Hover';
    press(input, 'Enter', 'Enter');
    expect(onCommit).toHaveBeenCalledWith('Hover');
    act(() => input.focus());
    act(() => input.blur());
    expect(onCommit).toHaveBeenCalledTimes(1);
    unmount();
  });
});
