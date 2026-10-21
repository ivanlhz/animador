// Autoguardado del navegador como historial de copias recuperables.
//
// Regla de fondo: el autoguardado NUNCA borra una copia por su estado (qué se abrió, qué se descartó, qué almacén responde)
// ni una copia con trabajo que el usuario aún no ha visto.
// Cada sesión del editor (cada pestaña, cada carga de la página) tiene un id y escribe SOLO en su propia entrada de
// IndexedDB; jamás toca la de otra sesión. Las entradas se quitan solo de dos maneras: la poda por política (las más viejas
// que sobren y que el usuario ya haya visto, ver pruneIds; nunca la de la sesión actual ni la más reciente de las demás) o el borrado explícito del
// usuario en File > Recuperar. Cada regla de borrado automático "inteligente" dejaba algún orden de eventos que perdía datos.
//
// localStorage solo es el respaldo cuando IndexedDB no existe o una escritura falla: una clave por sesión, que el
// siguiente arranque sano mueve a IndexedDB (se escribe, se verifica y solo entonces se quita de localStorage). Lo mismo
// vale para las copias del formato anterior (claves 'animador:autosave' y 'animador:autosave-session' de localStorage,
// 'document' y 'session' de IndexedDB), que se importan como entradas del historial.
import { parseProjectWithNotes, AUTOSAVE_KEY, serializeProject, type ParsedProject } from './projectFile';
import { createDocument } from '../model/factory';
import type { AnimDocument } from '../model/types';

export interface EntryMeta {
  /** Id de la sesión que la escribió (una entrada por sesión) o el de una copia importada. */
  id: string;
  savedAt: string;
  /** Nombre del primer artboard, para reconocerla en la lista. */
  name: string;
  bytes: number;
  /** El documento es el vacío de createDocument: no vale la pena restaurarlo ni conservarlo. */
  trivial?: boolean;
  /** La sesión que la escribió arrancó sin poder leer el historial (IndexedDB colgada o rota): no se restaura a ciegas. */
  blind?: boolean;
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
 * Política de poda. 10 copias no triviales recientes y todo lo de la última semana cubren "perdí lo de ayer" sin crecer
 * sin límite (una entrada por sesión y documento, no por guardado); 200 MB son una fracción de la cuota de IndexedDB (varios
 * GB) y caben ~20 proyectos con imágenes grandes. Solo se poda lo que el usuario ya vio; si por tamaño habría que podar
 * lo no visto, se avisa en vez de podar.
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
export type AutosaveResult =
  | {
      where: AutosaveWhere;
      bytes: number;
      /** Si fue al respaldo de localStorage, por qué: IndexedDB sin espacio o sin respuesta. */
      cause?: 'quota' | 'unavailable';
      /** Copias antiguas que la poda quitó en este guardado. */
      pruned?: number;
      /** Tamaño del historial si pasa del tope y no se puede podar sin perder copias no vistas. */
      overflowBytes?: number;
    }
  | { where: null; bytes: number; reason: string };

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));
const isQuota = (error: unknown) => (error as { name?: string } | null)?.name === 'QuotaExceededError' || /quota|cuota/i.test(String(error));
const savedAtOf = (text: string) => /"savedAt":\s*"([^"]+)"/.exec(text.slice(0, 400))?.[1] ?? '';

const tryParse = (text: string): ParsedProject | null => {
  try {
    return parseProjectWithNotes(text);
  } catch {
    return null;
  }
};

const ID_LIKE = /^[a-z]+_[a-z0-9]{1,8}$/;
const normalized = (document: AnimDocument) => JSON.stringify(document, (_key, value) => (typeof value === 'string' && ID_LIKE.test(value) ? '#' : value));
const EMPTY_DOCUMENT = normalized(createDocument());

