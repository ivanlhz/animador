import { useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { editorStore } from '../../store/useEditor';
import { boxBetween, combineMarquee, keysInBox, type KeyBox } from './timelineGeometry';

const DRAG_THRESHOLD = 3;

/** Cajas de todos los rombos dibujados (las pistas plegadas no tienen rombos y no cuentan), en coordenadas de la rejilla. */
function diamondBoxes(root: HTMLElement): KeyBox[] {
  const origin = root.getBoundingClientRect();
  return Array.from(root.querySelectorAll<HTMLElement>('[data-key-ids]')).map((element) => {
    const rect = element.getBoundingClientRect();
    return { ids: element.dataset.keyIds!.split(','), box: { minX: rect.left - origin.left, minY: rect.top - origin.top, maxX: rect.right - origin.left, maxY: rect.bottom - origin.top } };
  });
}

/**
 * Rectángulo de selección de keys: arranca en un hueco de las pistas (no en la regla, que mueve el playhead,
 * ni en un rombo, que se arrastra). La selección se actualiza en vivo; un clic sin arrastrar la vacía.
 * onSelectingChange avisa a la vista de que hay un rectángulo en curso (para no abrir el panel de interpolación hasta soltar).
 * Todo va en coordenadas de la rejilla (no de pantalla), así el rectángulo se queda anclado al contenido si se desplaza.
 */
export function useTimelineMarquee(gridRef: RefObject<HTMLElement | null>, onSelectingChange: (selecting: boolean) => void) {
  const [marquee, setMarquee] = useState<{ from: [number, number]; to: [number, number] } | null>(null);

  const onBodyPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    const grid = gridRef.current;
    const inTracks = event.target instanceof Element && event.target.closest('.timeline__row-track') !== null;
    if (event.button !== 0 || !grid || !inTracks) {
      editorStore.selectKeys([]);
      return;
    }
    const inGrid = (clientX: number, clientY: number): [number, number] => {
      const origin = grid.getBoundingClientRect();
      return [clientX - origin.left, clientY - origin.top];
    };
    const start = inGrid(event.clientX, event.clientY);
    const boxes = diamondBoxes(grid);
    const additive = event.shiftKey;
    const base = additive ? editorStore.getState().selectedKeyIds : [];
    let moved = false;
    onSelectingChange(true);
    const onMove = (move: PointerEvent) => {
      const to = inGrid(move.clientX, move.clientY);
      if (!moved && Math.hypot(to[0] - start[0], to[1] - start[1]) < DRAG_THRESHOLD) return;
      moved = true;
      setMarquee({ from: start, to });
      editorStore.selectKeys(combineMarquee(base, keysInBox(boxes, boxBetween(start, to)), additive));
    };
    // Termina al soltar y también con pointercancel: el rectángulo no puede quedarse dibujado.
    const finish = (cancelled: boolean) => {
      setMarquee(null);
      onSelectingChange(false);
      if (!cancelled && !moved && !additive) editorStore.selectKeys([]);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
    const onUp = () => finish(false);
    const onCancel = () => finish(true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  return { marquee, onBodyPointerDown };
}
