// Cuentagotas con lupa. Carga una imagen de píxeles (la captura de la ventana en Electron, un render limpio del Stage en
// el navegador) y, mientras dura la selección, sigue al ratón calculando la lupa. Clic coge el color; Esc, perder el foco
// o redimensionar la ventana cancelan. El color se entrega opaco: quien lo recibe decide el alfa.
import { useCallback, useEffect, useRef, useState } from 'react';
import { lensAt, type Lens, type PixelSource, type Rgb8 } from '../../ui/loupe';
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

/** `loadSource` entrega la imagen en el momento de abrir; null si no hay de dónde sacar píxeles. */
export function useColorLoupe(loadSource: () => Promise<PixelSource | null>, onPick: (color: [number, number, number]) => void): ColorLoupeApi {
  const [picking, setPicking] = useState(false);
  const [point, setPoint] = useState({ x: 0, y: 0 });
  const [lens, setLens] = useState<Lens | null>(null);
  const source = useRef<PixelSource | null>(null);
  const busy = useRef(false);
  const latest = useRef({ loadSource, onPick });
  latest.current = { loadSource, onPick };

  const cancel = useCallback(() => {
    busy.current = false;
    source.current = null;
    setPicking(false);
    setLens(null);
  }, []);

  const move = useCallback((x: number, y: number) => {
    setPoint({ x, y });
    setLens(source.current ? lensAt(source.current, x, y, LOUPE_SIZE) : null);
  }, []);

  const start = useCallback(
    async (from: { x: number; y: number }) => {
      if (busy.current) return;
      busy.current = true;
      let loaded: PixelSource | null = null;
      try {
        loaded = await latest.current.loadSource();
      } catch {
        loaded = null;
      }
      if (!loaded || !busy.current) {
        busy.current = false;
        return;
      }
      source.current = loaded;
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
      const current = source.current && lensAt(source.current, event.clientX, event.clientY, LOUPE_SIZE);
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
