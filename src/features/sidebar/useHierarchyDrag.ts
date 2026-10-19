import { useState, type DragEvent } from 'react';
import { locateNode } from '../../model/tree';
import { editorStore } from '../../store/useEditor';

export type DropPosition = 'before' | 'inside';

interface DropTarget {
  nodeId: string;
  position: DropPosition;
}

/**
 * Arrastrar y soltar en Hierarchy. La lista se muestra de arriba (se pinta
 * encima) a abajo, al revés que el array de hijos: soltar "antes" de una fila
 * coloca el nodo justo encima de ella en el orden de pintado.
 */
export function useHierarchyDrag() {
  const [dragging, setDragging] = useState<string | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);

  const positionFor = (event: DragEvent<HTMLElement>, isGroup: boolean): DropPosition => {
    if (!isGroup) return 'before';
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientY - rect.top > rect.height * 0.4 ? 'inside' : 'before';
  };

  return {
    dragging,
    target,
    rowProps: (nodeId: string, isGroup: boolean) => ({
      draggable: true,
      onDragStart: (event: DragEvent<HTMLElement>) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', nodeId);
        setDragging(nodeId);
      },
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!dragging || dragging === nodeId) return;
        event.preventDefault();
        setTarget({ nodeId, position: positionFor(event, isGroup) });
      },
      onDragLeave: () => setTarget((t) => (t?.nodeId === nodeId ? null : t)),
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        const position = positionFor(event, isGroup);
        if (dragging && dragging !== nodeId) {
          if (position === 'inside') {
            editorStore.moveNode(dragging, nodeId, Number.MAX_SAFE_INTEGER);
          } else {
            const location = locateNode(editorStore.artboard, nodeId);
            if (location) editorStore.moveNode(dragging, location.parent?.id ?? null, location.index + 1);
          }
        }
        setDragging(null);
        setTarget(null);
      },
      onDragEnd: () => {
        setDragging(null);
        setTarget(null);
      },
    }),
  };
}
