import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SHORTCUTS } from '../../ui/shortcuts';
import { HierarchyContextMenu } from './HierarchyContextMenu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.innerHTML = '';
});

function mountMenu(onClose: () => void) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<HierarchyContextMenu menu={{ x: 10, y: 10, nodeId: 'n' }} onClose={onClose} />));
  return { host, unmount: () => act(() => root.unmount()) };
}

describe('menú contextual de Hierarchy', () => {
  it('Escape cierra el menú y no llega al atajo global "seleccionar padre"', () => {
    const onClose = vi.fn();
    const bubbled = vi.fn();
    window.addEventListener('keydown', bubbled);
    const { unmount } = mountMenu(onClose);
    const event = new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    expect(bubbled).not.toHaveBeenCalled();
    window.removeEventListener('keydown', bubbled);
    unmount();
  });

  it('otras teclas no lo cierran ni se interceptan', () => {
    const onClose = vi.fn();
    const { unmount } = mountMenu(onClose);
    const event = new KeyboardEvent('keydown', { code: 'KeyA', bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    expect(onClose).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    unmount();
  });

  it('muestra los atajos de Rive y los de teclado español', () => {
    const { host, unmount } = mountMenu(() => {});
    const text = [...host.querySelectorAll('small')].map((s) => s.textContent);
    expect(text).toEqual(['Ctrl+Alt+]  ·  Ctrl+Shift+↑', 'Ctrl+]  ·  Ctrl+↑', 'Ctrl+[  ·  Ctrl+↓', 'Ctrl+Alt+[  ·  Ctrl+Shift+↓']);
    expect(SHORTCUTS.some((s) => s.combo.includes('Ctrl + ↑'))).toBe(true);
    unmount();
  });
});
