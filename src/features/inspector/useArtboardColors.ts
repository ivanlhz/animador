// Lógica de la sección Colors del artboard (F83) y de Selected Colors (F84). El componente solo pinta.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collectColors, colorKey, replaceColor, selectionOf, type ColorGroup } from '../../model/artboardColors';
import type { Rgba } from '../../model/types';
import { editorStore, useActiveArtboard } from '../../store/useEditor';

interface Editing {
  /** Color con el que se abrió el selector: da identidad a la fila mientras dura la edición. */
  base: Rgba;
  /** Color que tiene ahora el grupo en el documento. */
  current: Rgba;
}

export interface ArtboardColors {
  groups: ColorGroup[];
  /** Grupo cuyo selector está abierto, con el color que muestra el selector. */
  editing: Editing | null;
  beginEdit: (group: ColorGroup) => void;
  /** Cambia el color en edición. `transient` es true durante un arrastre del selector. */
  change: (color: Rgba, transient: boolean) => void;
  endEdit: () => void;
  /** El selector de este grupo está abierto. */
  isEditing: (group: ColorGroup) => boolean;
  /** Clave React de la fila: no cambia mientras se arrastra, aunque el color sí. */
  rowKey: (group: ColorGroup) => string;
  selectUsers: (group: ColorGroup) => void;
}

/**
 * Colores que usa el artboard activo o, con `selection`, esos nodos y sus descendientes (F84). La lista depende solo del
 * artboard y de la selección, no del playhead ni del modo, así que no se
 * recalcula en cada fotograma del Play: solo cuando una edición cambia el documento.
 */
export function useArtboardColors(selection?: readonly string[]): ArtboardColors {
  const artboard = useActiveArtboard();
  const groups = useMemo(() => collectColors(artboard, selection), [artboard, selection]);
  const [editing, setEditing] = useState<Editing | null>(null);
  // El selector emite varias veces entre dos pintados: el color actual se lee de aquí, no del estado.
  const editingRef = useRef<Editing | null>(null);
  const setBoth = useCallback((next: Editing | null) => {
    editingRef.current = next;
    setEditing(next);
  }, []);

  const beginEdit = useCallback((group: ColorGroup) => setBoth({ base: group.color, current: group.color }), [setBoth]);
  const endEdit = useCallback(() => setBoth(null), [setBoth]);

  const change = useCallback(
    (color: Rgba, transient: boolean) => {
      const state = editingRef.current;
      if (!state) return;
      editorStore.updateActiveArtboard((board) => replaceColor(board, state.current, color, selection) > 0, { transient });
      setBoth({ base: state.base, current: color });
    },
    [selection, setBoth],
  );

  // Un deshacer o un cambio externo puede quitar el color en edición: no se deja un selector huérfano.
  useEffect(() => {
    if (editing && !groups.some((g) => g.key === colorKey(editing.current))) setBoth(null);
  }, [editing, groups, setBoth]);

  const isEditing = useCallback((group: ColorGroup) => editing !== null && group.key === colorKey(editing.current), [editing]);
  const rowKey = useCallback((group: ColorGroup) => (editing && isEditing(group) ? colorKey(editing.base) : group.key), [editing, isEditing]);

  const selectUsers = useCallback((group: ColorGroup) => {
    const target = selectionOf(group);
    if (target.artboard) editorStore.selectArtboard();
    else editorStore.select(target.nodeIds);
  }, []);

  return { groups, editing, beginEdit, change, endEdit, isEditing, rowKey, selectUsers };
}
