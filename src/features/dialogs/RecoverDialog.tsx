import { useEffect, useState } from 'react';
import { listRecoveries, openRecovery, removeRecovery, type RecoverableEntry } from '../../persistence/autosave';
import { editorStore } from '../../store/useEditor';

const sizeLabel = (chars: number) => (chars >= 1_048_576 ? `${(chars / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(chars / 1024))} KB`);
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** File > Recuperar: las copias de autoguardado que hay. Abrir no borra nada; borrar pide confirmación aquí mismo. */
export function RecoverDialog() {
  const [entries, setEntries] = useState<RecoverableEntry[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const reload = () =>
    listRecoveries().then(
      ({ entries: found, error }) => {
        setEntries(found);
        setProblem(error ?? null);
      },
      (error) => setProblem(message(error)),
    );
  useEffect(() => {
    void reload();
  }, []);

  const open = async (entry: RecoverableEntry) => {
    try {
      const project = await openRecovery(entry);
      editorStore.replaceDocumentUndoable(project.document);
      editorStore.openDialog(null);
      editorStore.notify(project.notes.length ? `Copia abierta (Ctrl+Z vuelve a lo anterior). ${project.notes.join(' ')}` : 'Copia abierta: Ctrl+Z vuelve a lo anterior', project.notes.length ? 'error' : 'info');
    } catch (error) {
      setProblem(`No se pudo abrir la copia (${message(error)})`);
    }
  };

  const remove = async (entry: RecoverableEntry) => {
    try {
      await removeRecovery(entry);
      setConfirming(null);
      await reload();
    } catch (error) {
      setProblem(`No se pudo borrar la copia (${message(error)})`);
    }
  };

  return (
    <div className="recover">
      <p className="recover__help">Se guarda una copia por sesión del editor y nunca se borra sola, salvo las más antiguas cuando hay muchas. Abrir una la carga con un paso de deshacer.</p>
      {problem && <p className="recover__problem">{problem}</p>}
      {entries === null && !problem && <p>Leyendo…</p>}
      {entries?.length === 0 && <p>No hay copias.</p>}
      <ul className="recover__list">
        {entries?.map((entry) => (
          <li key={`${entry.source}:${entry.id}`} className="recover__row">
            <span className="recover__when">{new Date(entry.savedAt).toLocaleString('es-ES')}</span>
            <span className="recover__name">{entry.name || '(sin nombre)'}</span>
            <span className="recover__size">{sizeLabel(entry.bytes)}</span>
            <span className="recover__tag">{entry.current ? 'esta sesión' : entry.source === 'localStorage' ? 'respaldo' : ''}</span>
            {confirming === entry.id ? (
              <>
                <button className="btn" onClick={() => void remove(entry)}>
                  Borrar para siempre
                </button>
                <button className="btn btn--ghost" onClick={() => setConfirming(null)}>
                  Cancelar
                </button>
              </>
            ) : (
              <>
                <button className="btn btn--primary" onClick={() => void open(entry)}>
                  Abrir
                </button>
                <button className="btn btn--ghost" onClick={() => setConfirming(entry.id)}>
                  Borrar
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
