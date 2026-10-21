import { useEffect, useRef } from 'react';
import { noteEdit, saveAutosave } from '../../persistence/autosave';
import { editorStore, useEditor } from '../../store/useEditor';

const AUTOSAVE_DELAY_MS = 800;
const megabytes = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);

/**
 * Guarda el documento en el navegador poco después de cada cambio: en localStorage y, si no cabe (~5 MB, lo que
 * pasa con una imagen grande), en IndexedDB. Se avisa cuando pasa a IndexedDB y cuando no cabe en ninguno, una vez por racha.
 */
export function useAutosave(): void {
  const history = useEditor((s) => s.history);
  const document = history.present;
  const previous = useRef(history);
  const state = useRef<'localStorage' | 'indexedDB' | 'failed'>('localStorage');
  useEffect(() => {
    // Una edición real (no deshacer ni rehacer) es lo que permite escribir sobre la copia que Abrirlo acaba de abrir.
    const before = previous.current;
    previous.current = history;
    if (before !== history) noteEdit(document, history.present === before.past[before.past.length - 1] || history.present === before.future[0]);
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
  }, [history, document]);
}
