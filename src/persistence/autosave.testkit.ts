// Navegador de mentira para probar el autoguardado: localStorage e IndexedDB persisten, y cada pestaña ve el almacén
// en un modo (sano, colgado o roto). Solo lo usan los tests.
import type { EntryMeta, RecoveryStore } from './autosave';

/** hang: no contesta; fail: todo rechaza; readfail: solo falla leer; writefail: solo falla escribir. */
export type StoreMode = 'ok' | 'hang' | 'fail' | 'readfail' | 'writefail';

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
  /** Cuota de IndexedDB en caracteres de texto: una escritura que la pase rechaza con QuotaExceededError. */
  const limits = { quota: Infinity };

  /** Una vista del almacén para una pestaña: cambia de modo con `view.mode`. */
  function view(initial: StoreMode = 'ok') {
    const misread = new Set<string>();
    const state = { mode: initial, corruptReadBack: false, corruptMigrationWrite: false };
    const read = <T>(op: () => T): Promise<T> => {
      if (state.mode === 'fail' || state.mode === 'readfail') return Promise.reject(new Error('IndexedDB rota'));
      if (state.mode === 'hang') return new Promise<T>((resolve) => waiting.push(() => resolve(op())));
      return Promise.resolve(op());
    };
    const write = (op: () => void): Promise<void> => {
      if (state.mode !== 'ok' && state.mode !== 'readfail') return Promise.reject(new Error('IndexedDB no respondió'));
      try {
        op();
        return Promise.resolve();
      } catch (error) {
        return Promise.reject(error);
      }
    };
    const store: RecoveryStore = {
      list: () => read(() => [...metas.values()]),
      read: (id) =>
        read(() => {
          // La relectura que sigue a una escritura de migración llega corrupta; las demás lecturas, bien.
          if (misread.delete(id)) return 'distinto';
          return texts.get(id) ?? null;
        }),
      write: (meta, text) =>
        write(() => {
          let used = text.length;
          for (const [id, other] of texts) if (id !== meta.id) used += other.length;
          if (used > limits.quota) throw new DOMException('cuota llena', 'QuotaExceededError');
          // Una escritura corrupta de la migración: queda a medias y la relectura no coincide con el origen.
          const migrating = /^legacy-|\.ls$/.test(meta.id);
          if (state.corruptReadBack && migrating) misread.add(meta.id);
          metas.set(meta.id, meta);
          texts.set(meta.id, state.corruptMigrationWrite && migrating ? text.slice(0, 10) : text);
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
  return { items, storage, metas, texts, legacy, limits, view, everything, arrive };
}