/** Un documento sin nada: equivale al de createDocument salvo por los ids al azar. No vale la pena restaurarlo ni conservarlo. */
export function isTrivialDocument(document: AnimDocument, textLength: number): boolean {
  return textLength < 20_000 && normalized(document) === EMPTY_DOCUMENT;
}

/** Los ids con los que puede aparecer una copia ya abierta tras migrarla a IndexedDB. */
const aliasesOf = (meta: EntryMeta): string[] => {
  if (meta.id.startsWith(LOCAL_PREFIX)) return [meta.id, `${meta.id.slice(LOCAL_PREFIX.length)}.ls`];
  if (LEGACY_LOCAL_KEYS.includes(meta.id)) return [meta.id, `legacy-${meta.id}-${meta.savedAt}`];
  if (meta.id.startsWith('legacy:')) return [meta.id, `legacy-${meta.id.slice('legacy:'.length)}-${meta.savedAt}`];
  return [meta.id];
};

const newestFirst = <T extends { savedAt: string; id: string }>(entries: T[]) =>
  [...entries].sort((a, b) => b.savedAt.localeCompare(a.savedAt) || b.id.localeCompare(a.id));

/** Entradas de una sesión: la primera lleva su id; cada documento nuevo cargado en la sesión, un sufijo; los respaldos, '.ls'. */
const belongsTo = (entryId: string, sessionId: string) => entryId === sessionId || entryId.startsWith(`${sessionId}+`) || entryId.startsWith(`${sessionId}.`);

/**
 * Qué entradas quitar. Reglas, en este orden:
 *  - Las triviales (documento vacío) sobran siempre y no cuentan para `keepRecent`.
 *  - Una copia no trivial que el usuario no ha visto (no marcada en `seen`) no se quita nunca.
 *  - Las vistas se conservan si están entre las `keepRecent` más recientes o son de los últimos `keepDays` días.
 *  - Si aún se pasa de `maxTotalBytes`, se quitan las vistas más viejas; si ni así baja, no se quita nada más y se
 *    devuelve `overflowBytes` para avisar.
 *  - Nunca se quita una entrada de la sesión actual ni la más reciente de las demás.
 */
export function pruneIds(entries: EntryMeta[], sessionId: string, nowMs: number, seen: ReadonlySet<string>, policy = PRUNE_POLICY): { ids: string[]; overflowBytes: number } {
  const sorted = newestFirst(entries);
  const others = sorted.filter((e) => !belongsTo(e.id, sessionId));
  const protectedIds = new Set([others[0]?.id, others.find((e) => !e.trivial)?.id]);
  const isProtected = (e: EntryMeta) => belongsTo(e.id, sessionId) || protectedIds.has(e.id);
  const cutoff = nowMs - policy.keepDays * 86_400_000;
  const kept: EntryMeta[] = [];
  const doomed: EntryMeta[] = [];
  let rank = 0;
  for (const e of sorted) {
    if (e.trivial && !isProtected(e)) doomed.push(e);
    else if (e.trivial) kept.push(e);
    else if (isProtected(e) || !seen.has(e.id) || rank < policy.keepRecent || new Date(e.savedAt).getTime() >= cutoff) {
      kept.push(e);
      rank++;
    } else doomed.push(e);
  }
  let total = kept.reduce((sum, e) => sum + e.bytes, 0);
  for (const e of [...kept].reverse()) {
    if (total <= policy.maxTotalBytes) break;
    if (isProtected(e) || !seen.has(e.id)) continue;
    doomed.push(e);
    total -= e.bytes;
  }
  return { ids: doomed.map((e) => e.id), overflowBytes: total > policy.maxTotalBytes ? total : 0 };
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
  /** Si IndexedDB no respondió o falló, o alguna copia no se pudo migrar: por qué. Puede haber copias que no se han visto. */
  warning?: string;
  /** Copias no triviales, distintas de la abierta, que el usuario aún no ha visto. */
  recoverable: number;
  /** Solo si IndexedDB falló: cuántas copias nuevas aparecen cuando una lectura posterior sí responde (0 si no hay o no responde). */
  late?: Promise<number>;
}

