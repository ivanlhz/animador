import { useEffect } from 'react';
import { editorStore } from '../../store/useEditor';
import { SHORTCUTS } from '../../ui/shortcuts';

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/** Atajos globales. No actúan mientras se escribe en un campo. */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target)) {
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
