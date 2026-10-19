import { useEffect } from 'react';
import type { ReorderMode } from '../../model/tree';
import { editorStore } from '../../store/useEditor';

export interface ContextMenuState {
  x: number;
  y: number;
  nodeId: string;
}

const ITEMS: { mode: ReorderMode; label: string; combo: string }[] = [
  { mode: 'front', label: 'Bring to Front', combo: 'Ctrl+Alt+]' },
  { mode: 'forward', label: 'Bring Forward', combo: 'Ctrl+]' },
  { mode: 'backward', label: 'Send Backward', combo: 'Ctrl+[' },
  { mode: 'back', label: 'Send to Back', combo: 'Ctrl+Alt+[' },
];

/** Menú contextual de una fila de Hierarchy: orden de capas sobre la selección. */
export function HierarchyContextMenu({ menu, onClose }: { menu: ContextMenuState; onClose: () => void }) {
  useEffect(() => {
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.code !== 'Escape') return;
      onClose();
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close, true);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', close, true);
      window.removeEventListener('blur', close);
    };
  }, [onClose]);

  return (
    <div className="menu__list context-menu" role="menu" style={{ position: 'fixed', top: menu.y, left: menu.x, minWidth: 220 }} onPointerDown={(event) => event.stopPropagation()}>
      {ITEMS.map((item) => (
        <button
          key={item.mode}
          role="menuitem"
          className="menu__item context-menu__item"
          onClick={() => {
            editorStore.reorderSelection(item.mode);
            onClose();
          }}
        >
          {item.label}
          <small>{item.combo}</small>
        </button>
      ))}
    </div>
  );
}
