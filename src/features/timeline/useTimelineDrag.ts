import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { editorStore } from '../../store/useEditor';

/**
 * Scrub del playhead en la regla y arrastre de keys con snap a frames enteros.
 * Un arrastre de keys es un solo paso de deshacer (también si alarga la duración).
 * onKeyDragChange deja que la vista congele la escala mientras la duración crece en vivo.
 */
export function useTimelineDrag(pixelsPerFrame: number, onKeyDragChange: (active: boolean) => void) {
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
    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      element.removeEventListener('lostpointercapture', onEnd);
    };
    element.setPointerCapture(event.pointerId);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    element.addEventListener('lostpointercapture', onEnd);
  };

  /** keyIds: las keys que representa el rombo pulsado (una, o todas las del frame en la fila resumen). */
  const onKeyPointerDown = (event: ReactPointerEvent<HTMLElement>, keyIds: string[], source: 'key' | 'summary') => {
    event.stopPropagation();
    const current = editorStore.getState().selectedKeyIds;
    const alreadySelected = keyIds.every((id) => current.includes(id));
    if (event.shiftKey) {
      editorStore.extendKeySelection(keyIds, source);
      return;
    }
    if (!alreadySelected) editorStore.selectKeys(keyIds);
    keyDrag.current = { startX: event.clientX, applied: 0 };
    editorStore.beginTransaction();
    onKeyDragChange(true);
    // La captura va en la rejilla y no en el rombo: al mover una key React reordena los rombos de la pista, y un nodo
    // reinsertado pierde la captura (lostpointercapture) con el botón aún pulsado.
    const element = event.currentTarget.closest<HTMLElement>('.timeline__grid') ?? event.currentTarget;
    element.setPointerCapture(event.pointerId);
    const onMove = (move: PointerEvent) => {
      const drag = keyDrag.current;
      if (!drag) return;
      const delta = Math.round((move.clientX - drag.startX) / pixelsPerFrame);
      if (delta !== drag.applied) {
        editorStore.moveSelectedKeys(delta - drag.applied);
        drag.applied = delta;
      }
    };
    // pointercancel (p. ej. un dragstart del navegador sobre una selección de texto) y la pérdida de la captura
    // cierran el arrastre igual que soltar: si no, la transacción y la escala congelada quedarían colgadas.
    let finished = false;
    const onEnd = () => {
      if (finished) return;
      finished = true;
      keyDrag.current = null;
      editorStore.endTransaction();
      onKeyDragChange(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      element.removeEventListener('lostpointercapture', onEnd);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    element.addEventListener('lostpointercapture', onEnd);
  };

  return { onRulerPointerDown, onKeyPointerDown };
}
