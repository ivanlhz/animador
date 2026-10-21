import { useEffect, useRef } from 'react';
import { saveAutosave } from '../../persistence/autosave';
import { editorStore, useEditor } from '../../store/useEditor';

const AUTOSAVE_DELAY_MS = 800;
const megabytes = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);

/**
 * Guarda el documento en el navegador poco después de cada cambio: en localStorage y, si no cabe (~5 MB, lo que
 * pasa con una imagen grande), en IndexedDB. Se avisa cuando pasa a IndexedDB y cuando no cabe en ninguno, una vez por racha.
 */
export function useAutosave(): void {
  const document = useEditor((s) => s.history.present);
  const state = useRef<'localStorage' | 'indexedDB' | 'failed'>('localStorage');
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void saveAutosave(document).then((result) => {
        const next = result.where ?? 'failed';
        if (next === state.current) return;
        state.current = next;
        if (result.where === 'indexedDB') {
          editorStore.notify(`El proyecto pesa ${megabytes(result.bytes)} MB y no cabe en localStorage: el autoguardado usa IndexedDB. Sigue siendo buena idea guardar con File > Save`);
        } else if (result.where === null) {
          editorStore.notify(`No se puede autoguardar (${megabytes(result.bytes)} MB; ${result.reason}). Guarda el proyecto con File > Save o perderás los cambios al cerrar`, 'error');
        }
      });
    }, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [document]);
}
