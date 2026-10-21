// Autoguardado del navegador. localStorage guarda unos 5 MB por origen, y un proyecto con una imagen grande (va en
// base64 dentro del JSON) no cabe: ahí el guardado pasa a IndexedDB, que admite cientos de MB. Solo una de las dos
// copias es la vigente: al escribir en una se borra la otra, y al arrancar manda la más reciente (savedAt).
// Si no cabe en ninguna, se dice (no se pierde en silencio): useAutosave lo avisa.
//
// Protección de la copia que no se pudo leer. Si al arrancar IndexedDB no responde, falla, o hay dos copias en conflicto,
// la sesión NO escribe en las copias principales (la clave de localStorage ni la clave 'document' de IndexedDB): guarda en
// una copia de "sesión sin restaurar" (otra clave de localStorage o la clave 'session' de IndexedDB). Así ni un documento
// vacío ni un proyecto grande pueden destruir la copia buena. La protección dura hasta que el usuario resuelve el aviso
// (abrir o descartar la otra copia); si no lo hace, en el siguiente arranque se restaura la más reciente y se vuelve a
// ofrecer la otra. Nada se elige en silencio.
import { parseProjectWithNotes, AUTOSAVE_KEY, serializeProject, type ParsedProject } from './projectFile';
import type { AnimDocument } from '../model/types';

/** Copia de la sesión que arrancó sin poder leer (o sin resolver) la copia principal. */
export const SESSION_KEY = 'animador:autosave-session';
export type SlotKey = 'document' | 'session';

/** Almacén de dos entradas para el texto del proyecto (IndexedDB en el navegador; en los tests, uno en memoria). */
export interface TextSlot {
  read(key: SlotKey, timeoutMs?: number): Promise<string | null>;
  write(text: string, key: SlotKey): Promise<void>;
  clear(key: SlotKey): Promise<void>;
}

const DB_NAME = 'animador';
const STORE = 'autosave';

/** Tope para que IndexedDB responda al abrir: si un navegador la deja colgada, el arranque no puede esperar para siempre. */
export const IDB_TIMEOUT_MS = 1500;
/** Espera de la segunda lectura en segundo plano, para la copia que llega tarde. */
export const IDB_LATE_TIMEOUT_MS = 60_000;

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
export function indexedDbSlot(): TextSlot | undefined {
  if (typeof indexedDB === 'undefined') return undefined;
  return {
    read: async (key, timeoutMs) => (await transact('readonly', (store) => store.get(key) as IDBRequest<string | undefined>, timeoutMs)) ?? null,
    write: async (text, key) => void (await transact('readwrite', (store) => store.put(text, key))),
    clear: async (key) => void (await transact('readwrite', (store) => store.delete(key))),
  };
}

export type AutosaveWhere = 'localStorage' | 'indexedDB';
export type AutosaveResult =
  | { where: AutosaveWhere; bytes: number; /** true si fue a la copia de sesión sin restaurar y no a la principal. */ session?: true }
  | { where: null; bytes: number; reason: string };

/** Qué almacén guarda ahora la copia vigente: si es IndexedDB, hay que borrarla cuando localStorage vuelva a bastar. */
let current: AutosaveWhere | null = null;
/** Mientras sea true, la sesión solo escribe en la copia de sesión: hay una copia principal sin leer o sin resolver. */
let protectedMode = false;
/** Puede haber una copia de sesión que limpiar cuando se vuelva a guardar en la principal. */
let sessionMayExist = false;
/** Los guardados se encadenan: dos escrituras a IndexedDB a la vez podrían terminar en el orden contrario. */
let queue: Promise<unknown> = Promise.resolve();

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function saveSession(text: string, bytes: number, storage: Storage | undefined, slot: TextSlot | undefined): Promise<AutosaveResult> {
  sessionMayExist = true;
  let reason = 'localStorage no está disponible';
  try {
    if (storage) {
      storage.setItem(SESSION_KEY, text);
      return { where: 'localStorage', bytes, session: true };
    }
  } catch (error) {
    reason = `localStorage: ${describe(error)}`;
  }
  if (!slot) return { where: null, bytes, reason: `${reason}; IndexedDB no está disponible` };
  try {
    await slot.write(text, 'session');
  } catch (error) {
    return { where: null, bytes, reason: `${reason}; IndexedDB: ${describe(error)}` };
  }
  return { where: 'indexedDB', bytes, session: true };
}

