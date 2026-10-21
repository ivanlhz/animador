// Autoguardado del navegador. localStorage guarda unos 5 MB por origen, y un proyecto con una imagen grande (va en
// base64 dentro del JSON) no cabe: ahí el guardado pasa a IndexedDB, que admite cientos de MB. Solo una de las dos
// copias es la vigente: al escribir en una se borra la otra, y al arrancar manda la más reciente (savedAt).
// Si no cabe en ninguna, se dice (no se pierde en silencio): useAutosave lo avisa.
import { parseProjectWithNotes, AUTOSAVE_KEY, serializeProject, type ParsedProject } from './projectFile';
import type { AnimDocument } from '../model/types';

/** Almacén de una sola entrada para el texto del proyecto (IndexedDB en el navegador; en los tests, uno en memoria). */
export interface TextSlot {
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
  clear(): Promise<void>;
}

const DB_NAME = 'animador';
const STORE = 'autosave';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB no está disponible'));
  });
}

async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase();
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
    read: async () => (await transact('readonly', (store) => store.get('document') as IDBRequest<string | undefined>)) ?? null,
    write: async (text) => void (await transact('readwrite', (store) => store.put(text, 'document'))),
    clear: async () => void (await transact('readwrite', (store) => store.delete('document'))),
  };
}

export type AutosaveWhere = 'localStorage' | 'indexedDB';
export type AutosaveResult = { where: AutosaveWhere; bytes: number } | { where: null; bytes: number; reason: string };

/** Qué almacén guarda ahora la copia vigente: si es IndexedDB, hay que borrarla cuando localStorage vuelva a bastar. */
let current: AutosaveWhere | null = null;
/** Los guardados se encadenan: dos escrituras a IndexedDB a la vez podrían terminar en el orden contrario. */
let queue: Promise<unknown> = Promise.resolve();

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function save(document: AnimDocument, storage: Storage | undefined, slot: TextSlot | undefined): Promise<AutosaveResult> {
  let text: string;
  try {
    text = serializeProject(document);
  } catch (error) {
    return { where: null, bytes: 0, reason: `no se pudo serializar el proyecto (${describe(error)})` };
  }
  const bytes = text.length;
  let reason = 'localStorage no está disponible';
  try {
    if (storage) {
      storage.setItem(AUTOSAVE_KEY, text);
      if (current === 'indexedDB') await slot?.clear().catch(() => undefined);
      current = 'localStorage';
      return { where: 'localStorage', bytes };
    }
  } catch (error) {
    reason = `localStorage: ${describe(error)}`;
  }
  if (!slot) return { where: null, bytes, reason: `${reason}; IndexedDB no está disponible` };
  try {
    await slot.write(text);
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
  return { where: 'indexedDB', bytes };
}

/** Guarda el documento donde quepa y dice dónde, o por qué no cabe en ningún sitio. Nunca rechaza. */
export function saveAutosave(document: AnimDocument, storage: Storage | undefined = globalThis.localStorage, slot: TextSlot | undefined = indexedDbSlot()): Promise<AutosaveResult> {
  const job = queue.then(() => save(document, storage, slot));
  queue = job.catch(() => undefined);
  return job;
}

const savedAtOf = (text: string) => /"savedAt":\s*"([^"]+)"/.exec(text.slice(0, 400))?.[1] ?? '';

/** La copia más reciente entre localStorage e IndexedDB, ya validada; null si no hay o está corrupta. Nunca rechaza. */
export async function loadAutosave(storage: Storage | undefined = globalThis.localStorage, slot: TextSlot | undefined = indexedDbSlot()): Promise<ParsedProject | null> {
  const candidates: string[] = [];
  try {
    const text = storage?.getItem(AUTOSAVE_KEY);
    if (text) candidates.push(text);
  } catch {
    // Sin localStorage.
  }
  try {
    const text = await slot?.read();
    if (text) {
      candidates.push(text);
      current = 'indexedDB';
    }
  } catch {
    // Sin IndexedDB.
  }
  // La más reciente primero; si la primera está corrupta, la otra todavía sirve.
  candidates.sort((a, b) => savedAtOf(b).localeCompare(savedAtOf(a)));
  for (const text of candidates) {
    try {
      return parseProjectWithNotes(text);
    } catch {
      // Se prueba con la siguiente.
    }
  }
  return null;
}
