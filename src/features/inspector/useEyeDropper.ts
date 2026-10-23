import { useCallback, useEffect, useRef, useState } from 'react';
import type { Rgba } from '../../model/types';
import { parseHex } from '../../ui/color';

/** Subconjunto de la API EyeDropper del navegador (Chromium y Electron) que usa el editor. */
interface EyeDropperInstance {
  open(options?: { signal?: AbortSignal }): Promise<{ sRGBHex: string }>;
}
type EyeDropperConstructor = new () => EyeDropperInstance;

const getConstructor = (): EyeDropperConstructor | undefined => (window as unknown as { EyeDropper?: EyeDropperConstructor }).EyeDropper;

export interface EyeDropperApi {
  /** false donde el navegador no ofrece EyeDropper (Firefox, Safari). */
  supported: boolean;
  /** true mientras el selector nativo está abierto. */
  picking: boolean;
  /** Abre el selector nativo (necesita un gesto del usuario). Esc o cerrarlo no entrega nada. */
  pick: () => Promise<void>;
}

/**
 * Cuentagotas del selector de color. EyeDropper devuelve un sRGB opaco, así que el color entregado
 * conserva el alfa de `current`.
 */
export function useEyeDropper(current: Rgba, onPick: (color: Rgba) => void): EyeDropperApi {
  const [picking, setPicking] = useState(false);
  const busy = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const latest = useRef({ current, onPick });
  latest.current = { current, onPick };

  useEffect(() => () => abort.current?.abort(), []);

  const pick = useCallback(async () => {
    const EyeDropper = getConstructor();
    if (!EyeDropper || busy.current) return;
    busy.current = true;
    setPicking(true);
    const controller = new AbortController();
    abort.current = controller;
    try {
      const { sRGBHex } = await new EyeDropper().open({ signal: controller.signal });
      if (controller.signal.aborted) return;
      const alpha = latest.current.current[3];
      const parsed = parseHex(sRGBHex, alpha);
      if (parsed) latest.current.onPick([parsed[0], parsed[1], parsed[2], alpha]);
    } catch {
      // Esc o selector cerrado: se rechaza con AbortError y no cambia nada.
    } finally {
      busy.current = false;
      abort.current = null;
      if (!controller.signal.aborted) setPicking(false);
    }
  }, []);

  return { supported: getConstructor() !== undefined, picking, pick };
}
