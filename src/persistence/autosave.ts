// Autoguardado del navegador. localStorage guarda unos 5 MB por origen, y un proyecto con una imagen grande (va en
// base64 dentro del JSON) no cabe: ahí el guardado pasa a IndexedDB, que admite cientos de MB. Solo una de las dos
// copias es la vigente: al escribir en una se borra la otra, y al arrancar manda la más reciente (savedAt).
// Si no cabe en ninguna, se dice (no se pierde en silencio): useAutosave lo avisa.
//
// Protección de la copia que no se pudo leer. Si al arrancar IndexedDB no responde, falla, o hay dos copias en conflicto,
// la sesión NO escribe en las copias principales (la clave de localStorage ni la clave 'document' de IndexedDB): guarda en
// una copia de "sesión sin restaurar" (otra clave de localStorage o la clave 'session' de IndexedDB). Así ni un documento
// vacío ni un proyecto grande pueden destruir la copia buena. La protección dura hasta que el usuario resuelve cada aviso
// (abrir o descartar) y, si abrió una, hasta que hace una edición real (deshacer para comparar no la borra); si no
// responde, en el siguiente arranque se restaura la más reciente y se vuelven a ofrecer las otras. Nada se elige en silencio.
//
// Límite con varias pestañas: comparten las claves de sesión. Una pestaña solo borra una copia de sesión si es una que ella
// escribió o que encontró al arrancar, pero dos pestañas protegidas a la vez se pisan entre sí la copia de sesión.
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
/** La lectura de IndexedDB falló y todavía no se sabe si hay una copia sin leer. */
let unreadable = false;
/** Copias ofrecidas al usuario que aún no ha abierto ni descartado. */
let pendingOffers = 0;
/** El usuario abrió una copia (Abrirlo) y aún no ha hecho una edición real: deshacer para comparar no puede borrarla. */
let awaitingEdit = false;
/** El documento que dejó Abrirlo: el cambio de documento que provoca la propia apertura no cuenta como edición. */
let openedDocument: AnimDocument | null = null;
/** Mientras sea true, la sesión solo escribe en la copia de sesión: hay una copia principal sin leer o sin resolver. */
const isProtected = () => unreadable || pendingOffers > 0 || awaitingEdit;
/** Puede haber una copia de sesión que limpiar cuando se vuelva a guardar en la principal. */
let sessionMayExist = false;
/** Textos de copia de sesión que son de esta pestaña: la última que escribió y las que encontró (y ofreció) al arrancar. */
let lastSessionWritten: string | null = null;
let bootSessions: string[] = [];
const isOwnSession = (text: string) => text === lastSessionWritten || bootSessions.includes(text);
/** Los guardados se encadenan: dos escrituras a IndexedDB a la vez podrían terminar en el orden contrario. */
let queue: Promise<unknown> = Promise.resolve();

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function saveSession(text: string, bytes: number, storage: Storage | undefined, slot: TextSlot | undefined): Promise<AutosaveResult> {
  sessionMayExist = true;
  let reason = 'localStorage no está disponible';
  try {
    if (storage) {
      storage.setItem(SESSION_KEY, text);
      lastSessionWritten = text;
      return { where: 'localStorage', bytes, session: true };
    }
  } catch (error) {
    reason = `localStorage: ${describe(error)}`;
  }
  if (!slot) return { where: null, bytes, reason: `${reason}; IndexedDB no está disponible` };
  try {
    await slot.write(text, 'session');
    lastSessionWritten = text;
  } catch (error) {
    return { where: null, bytes, reason: `${reason}; IndexedDB: ${describe(error)}` };
  }
  return { where: 'indexedDB', bytes, session: true };
}

/**
 * Quita la copia de sesión cuando la principal ya la sustituye, pero solo si es de esta pestaña. Si IndexedDB no
 * responde, se reintenta en el siguiente guardado.
 */
