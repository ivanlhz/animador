import { useEffect } from 'react';
import { editorStore } from '../../store/useEditor';
import { SHORTCUTS } from '../../ui/shortcuts';

/** Inputs que no reciben texto: con el foco en ellos los atajos siguen funcionando. */
const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'range', 'file', 'image']);

/** true si el foco está en un campo donde se escribe (y los atajos deben callarse). */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true;
  if (target instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(target.type);
  return false;
}

/** Atajos globales. No actúan mientras se escribe en un campo. */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) {
        if (event.code === 'Escape') (event.target as HTMLElement).blur();
        return;
      }
      // La pluma gestiona Enter y Esc mientras hay un trazado a medias.
      if (event.defaultPrevented) return;
      const shortcut = SHORTCUTS.find((s) => s.match(event));
      if (!shortcut) return;
      event.preventDefault();
      shortcut.run(editorStore, event);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
