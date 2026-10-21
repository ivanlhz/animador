// Autoguardado del navegador como historial de copias recuperables.
//
// Regla de fondo: el autoguardado NUNCA borra una copia por su estado (qué se abrió, qué se descartó, qué almacén responde).
// Cada sesión del editor (cada pestaña, cada carga de la página) tiene un id y escribe SOLO en su propia entrada de
// IndexedDB; jamás toca la de otra sesión. Las entradas se quitan solo de dos maneras: la poda por política (las más viejas
// que sobren, ver pruneIds, que no toca la de la sesión actual ni la más reciente de las demás) o el borrado explícito del
// usuario en File > Recuperar. Cada regla de borrado automático "inteligente" dejaba algún orden de eventos que perdía datos.
//
// localStorage solo es el respaldo cuando IndexedDB no existe o una escritura falla: una clave por sesión, que el
// siguiente arranque sano mueve a IndexedDB (se escribe, se verifica y solo entonces se quita de localStorage). Lo mismo
// vale para las copias del formato anterior (claves 'animador:autosave' y 'animador:autosave-session' de localStorage,
// 'document' y 'session' de IndexedDB), que se importan como entradas del historial.
import { parseProjectWithNotes, AUTOSAVE_KEY, serializeProject, type ParsedProject } from './projectFile';
import type { AnimDocument } from '../model/types';

export interface EntryMeta {
  /** Id de la sesión que la escribió (una entrada por sesión) o el de una copia importada. */
  id: string;
  savedAt: string;
  /** Nombre del primer artboard, para reconocerla en la lista. */
  name: string;
  bytes: number;
}

/** Almacén del historial (IndexedDB en el navegador; en los tests, uno en memoria). Cada operación puede rechazar o colgarse. */
export interface RecoveryStore {
  list(timeoutMs?: number): Promise<EntryMeta[]>;
  read(id: string, timeoutMs?: number): Promise<string | null>;
  /** Atómico: la entrada con su texto, o nada. */
  write(meta: EntryMeta, text: string): Promise<void>;
  remove(id: string): Promise<void>;
  readLegacy(timeoutMs?: number): Promise<{ key: string; text: string }[]>;
  removeLegacy(key: string): Promise<void>;
}

export const LOCAL_PREFIX = 'animador:autosave:';
const LEGACY_LOCAL_KEYS = [AUTOSAVE_KEY, 'animador:autosave-session'];
const LEGACY_IDB_KEYS = ['document', 'session'];
const SEEN_KEY = 'animador:recovery-seen';

/**
 * Política de poda. 10 sesiones recientes y todo lo de la última semana cubren "perdí lo de ayer" sin crecer sin límite
 * (una entrada por sesión, no por guardado); 200 MB son una fracción de la cuota de IndexedDB (varios GB) y caben ~20
 * proyectos con imágenes grandes. La sesión actual y la más reciente de las demás no se podan nunca, ni por el tope de tamaño.
 */
export const PRUNE_POLICY = { keepRecent: 10, keepDays: 7, maxTotalBytes: 200 * 1024 * 1024 };

/** Tope para que IndexedDB responda: si un navegador la deja colgada, el arranque no puede esperar para siempre. */
export const IDB_TIMEOUT_MS = 1500;
/** Espera de la lectura en segundo plano que busca las copias tras un arranque con IndexedDB caída. */
export const IDB_LATE_TIMEOUT_MS = 60_000;

const DB_NAME = 'animador';
const STORE = 'autosave';

function openDatabase(timeoutMs: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      settled = true;
      reject(new Error(`IndexedDB no respondió en ${timeoutMs} ms`));
    }, timeoutMs);
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      // Si llega tarde, nadie la espera: se cierra para no dejar la conexión abierta (bloquearía futuros upgrades).
      if (settled) return request.result.close();
      settled = true;
      clearTimeout(timer);
      resolve(request.result);
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(request.error ?? new Error('IndexedDB no está disponible'));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error('IndexedDB bloqueada por otra pestaña con una versión anterior abierta'));
    };
  });
}

async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>, timeoutMs = IDB_TIMEOUT_MS): Promise<T> {
  const database = await openDatabase(timeoutMs);
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB rechazó la escritura'));
      transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB abortó la escritura (¿sin cuota?)'));
    });
  } finally {
    database.close();
  }
}

