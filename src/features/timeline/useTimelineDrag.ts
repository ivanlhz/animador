import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { editorStore } from '../../store/useEditor';

/**
 * Scrub del playhead en la regla y arrastre de keys con snap a frames enteros.
 * Un arrastre de keys es un solo paso de deshacer.
 */
export function useTimelineDrag(pixelsPerFrame: number) {
  const keyDrag = useRef<{ startX: number; applied: number } | null>(null);

  const frameAt = (event: ReactPointerEvent<HTMLElement> | PointerEvent, element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    return Math.round((event.clientX - rect.left) / pixelsPerFrame);
  };

  const onRulerPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    const element = event.currentTarget;
    editorStore.setPlaying(false);
    editorStore.setPlayhead(frameAt(event, element));
    const onMove = (move: PointerEvent) => editorStore.setPlayhead(frameAt(move, element));
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  /** keyIds: las keys que representa el rombo pulsado (una, o todas las del frame en la fila resumen). */
  const onKeyPointerDown = (event: ReactPointerEvent<HTMLElement>, keyIds: string[]) => {
    event.stopPropagation();
    const current = editorStore.getState().selectedKeyIds;
    const alreadySelected = keyIds.every((id) => current.includes(id));
    if (event.shiftKey) {
      editorStore.selectKeys(alreadySelected ? current.filter((id) => !keyIds.includes(id)) : [...new Set([...current, ...keyIds])]);
      return;
    }
    if (!alreadySelected) editorStore.selectKeys(keyIds);
    keyDrag.current = { startX: event.clientX, applied: 0 };
    editorStore.beginTransaction();
    const onMove = (move: PointerEvent) => {
      const drag = keyDrag.current;
      if (!drag) return;
      const delta = Math.round((move.clientX - drag.startX) / pixelsPerFrame);
      if (delta !== drag.applied) {
        editorStore.moveSelectedKeys(delta - drag.applied);
        drag.applied = delta;
      }
    };
    const onUp = () => {
      keyDrag.current = null;
      editorStore.endTransaction();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return { onRulerPointerDown, onKeyPointerDown };
}
