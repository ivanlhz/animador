import { useState, type DragEvent } from 'react';
import { locateNode } from '../../model/tree';
import { editorStore } from '../../store/useEditor';

export type DropPosition = 'before' | 'after' | 'inside';

interface DropTarget {
  nodeId: string;
  position: DropPosition;
}

/** Id especial de la zona vacía bajo la última fila: soltar ahí deja el nodo al fondo del artboard. */
export const TAIL_DROP = '__tail__';

/**
 * Imagen de arrastre limpia: un clon de la fila a su ancho real, con el fondo del panel,
 * que el navegador fotografía fuera de pantalla (la por defecto recorta la fila).
 */
function setCleanDragImage(event: DragEvent<HTMLElement>) {
  const row = event.currentTarget;
  const rect = row.getBoundingClientRect();
  const ghost = row.cloneNode(true) as HTMLElement;
  ghost.classList.remove('tree__row--selected', 'tree__row--dragging');
  ghost.classList.add('tree__ghost');
  ghost.style.width = `${rect.width}px`;
  ghost.style.height = `${rect.height}px`;
  document.body.appendChild(ghost);
  event.dataTransfer.setDragImage(ghost, event.clientX - rect.left, event.clientY - rect.top);
  setTimeout(() => ghost.remove(), 0);
}

/**
 * Arrastrar y soltar en Hierarchy. La lista se muestra de arriba (se pinta
 * encima) a abajo, al revés que el array de hijos: soltar "before" en una fila
 * coloca el nodo justo encima de ella en el orden de pintado y "after" justo
 * debajo. Un grupo abierto solo ofrece before e inside: su borde inferior es
 * el comienzo de sus hijos.
 */
export function useHierarchyDrag() {
  const [dragging, setDragging] = useState<string | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);

  const positionFor = (event: DragEvent<HTMLElement>, isGroup: boolean, expanded: boolean): DropPosition => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientY - rect.top) / rect.height;
    if (!isGroup) return ratio < 0.5 ? 'before' : 'after';
    if (ratio < 0.25) return 'before';
    if (ratio > 0.75 && !expanded) return 'after';
    return 'inside';
  };

  const finish = () => {
    setDragging(null);
    setTarget(null);
  };

  return {
    dragging,
    target,
    /** Props de la zona vacía bajo la lista. */
    tailProps: {
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!dragging) return;
        event.preventDefault();
        setTarget({ nodeId: TAIL_DROP, position: 'after' });
      },
      onDragLeave: () => setTarget((t) => (t?.nodeId === TAIL_DROP ? null : t)),
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        if (dragging) editorStore.moveNode(dragging, null, 0);
        finish();
      },
    },
    rowProps: (nodeId: string, isGroup: boolean, expanded: boolean) => ({
      draggable: true,
      onDragStart: (event: DragEvent<HTMLElement>) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', nodeId);
        setCleanDragImage(event);
        setDragging(nodeId);
      },
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!dragging || dragging === nodeId) return;
        event.preventDefault();
        setTarget({ nodeId, position: positionFor(event, isGroup, expanded) });
      },
      onDragLeave: () => setTarget((t) => (t?.nodeId === nodeId ? null : t)),
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        const position = positionFor(event, isGroup, expanded);
        if (dragging && dragging !== nodeId) {
          if (position === 'inside') {
            editorStore.moveNode(dragging, nodeId, Number.MAX_SAFE_INTEGER);
          } else {
            const location = locateNode(editorStore.artboard, nodeId);
            if (location) editorStore.moveNode(dragging, location.parent?.id ?? null, position === 'before' ? location.index + 1 : location.index);
          }
        }
        finish();
      },
      onDragEnd: finish,
    }),
  };
}
