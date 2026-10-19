import { useEffect } from 'react';
import { editorStore, useEditor } from '../../store/useEditor';

/** Un frame largo (pestaña en segundo plano) no debe saltarse estados enteros. */
const MAX_STEP_SECONDS = 0.1;

/** Bucle de la State Machine en reproducción: un advance por frame del navegador. */
export function useStateMachinePlayback(): void {
  const machineId = useEditor((s) => s.smPlayback?.machineId ?? null);

  useEffect(() => {
    if (!machineId) return;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      editorStore.advanceStateMachine(Math.min(MAX_STEP_SECONDS, (now - last) / 1000));
      last = now;
      raf = requestAnimationFrame(tick);
    };
    // El primer advance (salida de Entry) va con 0, como en el runtime.
    editorStore.advanceStateMachine(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [machineId]);
}
