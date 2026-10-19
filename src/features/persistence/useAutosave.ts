import { useEffect, useRef } from 'react';
import { writeAutosave } from '../../persistence/projectFile';
import { editorStore, useEditor } from '../../store/useEditor';

const AUTOSAVE_DELAY_MS = 800;

/** Guarda el documento en localStorage poco después de cada cambio. */
export function useAutosave(): void {
  const document = useEditor((s) => s.history.present);
  const warned = useRef(false);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const ok = writeAutosave(document);
      if (!ok && !warned.current) {
        warned.current = true;
        editorStore.notify('No se puede autoguardar en este navegador: guarda el proyecto a mano', 'error');
      }
    }, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [document]);
}