/** El almacén real; undefined si el navegador no tiene IndexedDB (jsdom, modo privado de algunos navegadores). */
export function indexedDbStore(): RecoveryStore | undefined {
  if (typeof indexedDB === 'undefined') return undefined;
  const get = <T>(key: string, timeoutMs?: number) => transact('readonly', (store) => store.get(key) as IDBRequest<T | undefined>, timeoutMs);
  return {
    list: (timeoutMs) => transact('readonly', (store) => store.getAll(IDBKeyRange.bound('meta:', 'meta:￿')) as IDBRequest<EntryMeta[]>, timeoutMs),
    read: async (id, timeoutMs) => (await get<string>(`text:${id}`, timeoutMs)) ?? null,
    write: async (meta, text) =>
      void (await transact('readwrite', (store) => {
        store.put(meta, `meta:${meta.id}`);
        return store.put(text, `text:${meta.id}`);
      })),
    remove: async (id) =>
      void (await transact('readwrite', (store) => {
        store.delete(`meta:${id}`);
        return store.delete(`text:${id}`);
      })),
    readLegacy: async (timeoutMs) => {
      const found: { key: string; text: string }[] = [];
      for (const key of LEGACY_IDB_KEYS) {
        const text = await get<string>(key, timeoutMs);
        if (text) found.push({ key, text });
      }
      return found;
    },
    removeLegacy: async (key) => void (await transact('readwrite', (store) => store.delete(key))),
  };
}

export type AutosaveWhere = 'localStorage' | 'indexedDB';
export type AutosaveResult = { where: AutosaveWhere; bytes: number } | { where: null; bytes: number; reason: string };

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));
const savedAtOf = (text: string) => /"savedAt":\s*"([^"]+)"/.exec(text.slice(0, 400))?.[1] ?? '';

const tryParse = (text: string): ParsedProject | null => {
  try {
    return parseProjectWithNotes(text);
  } catch {
    return null;
  }
};

const newestFirst = <T extends { savedAt: string; id: string }>(entries: T[]) =>
  [...entries].sort((a, b) => b.savedAt.localeCompare(a.savedAt) || b.id.localeCompare(a.id));

/**
 * Qué entradas quitar. Se conservan las `keepRecent` más recientes y todas las de los últimos `keepDays` días; el resto
 * sobra. Si aún se pasa de `maxTotalBytes` se quitan las más viejas. En ningún caso se quita la de la sesión actual ni la
 * más reciente de las demás.
 */