async function dropSession(storage: Storage | undefined, slot: TextSlot | undefined): Promise<void> {
  if (!sessionMayExist) return;
  try {
    const local = storage?.getItem(SESSION_KEY);
    if (local != null && isOwnSession(local)) storage?.removeItem(SESSION_KEY);
    const stored = await slot?.read('session');
    if (stored != null && isOwnSession(stored)) await slot?.clear('session');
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
  if (isProtected()) return saveSession(text, bytes, storage, slot);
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
  /** El usuario la ha abierto como `opened`: la protección sigue hasta que haga una edición real (ver noteEdit). */
  keep(opened: AnimDocument): void;
  /** El usuario la descarta: se borra esa copia. Rechaza si no se pudo borrar (entonces sigue sin resolver). */
  discard(): Promise<void>;
}

/** El usuario cambió el documento: si no es deshacer ni rehacer, ya no hace falta conservar la copia que acaba de abrir. */
export function noteEdit(document: AnimDocument, isUndoOrRedo: boolean): void {
  if (isUndoOrRedo || document === openedDocument) return;
  awaitingEdit = false;
  openedDocument = null;
}

export interface AutosaveRestore {
  project: ParsedProject | null;
  /** Si IndexedDB no respondió o falló, por qué: puede haber una copia que no se ha podido recuperar. */
  warning?: string;
  /** Otras copias buenas distintas de la restaurada: se deben ofrecer, una tras otra. */
  offers: RecoveryOffer[];
  /**
   * Solo si la lectura de IndexedDB falló: lo que entregue la lectura siguiente (más paciente) o, si el almacén
   * vuelve a fallar, null. Si llega vacía, se libera la protección.
   */
  late?: Promise<RecoveryOffer[] | null>;
}

/**
 * Tope propio de restoreAutosave para cualquier TextSlot. El de IndexedDB ya rechaza a los 1,5 s por su cuenta, así que en
 * producción lo normal es que rechace antes este; el tope solo manda con un almacén que se quede colgado sin rechazar.
 */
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

function makeOffer(kind: RecoveryOffer['kind'], candidate: Candidate, project: ParsedProject, storage: Storage | undefined, slot: TextSlot | undefined): RecoveryOffer {
  pendingOffers++;
  if (candidate.group === 'session') bootSessions.push(candidate.text);
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    pendingOffers--;
  };
  return {
    kind,
    savedAt: savedAtOf(candidate.text),
    project,
    keep: (opened) => {
      settle();
      awaitingEdit = true;
      openedDocument = opened;
    },
    discard: async () => {
      if (candidate.where === 'localStorage') storage?.removeItem(candidate.group === 'main' ? AUTOSAVE_KEY : SESSION_KEY);
      else await slot?.clear(candidate.group === 'main' ? 'document' : 'session');
      if (candidate.group === 'main' && candidate.where === 'indexedDB') current = null;
      settle();
    },
  };
}

/**
 * Las copias que hay que ofrecer: la más reciente de cada grupo (principal y sesión) que no sea la restaurada. Una sola
 * regla para el arranque y para la copia que llega tarde (entonces no hay restaurada y salen las dos, la principal primero).
 */
function planOffers(kind: RecoveryOffer['kind'], candidates: Candidate[], storage: Storage | undefined, slot: TextSlot | undefined, chosen?: Candidate): RecoveryOffer[] {
  const offers: RecoveryOffer[] = [];
  for (const group of ['main', 'session'] as const) {
    if (chosen?.group === group) continue;
    for (const candidate of newestFirst(candidates.filter((c) => c.group === group))) {
      const project = tryParse(candidate.text);
      if (!project) continue;
      offers.push(makeOffer(kind, candidate, project, storage, slot));
      break;
    }
  }
  return offers;
}

/**
 * La copia más reciente entre localStorage e IndexedDB (y la de sesión sin restaurar), ya validada. Nunca rechaza ni espera
 * más de `timeoutMs` a IndexedDB: si se cuelga o falla, se arranca con lo que haya en localStorage (o sin nada), `warning`
 * lo cuenta, `late` entrega las copias si acaban llegando y el autoguardado de la sesión no toca la copia principal.
 */
export async function restoreAutosave(
  storage: Storage | undefined = globalThis.localStorage,
  slot: TextSlot | undefined = indexedDbSlot(),
  timeoutMs = IDB_TIMEOUT_MS,
): Promise<AutosaveRestore> {
  current = null;
  unreadable = false;
  pendingOffers = 0;
  awaitingEdit = false;
  openedDocument = null;
  sessionMayExist = false;
  lastSessionWritten = null;
  bootSessions = [];
  const candidates: Candidate[] = [];
  let warning: string | undefined;
  let late: Promise<RecoveryOffer[] | null> | undefined;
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
      unreadable = true;
      warning = `No se pudo leer el autoguardado de IndexedDB (${describe(error)}): se arranca sin él. Lo que hagas en esta sesión se guarda aparte y no lo pisa.`;
      // En producción la primera lectura ya rechazó (tope de transact) y esta es la lectura paciente; con un almacén
      // colgado que luego responde, es la propia primera. Las dos acaban en las mismas copias ofrecidas.
      late = pending.catch(() => readBoth(IDB_LATE_TIMEOUT_MS)).then(
        ([document, session]) => {
          const found: Candidate[] = [];
          if (document) {
            found.push({ text: document, group: 'main', where: 'indexedDB' });
            current = 'indexedDB';
          }
          if (session) found.push({ text: session, group: 'session', where: 'indexedDB' });
          unreadable = false;
          return planOffers('late', found, undefined, slot);
        },
        () => null,
      );
    }
  }
  sessionMayExist = unreadable || candidates.some((c) => c.group === 'session');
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
  if (chosen?.group === 'session') bootSessions.push(chosen.text);
  const offers = chosen ? planOffers('conflict', candidates, storage, slot, chosen) : [];
  return { project, warning, offers, late };
}

/** Como restoreAutosave, sin el aviso; null si no hay copia o está corrupta. */
export async function loadAutosave(storage?: Storage, slot?: TextSlot): Promise<ParsedProject | null> {
  return (await restoreAutosave(storage, slot)).project;
}
