import type { MouseEvent } from 'react';
import { visibleNodeIds } from '../../model/tree';
import { editorStore } from '../../store/useEditor';

/**
 * Decide qué hace un clic en una fila de Hierarchy según el modificador:
 * Ctrl/Cmd añade o quita, Shift selecciona el rango visible desde el ancla
 * (Ctrl+Shift lo suma a la selección) y el clic simple fija el ancla.
 */
export function useHierarchySelection(collapsed: ReadonlySet<string>) {
  return (event: MouseEvent, nodeId: string) => {
    const toggle = event.ctrlKey || event.metaKey;
    if (event.shiftKey) editorStore.clickLayer(nodeId, 'range', visibleNodeIds(editorStore.artboard, collapsed), toggle);
    else editorStore.clickLayer(nodeId, toggle ? 'toggle' : 'replace', []);
  };
}