export function pruneIds(entries: EntryMeta[], currentId: string, nowMs: number, policy = PRUNE_POLICY): string[] {
  const sorted = newestFirst(entries);
  const newestOther = sorted.find((e) => e.id !== currentId);
  const isProtected = (e: EntryMeta) => e.id === currentId || e.id === newestOther?.id;
  const cutoff = nowMs - policy.keepDays * 86_400_000;
  const kept = sorted.filter((e, i) => isProtected(e) || i < policy.keepRecent || new Date(e.savedAt).getTime() >= cutoff);
  const doomed = sorted.filter((e) => !kept.includes(e));
  let total = kept.reduce((sum, e) => sum + e.bytes, 0);
  for (const e of [...kept].reverse()) {
    if (total <= policy.maxTotalBytes) break;
    if (isProtected(e)) continue;
    doomed.push(e);
    total -= e.bytes;
  }
  return doomed.map((e) => e.id);
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no respondió en ${ms} ms`)), ms);
    promise.then(
      (value) => (clearTimeout(timer), resolve(value)),
      (error) => (clearTimeout(timer), reject(error)),
    );
  });
}

export interface AutosaveRestore {
  project: ParsedProject | null;
  /** Si IndexedDB no respondió o falló, por qué: puede haber copias que no se han podido ver. */
  warning?: string;
  /** Copias distintas de la abierta que son nuevas desde la última vez que se avisó de ellas. */
  recoverable: number;
  /** Solo si IndexedDB falló: cuántas copias nuevas aparecen cuando una lectura posterior sí responde (0 si no hay o no responde). */
  late?: Promise<number>;
}

export interface RecoverableEntry extends EntryMeta {
  source: AutosaveWhere;
  /** Es la copia que esta sesión va escribiendo. */
  current: boolean;
}

interface LocalEntry {
  key: string;
  text: string;
}

export class Autosave {
  readonly sessionId: string;
  private readonly now: () => string;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly store: RecoveryStore | undefined,
    private readonly storage: Storage | undefined,
    options: { id?: string; now?: () => string } = {},
  ) {
    this.sessionId = options.id ?? globalThis.crypto?.randomUUID?.() ?? `s${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
    this.now = options.now ?? (() => new Date().toISOString());
  }

  private get fallbackKey() {
    return LOCAL_PREFIX + this.sessionId;
  }

  /** Guarda el documento en la entrada de esta sesión y dice dónde, o por qué no cabe. Nunca rechaza. */
  save(document: AnimDocument): Promise<AutosaveResult> {
    const job = this.queue.then(() => this.write(document));
    this.queue = job.catch(() => undefined);
    return job;
  }

  private async write(document: AnimDocument): Promise<AutosaveResult> {
    const savedAt = this.now();
    let text: string;
    try {
      text = serializeProject(document, savedAt);
    } catch (error) {
      return { where: null, bytes: 0, reason: `no se pudo serializar el proyecto (${describe(error)})` };
    }
    const bytes = text.length;
    let reason = 'IndexedDB no está disponible';
    if (this.store) {
      try {
        await this.store.write({ id: this.sessionId, savedAt, name: document.artboards[0]?.name ?? '', bytes }, text);
        this.dropFallback();
        await this.prune();
        return { where: 'indexedDB', bytes };
      } catch (error) {
        reason = `IndexedDB: ${describe(error)}`;
      }
    }
    try {
      if (!this.storage) throw new Error('no está disponible');
      this.storage.setItem(this.fallbackKey, text);
      return { where: 'localStorage', bytes };
    } catch (error) {
      return { where: null, bytes, reason: `${reason}; localStorage: ${describe(error)}` };
    }
  }

  /** El respaldo propio ya está en IndexedDB, más reciente: solo se toca la clave de esta sesión. */
  private dropFallback(): void {
    try {
      this.storage?.removeItem(this.fallbackKey);
    } catch {
      // Se importa y se quita en el próximo arranque.
    }
  }

  private async prune(): Promise<void> {
    try {
      const ids = pruneIds(await this.store!.list(), this.sessionId, Date.parse(this.now()));
      for (const id of ids) await this.store!.remove(id);
    } catch {
      // Podar es opcional: no puede hacer fallar un guardado que ya está escrito.
    }
  }

  private localEntries(): LocalEntry[] {
    const found: LocalEntry[] = [];
    try {
      const storage = this.storage;
      if (!storage) return found;
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key === null || (!key.startsWith(LOCAL_PREFIX) && !LEGACY_LOCAL_KEYS.includes(key))) continue;
        const text = storage.getItem(key);
        if (text) found.push({ key, text });
      }
    } catch {
      // Sin localStorage.
    }
    return found;
  }

  private localMeta({ key, text }: LocalEntry): EntryMeta {
    return this.metaFromText(key, text);
  }

  private metaFromText(id: string, text: string): EntryMeta {
    return { id, savedAt: savedAtOf(text) || this.now(), name: tryParse(text)?.document.artboards[0]?.name ?? '(ilegible)', bytes: text.length };
  }

  /**
   * Pasa a IndexedDB las copias que estén fuera (respaldos de localStorage y claves del formato anterior). Cada una se
   * escribe, se lee de vuelta y solo si coincide se quita del origen. Devuelve la lista del historial.
   */
  private async importAndList(timeoutMs?: number): Promise<EntryMeta[]> {
    const store = this.store!;
    const adopt = async (id: string, text: string, removeSource: () => void | Promise<void>) => {
      await store.write(this.metaFromText(id, text), text);
      if ((await store.read(id, timeoutMs)) === text) await removeSource();
    };
    for (const { key, text } of await store.readLegacy(timeoutMs)) {
      await adopt(`legacy-${key}-${savedAtOf(text)}`, text, () => store.removeLegacy(key));
    }
    for (const entry of this.localEntries()) {
      const id = entry.key.startsWith(LOCAL_PREFIX) ? `${entry.key.slice(LOCAL_PREFIX.length)}.ls` : `legacy-${entry.key}-${savedAtOf(entry.text)}`;
      // Solo se quita lo que se importó: si la pestaña dueña reescribió el respaldo entretanto, se queda para el próximo arranque.
      await adopt(id, entry.text, () => {
        if (this.storage?.getItem(entry.key) === entry.text) this.storage.removeItem(entry.key);
      });
    }
    return store.list(timeoutMs);
  }

  private seen(): string {
    try {
      return this.storage?.getItem(SEEN_KEY) ?? '';
    } catch {
      return '';
    }
  }

  private markSeen(entries: EntryMeta[]): void {
    const newest = newestFirst(entries)[0]?.savedAt;
    if (!newest) return;
    try {
      this.storage?.setItem(SEEN_KEY, newest);
    } catch {
      // Se avisará otra vez.
    }
  }

  private countNew(entries: EntryMeta[], exceptId?: string): number {
    const seen = this.seen();
    return entries.filter((e) => e.id !== exceptId && e.id !== this.sessionId && e.id !== `${this.sessionId}.ls` && e.savedAt > seen).length;
  }

  /**
   * Restaura la entrada más reciente que se pueda leer y cuenta las demás copias nuevas. Nunca rechaza ni espera más de
   * `timeoutMs` a IndexedDB: si se cuelga o falla, el editor arranca con lo que haya en localStorage (o vacío), `warning`
   * lo cuenta y `late` informa si una lectura posterior sí encuentra copias. La sesión guarda en su propia entrada y no toca nada más.
   */
  async restore(timeoutMs = IDB_TIMEOUT_MS): Promise<AutosaveRestore> {
    const candidates: { meta: EntryMeta; source: AutosaveWhere; key?: string }[] = [];
    let warning: string | undefined;
    let late: Promise<number> | undefined;
    if (this.store) {
      try {
        for (const meta of await withTimeout(this.importAndList(timeoutMs), timeoutMs)) candidates.push({ meta, source: 'indexedDB' });
      } catch (error) {
        warning = `No se pudo leer el autoguardado de IndexedDB (${describe(error)}): se arranca sin él. Lo que hagas se guarda en una copia nueva y no toca las anteriores; File > Recuperar las muestra si IndexedDB vuelve.`;
        late = this.importAndList(IDB_LATE_TIMEOUT_MS).then(
          (entries) => {
            const count = this.countNew(entries);
            this.markSeen(entries);
            return count;
          },
          () => 0,
        );
      }
    }
    for (const entry of this.localEntries()) candidates.push({ meta: this.localMeta(entry), source: 'localStorage', key: entry.key });
    let project: ParsedProject | null = null;
    let restoredId: string | undefined;
    for (const { meta, source } of newestFirst(candidates.map((c) => ({ ...c, id: c.meta.id, savedAt: c.meta.savedAt })))) {
      try {
        const text = source === 'indexedDB' ? await withTimeout(this.store!.read(meta.id, timeoutMs), timeoutMs) : this.storage?.getItem(meta.id);
        project = text ? tryParse(text) : null;
      } catch (error) {
        warning ??= `No se pudo leer la copia de ${meta.savedAt} (${describe(error)}).`;
      }
      if (project) {
        restoredId = meta.id;
        break;
      }
    }
    const all = candidates.map((c) => c.meta);
    const recoverable = this.countNew(all, restoredId);
    if (!warning) this.markSeen(all);
    return { project, warning, recoverable, late };
  }

  /** Las copias que hay, de la más reciente a la más antigua, para File > Recuperar. `error` si IndexedDB no respondió. */
  async list(): Promise<{ entries: RecoverableEntry[]; error?: string }> {
    const entries: RecoverableEntry[] = [];
    let error: string | undefined;
    if (this.store) {
      try {
        for (const meta of await this.store.list()) entries.push({ ...meta, source: 'indexedDB', current: meta.id === this.sessionId });
      } catch (caught) {
        error = `No se pudo leer IndexedDB (${describe(caught)}); solo se muestran las copias de respaldo.`;
      }
    }
    for (const entry of this.localEntries()) entries.push({ ...this.localMeta(entry), source: 'localStorage', current: entry.key === this.fallbackKey });
    return { entries: newestFirst(entries), error };
  }

  /** Lee y valida una copia (lanza si no se puede). No cambia nada en los almacenes. */
  async open(entry: RecoverableEntry): Promise<ParsedProject> {
    const text = entry.source === 'indexedDB' ? await this.store?.read(entry.id) : this.storage?.getItem(entry.id);
    if (!text) throw new Error('la copia ya no existe');
    return parseProjectWithNotes(text);
  }

  /** Borrado explícito del usuario: la única forma, junto con la poda, de que una copia desaparezca. */
  async remove(entry: RecoverableEntry): Promise<void> {
    if (entry.source === 'indexedDB') await this.store?.remove(entry.id);
    else this.storage?.removeItem(entry.id);
  }
}

let app: Autosave | undefined;
const instance = () => (app ??= new Autosave(indexedDbStore(), globalThis.localStorage));

export const saveAutosave = (document: AnimDocument) => instance().save(document);
export const restoreAutosave = (timeoutMs?: number) => instance().restore(timeoutMs);
export const listRecoveries = () => instance().list();
export const openRecovery = (entry: RecoverableEntry) => instance().open(entry);
export const removeRecovery = (entry: RecoverableEntry) => instance().remove(entry);

/** Como restoreAutosave, solo el proyecto; null si no hay copia o está corrupta. */
export async function loadAutosave(): Promise<ParsedProject | null> {
  return (await restoreAutosave()).project;
}