/** Quita la copia de sesión cuando la principal ya la sustituye. Si IndexedDB no responde, se reintenta en el siguiente guardado. */
async function dropSession(storage: Storage | undefined, slot: TextSlot | undefined): Promise<void> {
  if (!sessionMayExist) return;
  try {
    storage?.removeItem(SESSION_KEY);
    await slot?.clear('session');
    sessionMayExist = false;
  } catch {
    // Queda como pendiente.
  }
}

async function save(document: AnimDocument, storage: Storage | undefined, slot: TextSlot | undefined): Promise<AutosaveResult> {
  let text: string;
  try {
    text = serializeProject(document);
  } catch (error) {
    return { where: null, bytes: 0, reason: `no se pudo serializar el proyecto (${describe(error)})` };
  }
  const bytes = text.length;
  if (protectedMode) return saveSession(text, bytes, storage, slot);
  let reason = 'localStorage no está disponible';
  try {
    if (storage) {
      storage.setItem(AUTOSAVE_KEY, text);
      if (current === 'indexedDB') await slot?.clear('document').catch(() => undefined);
      current = 'localStorage';
      await dropSession(storage, slot);
      return { where: 'localStorage', bytes };
    }
  } catch (error) {
    reason = `localStorage: ${describe(error)}`;
  }
  if (!slot) return { where: null, bytes, reason: `${reason}; IndexedDB no está disponible` };
  try {
    await slot.write(text, 'document');
  } catch (error) {
    return { where: null, bytes, reason: `${reason}; IndexedDB: ${describe(error)}` };
  }
  // La copia de localStorage (si la hay) es anterior: se quita para que no gane al arrancar.
  try {
    storage?.removeItem(AUTOSAVE_KEY);
  } catch {
    // savedAt decide al arrancar.
  }
  current = 'indexedDB';
  await dropSession(storage, slot);
  return { where: 'indexedDB', bytes };
}

/** Guarda el documento donde quepa y dice dónde, o por qué no cabe en ningún sitio. Nunca rechaza. */
export function saveAutosave(document: AnimDocument, storage: Storage | undefined = globalThis.localStorage, slot: TextSlot | undefined = indexedDbSlot()): Promise<AutosaveResult> {
  const job = queue.then(() => save(document, storage, slot));
  queue = job.catch(() => undefined);
  return job;
}

const savedAtOf = (text: string) => /"savedAt":\s*"([^"]+)"/.exec(text.slice(0, 400))?.[1] ?? '';

/**
 * Otra copia que existe y no es la que se ha abierto: la que no se pudo cargar al arrancar ('late') o la que quedó en
 * conflicto con la restaurada ('conflict'). Mientras no se resuelva, la sesión no pisa ninguna copia principal.
 */
export interface RecoveryOffer {
  kind: 'late' | 'conflict';
  savedAt: string;
  project: ParsedProject;
  /** El usuario la ha abierto: el autoguardado vuelve a escribir en la copia principal. */
  keep(): void;
  /** El usuario la descarta: se borra esa copia y el autoguardado vuelve a la principal. */
  discard(): Promise<void>;
}

