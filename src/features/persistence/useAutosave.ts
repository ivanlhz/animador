import { useEffect, useRef } from 'react';
import { saveAutosave } from '../../persistence/autosave';
import { editorStore, useEditor } from '../../store/useEditor';

const AUTOSAVE_DELAY_MS = 800;
const megabytes = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);

/**
 * Guarda el documento en el navegador poco después de cada cambio, en la entrada de esta sesión de IndexedDB (el
 * respaldo es localStorage). No guarda el documento con el que se arrancó: sin cambios no hay copia nueva que tape las
 * anteriores. Se avisa cuando pasa al respaldo y cuando no cabe en ningún sitio, una vez por racha.
 */
export function useAutosave(): void {
  const document = useEditor((s) => s.history.present);
  const initial = useRef(document);
  const state = useRef<'indexedDB' | 'localStorage' | 'failed'>('indexedDB');
  useEffect(() => {
    if (document === initial.current) return;
    const timer = window.setTimeout(() => {
      void saveAutosave(document).then((result) => {
        const next = result.where ?? 'failed';
        if (next === state.current) return;
        state.current = next;
        if (result.where === 'localStorage') {
          editorStore.notify('IndexedDB no responde: el autoguardado usa el respaldo de localStorage (~5 MB, solo la última copia de esta sesión). Sigue siendo buena idea guardar con File > Save');
        } else if (result.where === null) {
          editorStore.notify(`No se puede autoguardar (${megabytes(result.bytes)} MB; ${result.reason}). Guarda el proyecto con File > Save o perderás los cambios al cerrar`, 'error');
        }
      });
    }, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [document]);
}
