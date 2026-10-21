import { useEffect, useRef } from 'react';
import { saveAutosave, startNewAutosaveEntry } from '../../persistence/autosave';
import { editorStore, useEditor } from '../../store/useEditor';

const AUTOSAVE_DELAY_MS = 800;
const megabytes = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);

/**
 * Guarda el documento en el navegador poco después de cada cambio, en la entrada de IndexedDB del documento actual (el
 * respaldo es localStorage). No guarda el documento con el que se arrancó: sin cambios no hay copia nueva que tape las
 * anteriores. Al cargar otro documento entero (New, Open, una copia de Recuperar) empieza una entrada nueva y la anterior
 * queda en el historial. Se avisa cuando pasa al respaldo, cuando no cabe en ningún sitio, cuando la poda quita copias
 * viejas y cuando el historial pasa del tope sin poder podar nada que no se haya visto.
 */
export function useAutosave(): void {
  const document = useEditor((s) => s.history.present);
  const epoch = useEditor((s) => s.documentEpoch);
  const initial = useRef(document);
  const lastEpoch = useRef(epoch);
  const state = useRef<'indexedDB' | 'localStorage' | 'failed'>('indexedDB');
  const overflowing = useRef(false);
  useEffect(() => {
    if (epoch !== lastEpoch.current) {
      lastEpoch.current = epoch;
      startNewAutosaveEntry();
    } else if (document === initial.current) return;
    const timer = window.setTimeout(() => {
      void saveAutosave(document).then((result) => {
        const next = result.where ?? 'failed';
        if (next !== state.current) {
          state.current = next;
          if (result.where === 'localStorage') {
            editorStore.notify(
              result.cause === 'quota'
                ? 'IndexedDB está sin espacio: el autoguardado usa el respaldo de localStorage (~5 MB, solo la última copia de este documento). Borra copias que no necesites en File > Recuperar'
                : 'IndexedDB no responde: el autoguardado usa el respaldo de localStorage (~5 MB, solo la última copia de este documento). Sigue siendo buena idea guardar con File > Save',
            );
          } else if (result.where === null) {
            editorStore.notify(`No se puede autoguardar (${megabytes(result.bytes)} MB; ${result.reason}). Guarda el proyecto con File > Save o perderás los cambios al cerrar`, 'error');
          }
        }
        if (result.where === null) return;
        if (result.pruned) editorStore.notify(`Se quitaron ${result.pruned} ${result.pruned === 1 ? 'copia antigua' : 'copias antiguas'} del historial (File > Recuperar)`);
        const over = Boolean(result.overflowBytes);
        if (over && !overflowing.current) {
          editorStore.notify(`El historial de autoguardado ocupa ${megabytes(result.overflowBytes ?? 0)} MB: revisa File > Recuperar y borra lo que no necesites`, 'error');
        }
        overflowing.current = over;
      });
    }, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [document, epoch]);
}