export interface AutosaveRestore {
  project: ParsedProject | null;
  /** Si IndexedDB no respondió o falló, por qué: puede haber una copia que no se ha podido recuperar. */
  warning?: string;
  /** Hay otra copia buena distinta de la restaurada: se debe ofrecer abrirla. */
  offer?: RecoveryOffer;
  /** Solo si la lectura de IndexedDB falló: se resuelve si la copia acaba llegando (null si no llega o no hay). */
  late?: Promise<RecoveryOffer | null>;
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

interface Candidate {
  text: string;
  group: 'main' | 'session';
  where: AutosaveWhere;
}

const tryParse = (text: string): ParsedProject | null => {
  try {
    return parseProjectWithNotes(text);
  } catch {
    return null;
  }
};

const newestFirst = (candidates: Candidate[]) => [...candidates].sort((a, b) => savedAtOf(b.text).localeCompare(savedAtOf(a.text)));

function release(): void {
  protectedMode = false;
}

function makeOffer(kind: RecoveryOffer['kind'], candidate: Candidate, project: ParsedProject, storage: Storage | undefined, slot: TextSlot | undefined): RecoveryOffer {
  return {
    kind,
    savedAt: savedAtOf(candidate.text),
    project,
    keep: release,
    discard: async () => {
      if (candidate.where === 'localStorage') storage?.removeItem(candidate.group === 'main' ? AUTOSAVE_KEY : SESSION_KEY);
      else await slot?.clear(candidate.group === 'main' ? 'document' : 'session');
      if (candidate.group === 'main' && candidate.where === 'indexedDB') current = null;
      release();
    },
  };
}

/** La lectura de IndexedDB acabó llegando después del tope: se ofrece la copia más reciente que se pudo leer. */
function lateOffer([document, session]: [string | null, string | null], slot: TextSlot): RecoveryOffer | null {
  const found: Candidate[] = [];
  if (document) {
    found.push({ text: document, group: 'main', where: 'indexedDB' });
    current = 'indexedDB';
  }
  if (session) found.push({ text: session, group: 'session', where: 'indexedDB' });
  for (const candidate of newestFirst(found)) {
    const project = tryParse(candidate.text);
    if (project) return makeOffer('late', candidate, project, undefined, slot);
  }
  return null;
}

/**
 * La copia más reciente entre localStorage e IndexedDB (y la de sesión sin restaurar), ya validada. Nunca rechaza ni espera
 * más de `timeoutMs` a IndexedDB: si se cuelga o falla, se arranca con lo que haya en localStorage (o sin nada), `warning`
 * lo cuenta, `late` entrega la copia si acaba llegando y el autoguardado de la sesión no toca la copia principal.
 */
export async function restoreAutosave(
  storage: Storage | undefined = globalThis.localStorage,
  slot: TextSlot | undefined = indexedDbSlot(),
  timeoutMs = IDB_TIMEOUT_MS,
): Promise<AutosaveRestore> {
  current = null;
  protectedMode = false;
  sessionMayExist = false;
  const candidates: Candidate[] = [];
  let warning: string | undefined;
  let late: Promise<RecoveryOffer | null> | undefined;
  const readLocal = (key: string, group: Candidate['group']) => {
    try {
      const text = storage?.getItem(key);
      if (text) candidates.push({ text, group, where: 'localStorage' });
    } catch {
      // Sin localStorage.
    }
  };
  readLocal(AUTOSAVE_KEY, 'main');
  readLocal(SESSION_KEY, 'session');
  if (slot) {
    const readBoth = (limit?: number) => Promise.all([slot.read('document', limit), slot.read('session', limit)]);
    const pending = readBoth();
    try {
      const [document, session] = await withTimeout(pending, timeoutMs);
      if (document) {
        candidates.push({ text: document, group: 'main', where: 'indexedDB' });
        current = 'indexedDB';
      }
      if (session) candidates.push({ text: session, group: 'session', where: 'indexedDB' });
    } catch (error) {
      protectedMode = true;
      warning = `No se pudo leer el autoguardado de IndexedDB (${describe(error)}): se arranca sin él. Lo que hagas en esta sesión se guarda aparte y no lo pisa.`;
      // Si la lectura sigue pendiente, puede llegar tarde; si ya falló, se reintenta una vez con más paciencia.
      late = pending.catch(() => readBoth(IDB_LATE_TIMEOUT_MS)).then(
        (texts) => lateOffer(texts, slot),
        () => null,
      );
    }
  }
  sessionMayExist = protectedMode || candidates.some((c) => c.group === 'session');
  const sorted = newestFirst(candidates);
  let chosen: Candidate | undefined;
  let project: ParsedProject | null = null;
  for (const candidate of sorted) {
    project = tryParse(candidate.text);
    if (project) {
      chosen = candidate;
      break;
    }
  }
  let offer: RecoveryOffer | undefined;
  if (chosen) {
    for (const other of sorted) {
      const otherProject = other.group === chosen.group ? null : tryParse(other.text);
      if (!otherProject) continue;
      protectedMode = true;
      offer = makeOffer('conflict', other, otherProject, storage, slot);
      break;
    }
  }
  return { project, warning, offer, late };
}

/** Como restoreAutosave, sin el aviso; null si no hay copia o está corrupta. */
export async function loadAutosave(storage?: Storage, slot?: TextSlot): Promise<ParsedProject | null> {
  return (await restoreAutosave(storage, slot)).project;
}
