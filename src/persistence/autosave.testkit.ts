// Navegador de mentira para probar el autoguardado: localStorage e IndexedDB persisten, y cada pestaña ve el almacén
// en un modo (sano, colgado o roto). Solo lo usan los tests.
import type { EntryMeta, RecoveryStore } from './autosave';

export type StoreMode = 'ok' | 'hang' | 'fail';

export function fakeBrowser(localStorageLimit = 1_000_000) {
  const items = new Map<string, string>();
  const storage = {
    get length() {
      return items.size;
    },
    key: (index: number) => [...items.keys()][index] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (value.length > localStorageLimit) throw new DOMException('QuotaExceededError');
      items.set(key, value);
    },
    removeItem: (key: string) => void items.delete(key),
  } as unknown as Storage;

  const metas = new Map<string, EntryMeta>();
  const texts = new Map<string, string>();
  const legacy = new Map<string, string>();
  const waiting: (() => void)[] = [];

  /** Una vista del almacén para una pestaña: cambia de modo con `view.mode`. */
  function view(initial: StoreMode = 'ok') {
    const state = { mode: initial, corruptReadBack: false };
    const read = <T>(op: () => T): Promise<T> => {
      if (state.mode === 'fail') return Promise.reject(new Error('IndexedDB rota'));
      if (state.mode === 'hang') return new Promise<T>((resolve) => waiting.push(() => resolve(op())));
      return Promise.resolve(op());
    };
    const write = (op: () => void): Promise<void> => {
      if (state.mode !== 'ok') return Promise.reject(new Error('IndexedDB no respondió'));
      op();
      return Promise.resolve();
    };
    const store: RecoveryStore = {
      list: () => read(() => [...metas.values()]),
      read: (id) => read(() => (state.corruptReadBack ? 'distinto' : (texts.get(id) ?? null))),
      write: (meta, text) =>
        write(() => {
          metas.set(meta.id, meta);
          texts.set(meta.id, text);
        }),
      remove: (id) =>
        write(() => {
          metas.delete(id);
          texts.delete(id);
        }),
      readLegacy: () => read(() => [...legacy].map(([key, text]) => ({ key, text }))),
      removeLegacy: (key) => write(() => void legacy.delete(key)),
    };
    return Object.assign(state, { store });
  }

  /** Todos los textos guardados en cualquier sitio (para comprobar que una copia sigue existiendo). */
  const everything = () => [...texts.values(), ...legacy.values(), ...items.values()];
  /** Lo que estaba colgado llega: la vista pasa a sano y las lecturas pendientes se resuelven. */
  const arrive = (v?: { mode: StoreMode }) => {
    if (v) v.mode = 'ok';
    waiting.splice(0).forEach((resolve) => resolve());
  };
  return { items, storage, metas, texts, legacy, view, everything, arrive };
}
