// Cuentagotas con lupa. Carga imágenes de píxeles (el render limpio del Stage y, en Electron, la captura de la ventana)
// y, mientras dura la selección, sigue al ratón calculando la lupa. Clic coge el color; Esc, perder el foco
// o redimensionar la ventana cancelan. El color se entrega opaco: quien lo recibe decide el alfa.
import { useCallback, useEffect, useRef, useState } from 'react';
import { lensFromSources, type Lens, type PixelSource, type Rgb8 } from '../../ui/loupe';
import { LOUPE_SIZE } from './ColorLoupe';

export interface ColorLoupeApi {
  /** true mientras la lupa está abierta. */
  picking: boolean;
  lens: Lens | null;
  /** Posición del puntero (píxeles de cliente). */
  point: { x: number; y: number };
  /** Abre la lupa en `point` (el gesto del usuario que la pidió). No hace nada si ya está abierta o no hay imagen. */
  start: (point: { x: number; y: number }) => Promise<void>;
  cancel: () => void;
}

/**
 * `loadSources` entrega las imágenes en el momento de abrir, por orden de prioridad; si falla o no hay ninguna, se avisa
 * con `onUnavailable` (el motivo, para mostrarlo) y la lupa no se abre.
 */
export function useColorLoupe(loadSources: () => Promise<PixelSource[]>, onPick: (color: [number, number, number]) => void, onUnavailable: (reason: string) => void): ColorLoupeApi {
  const [picking, setPicking] = useState(false);
  const [point, setPoint] = useState({ x: 0, y: 0 });
  const [lens, setLens] = useState<Lens | null>(null);
  const sources = useRef<PixelSource[]>([]);
  const busy = useRef(false);
  const latest = useRef({ loadSources, onPick, onUnavailable });
  latest.current = { loadSources, onPick, onUnavailable };

  const cancel = useCallback(() => {
    busy.current = false;
    sources.current = [];
    setPicking(false);
    setLens(null);
  }, []);

  const move = useCallback((x: number, y: number) => {
    setPoint({ x, y });
    setLens(lensFromSources(sources.current, x, y, LOUPE_SIZE));
  }, []);

  const start = useCallback(
    async (from: { x: number; y: number }) => {
      if (busy.current) return;
      busy.current = true;
      let loaded: PixelSource[] = [];
      let failure = 'No hay de dónde tomar los píxeles';
      try {
        loaded = await latest.current.loadSources();
      } catch (error) {
        failure = error instanceof Error ? error.message : String(error);
      }
      if (!busy.current) return;
      if (loaded.length === 0) {
        busy.current = false;
        latest.current.onUnavailable(failure);
        return;
      }
      sources.current = loaded;
      move(from.x, from.y);
      setPicking(true);
    },
    [move],
  );

  useEffect(() => {
    if (!picking) return;
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    const onMove = (event: PointerEvent) => move(event.clientX, event.clientY);
    const onClick = (event: MouseEvent) => {
      swallow(event);
      const current = lensFromSources(sources.current, event.clientX, event.clientY, LOUPE_SIZE);
      if (!current) return;
      const center = current.cells[Math.floor(current.cells.length / 2)] as Rgb8;
      cancel();
      latest.current.onPick([center[0] / 255, center[1] / 255, center[2] / 255]);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      cancel();
    };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerdown', swallow, true);
    window.addEventListener('pointerup', swallow, true);
    window.addEventListener('mousedown', swallow, true);
    window.addEventListener('mouseup', swallow, true);
    window.addEventListener('click', onClick, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', cancel);
    window.addEventListener('resize', cancel);
    return () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerdown', swallow, true);
      window.removeEventListener('pointerup', swallow, true);
      window.removeEventListener('mousedown', swallow, true);
      window.removeEventListener('mouseup', swallow, true);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('resize', cancel);
    };
  }, [picking, move, cancel]);

  useEffect(() => () => void (busy.current = false), []);

  return { picking, lens, point, start, cancel };
}