export interface RecoverableEntry extends EntryMeta {
  source: AutosaveWhere;
  /** Es una copia que esta sesión escribe. */
  current: boolean;
}

interface LocalEntry {
  key: string;
  text: string;
}

export class Autosave {
  readonly sessionId: string;
  private entryCount = 0;
  private blind = false;
  private readonly now: () => string;
  private readonly policy: typeof PRUNE_POLICY;
  private queue: Promise<unknown> = Promise.resolve();
  private memorySeen = new Set<string>();

  constructor(
    private readonly store: RecoveryStore | undefined,
    private readonly storage: Storage | undefined,
    options: { id?: string; now?: () => string; policy?: typeof PRUNE_POLICY } = {},
  ) {
    this.policy = options.policy ?? PRUNE_POLICY;
    this.sessionId = options.id ?? globalThis.crypto?.randomUUID?.() ?? `s${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
    this.now = options.now ?? (() => new Date().toISOString());
  }

  /** La entrada que escribe ahora esta sesión. */
  get entryId(): string {
    return this.entryCount === 0 ? this.sessionId : `${this.sessionId}+${this.entryCount}`;
  }

  /** Se carga otro documento (New, Open, una copia de Recuperar): lo que había queda en su entrada y el nuevo empieza otra. */
  startNewEntry(): void {
    this.entryCount++;
  }

  private get fallbackKey() {
    return LOCAL_PREFIX + this.entryId;
  }

  /** Guarda el documento en la entrada actual y dice dónde, o por qué no cabe. Nunca rechaza. */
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
    const meta: EntryMeta = { id: this.entryId, savedAt, name: document.artboards[0]?.name ?? '', bytes, trivial: isTrivialDocument(document, bytes), blind: this.blind || undefined };
    let reason = 'IndexedDB no está disponible';
    let cause: 'quota' | 'unavailable' = 'unavailable';
    if (this.store) {
      try {
        let pruned = 0;
        try {
          await this.store.write(meta, text);
        } catch (error) {
          // Sin espacio: se intenta hacer sitio con la poda (que no toca lo no visto) y se reintenta una vez.
          if (!isQuota(error)) throw error;
          pruned = (await this.prune()).pruned;
          if (pruned === 0) throw error;
          await this.store.write(meta, text);
        }
        this.dropFallback();
        const after = await this.prune();
        return { where: 'indexedDB', bytes, pruned: pruned + after.pruned, overflowBytes: after.overflowBytes || undefined };
      } catch (error) {
        if (isQuota(error)) cause = 'quota';
        reason = isQuota(error) ? `IndexedDB sin espacio (${describe(error)})` : `IndexedDB: ${describe(error)}`;
      }
    }
    try {
      if (!this.storage) throw new Error('no está disponible');
      this.storage.setItem(this.fallbackKey, text);
      return { where: 'localStorage', bytes, cause };
    } catch (error) {
      return { where: null, bytes, reason: `${reason}; localStorage: ${describe(error)}` };
    }
  }

  /** El respaldo de esta entrada ya está en IndexedDB, más reciente: solo se toca su clave. */
  private dropFallback(): void {
    try {
      this.storage?.removeItem(this.fallbackKey);
    } catch {
      // Se importa y se quita en el próximo arranque.
    }
  }

  private async prune(): Promise<{ pruned: number; overflowBytes: number }> {
    try {
      const { ids, overflowBytes } = pruneIds(await this.store!.list(), this.sessionId, Date.parse(this.now()), this.seenSet(), this.policy);
      let pruned = 0;
      for (const id of ids) {
        await this.store!.remove(id);
        pruned++;
      }
      return { pruned, overflowBytes };
    } catch {
      // Podar es opcional: no puede hacer fallar un guardado.
      return { pruned: 0, overflowBytes: 0 };
    }
  }

  private seenSet(): Set<string> {
    try {
      const stored = this.storage?.getItem(SEEN_KEY);
      if (stored) return new Set<string>(JSON.parse(stored));
    } catch {
      // Se usa la memoria de esta sesión.
    }
    return new Set(this.memorySeen);
  }

  /** Marca copias como vistas (avisadas o listadas); solo se recuerdan las que siguen existiendo. */
  private markSeen(ids: string[], existing: string[]): void {
    const alive = new Set(existing);
    const next = [...new Set([...this.seenSet(), ...ids])].filter((id) => alive.has(id));
    this.memorySeen = new Set(next);
    try {
      this.storage?.setItem(SEEN_KEY, JSON.stringify(next));
    } catch {
      // Se avisará otra vez.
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

  /** Los respaldos de localStorage los escribe una sesión que no pudo usar IndexedDB: cuentan como "a ciegas". */
  private metaFromText(id: string, text: string, blind: boolean): EntryMeta {
    const project = tryParse(text);
    return {
      id,
      savedAt: savedAtOf(text) || this.now(),
      name: project?.document.artboards[0]?.name ?? '(ilegible)',
      bytes: text.length,
      trivial: project ? isTrivialDocument(project.document, text.length) : false,
      blind: blind || undefined,
    };
  }

  private localMeta({ key, text }: LocalEntry): EntryMeta {
    return this.metaFromText(key, text, key.startsWith(LOCAL_PREFIX));
  }

  /**
   * Pasa a IndexedDB las copias que estén fuera (respaldos de localStorage y claves del formato anterior). Cada una se
   * escribe, se lee de vuelta y solo si coincide se quita del origen. Si una no se puede migrar (sin espacio, por ejemplo)
   * se anota y se sigue: la restauración no puede fallar por eso. Devuelve la lista del historial.
   */
  private async importAndList(timeoutMs?: number): Promise<{ entries: EntryMeta[]; failures: string[]; stranded: { key: string; text: string }[] }> {
    const store = this.store!;
    const failures: string[] = [];
    const stranded: { key: string; text: string }[] = [];
    const adopt = async (id: string, text: string, blind: boolean, label: string, removeSource: () => void | Promise<void>) => {
      try {
        await store.write(this.metaFromText(id, text, blind), text);
        if ((await store.read(id, timeoutMs)) === text) await removeSource();
        else {
          // Lo escrito no coincide con el origen: el origen se conserva y se reintenta en otro arranque (la misma id se reescribe).
          // No se borra la copia escrita: otra pestaña pudo importar la misma y borrarla aquí perdería la buena.
          failures.push(`La copia de ${label} no se pudo verificar tras migrarla; sigue donde estaba.`);
        }
      } catch (error) {
        failures.push(`No se pudo migrar ${label} ${isQuota(error) ? 'por falta de espacio' : 'a IndexedDB'} (${describe(error)}); sigue donde estaba.`);
      }
    };
    for (const { key, text } of await store.readLegacy(timeoutMs)) {
      const before = failures.length;
      await adopt(`legacy-${key}-${savedAtOf(text)}`, text, false, `la copia antigua "${key}"`, () => store.removeLegacy(key));
      if (failures.length > before) stranded.push({ key, text });
    }
    for (const entry of this.localEntries()) {
      const backup = entry.key.startsWith(LOCAL_PREFIX);
      const id = backup ? `${entry.key.slice(LOCAL_PREFIX.length)}.ls` : `legacy-${entry.key}-${savedAtOf(entry.text)}`;
      // Solo se quita lo que se importó: si la pestaña dueña reescribió el respaldo entretanto, se queda para el próximo arranque.
      await adopt(id, entry.text, backup, `la copia de localStorage "${entry.key}"`, () => {
        if (this.storage?.getItem(entry.key) === entry.text) this.storage.removeItem(entry.key);
      });
    }
    return { entries: await store.list(timeoutMs), failures, stranded };
  }

  /**
   * Restaura y avisa. Regla: se restaura la copia NO TRIVIAL más reciente de una sesión que arrancó viendo el historial;
   * las de sesiones que arrancaron a ciegas (IndexedDB colgada o rota) se ofrecen pero no se restauran a ciegas mientras
   * haya otra (si no hay ninguna, se restaura la más reciente). Se avisa de toda copia no trivial, distinta de la abierta,
   * que no se haya visto todavía (se marca vista al restaurarla o al listarla en File > Recuperar, no al avisar: un aviso tapado no la vuelve podable). Nunca rechaza ni espera más
   * de `timeoutMs` a IndexedDB: si se cuelga o falla, el editor arranca con lo que haya en localStorage (o vacío),
   * `warning` lo cuenta y `late` informa si una lectura posterior sí encuentra copias.
   */
  async restore(timeoutMs = IDB_TIMEOUT_MS): Promise<AutosaveRestore> {
    const candidates: { meta: EntryMeta; source: AutosaveWhere; text?: string }[] = [];
    const warnings: string[] = [];
    let late: Promise<number> | undefined;
    let settleRestored!: (ids: string[]) => void;
    const restoredIds = new Promise<string[]>((resolve) => (settleRestored = resolve));
    if (this.store) {
      try {
        const { entries, failures, stranded } = await withTimeout(this.importAndList(timeoutMs), timeoutMs);
        warnings.push(...failures);
        for (const meta of entries) candidates.push({ meta, source: 'indexedDB' });
        // Copias del formato anterior que no se pudieron migrar: se pueden restaurar desde donde están.
        for (const { key, text } of stranded) candidates.push({ meta: this.metaFromText(`legacy:${key}`, text, false), source: 'indexedDB', text });
      } catch (error) {
        this.blind = true;
        warnings.push(`No se pudo leer el autoguardado de IndexedDB (${describe(error)}): se arranca sin él. Lo que hagas se guarda en una copia nueva y no toca las anteriores; File > Recuperar las muestra si IndexedDB vuelve.`);
        // La lectura posterior sí vio el historial: desde ahora las copias de esta sesión ya no son "a ciegas". Solo se cuenta
        // (no se marca vista) lo que se avisa; la copia que está abierta, aunque llegue migrada con otro id, se da por vista.
        late = Promise.all([this.importAndList(IDB_LATE_TIMEOUT_MS), restoredIds]).then(
          ([{ entries }, mine]) => {
            this.blind = false;
            this.markSeen(mine, entries.map((e) => e.id));
            return this.announceable(entries, mine).length;
          },
          () => 0,
        );
      }
    } else {
      this.blind = true;
    }
    for (const entry of this.localEntries()) candidates.push({ meta: this.localMeta(entry), source: 'localStorage', text: entry.text });
    const nonTrivial = newestFirst(candidates.map((c) => ({ ...c, id: c.meta.id, savedAt: c.meta.savedAt }))).filter((c) => !c.meta.trivial);
    let project: ParsedProject | null = null;
    let restored: EntryMeta | undefined;
    // Primero las de sesiones que veían el historial; las de sesiones a ciegas solo si ninguna de esas se puede leer.
    for (const { meta, source, text: known } of [...nonTrivial.filter((c) => !c.meta.blind), ...nonTrivial.filter((c) => c.meta.blind)]) {
      try {
        const text = known ?? (source === 'indexedDB' ? await withTimeout(this.store!.read(meta.id, timeoutMs), timeoutMs) : this.storage?.getItem(meta.id));
        project = text ? tryParse(text) : null;
      } catch (error) {
        warnings.push(`No se pudo leer la copia de ${meta.savedAt} (${describe(error)}).`);
      }
      if (project) {
        restored = meta;
        break;
      }
    }
    const all = candidates.map((c) => c.meta);
    const mine = restored ? aliasesOf(restored) : [];
    const fresh = this.announceable(all, mine);
    // Solo la copia abierta cuenta como vista. Las avisadas se marcan cuando el usuario mira File > Recuperar (list): un aviso
    // que se tapa o se ignora no las vuelve podables.
    if (warnings.length === 0) this.markSeen(mine, all.map((e) => e.id));
    settleRestored(mine);
    return { project, warning: warnings.join(' ') || undefined, recoverable: fresh.length, late };
  }

  /** Copias no triviales, de otra sesión, distintas de la restaurada y aún sin ver. */
  private announceable(entries: EntryMeta[], restoredIds: string[]): EntryMeta[] {
    const seen = this.seenSet();
    return entries.filter((e) => !e.trivial && !restoredIds.includes(e.id) && !belongsTo(e.id, this.sessionId) && !seen.has(e.id));
  }

  /** Las copias que hay, de la más reciente a la más antigua, para File > Recuperar. Listarlas las marca como vistas. */
  async list(markAsSeen = true): Promise<{ entries: RecoverableEntry[]; error?: string }> {
    const entries: RecoverableEntry[] = [];
    let error: string | undefined;
    const mine = (id: string) => belongsTo(id, this.sessionId);
    if (this.store) {
      try {
        for (const meta of await this.store.list()) entries.push({ ...meta, source: 'indexedDB', current: mine(meta.id) });
        for (const { key, text } of await this.store.readLegacy()) entries.push({ ...this.metaFromText(`legacy:${key}`, text, false), source: 'indexedDB', current: false });
      } catch (caught) {
        error = `No se pudo leer IndexedDB (${describe(caught)}); solo se muestran las copias de respaldo.`;
      }
    }
    for (const entry of this.localEntries()) entries.push({ ...this.localMeta(entry), source: 'localStorage', current: entry.key.startsWith(LOCAL_PREFIX) && mine(entry.key.slice(LOCAL_PREFIX.length)) });
    if (markAsSeen && !error) this.markSeen(entries.map((e) => e.id), entries.map((e) => e.id));
    return { entries: newestFirst(entries), error };
  }

  /** Lee y valida una copia (lanza si no se puede). No cambia nada en los almacenes. */
  async open(entry: RecoverableEntry): Promise<ParsedProject> {
    const legacyKey = entry.id.startsWith('legacy:') ? entry.id.slice('legacy:'.length) : null;
    const text =
      legacyKey !== null
        ? (await this.store?.readLegacy())?.find((l) => l.key === legacyKey)?.text
        : entry.source === 'indexedDB'
          ? await this.store?.read(entry.id)
          : this.storage?.getItem(entry.id);
    if (!text) throw new Error('la copia ya no existe');
    return parseProjectWithNotes(text);
  }

  /** Borrado explícito del usuario: la única forma, junto con la poda de copias ya vistas, de que una copia desaparezca. */
  async remove(entry: RecoverableEntry): Promise<void> {
    if (entry.id.startsWith('legacy:')) await this.store?.removeLegacy(entry.id.slice('legacy:'.length));
    else if (entry.source === 'indexedDB') await this.store?.remove(entry.id);
    else this.storage?.removeItem(entry.id);
  }
}

let app: Autosave | undefined;
const instance = () => (app ??= new Autosave(indexedDbStore(), globalThis.localStorage));

export const saveAutosave = (document: AnimDocument) => instance().save(document);
export const startNewAutosaveEntry = () => instance().startNewEntry();
export const restoreAutosave = (timeoutMs?: number) => instance().restore(timeoutMs);
export const listRecoveries = () => instance().list();
export const openRecovery = (entry: RecoverableEntry) => instance().open(entry);
export const removeRecovery = (entry: RecoverableEntry) => instance().remove(entry);

/** Como restoreAutosave, solo el proyecto; null si no hay copia o está corrupta. */
export async function loadAutosave(): Promise<ParsedProject | null> {
  return (await restoreAutosave()).project;
}
