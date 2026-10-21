import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDocument } from '../model/factory';
import { IDB_TIMEOUT_MS, indexedDbSlot, loadAutosave, restoreAutosave, saveAutosave, type SlotKey, type TextSlot } from './autosave';
import { AUTOSAVE_KEY, serializeProject } from './projectFile';

function memorySlot(options: { failWrites?: boolean } = {}): TextSlot & { value: string | null; session: string | null } {
  const slot = {
    value: null as string | null,
    session: null as string | null,
    read: async (key: SlotKey) => (key === 'document' ? slot.value : slot.session),
    write: async (text: string, key: SlotKey) => {
      if (options.failWrites) throw new DOMException('QuotaExceededError');
      if (key === 'document') slot.value = text;
      else slot.session = text;
    },
    clear: async (key: SlotKey) => {
      if (key === 'document') slot.value = null;
      else slot.session = null;
    },
  };
  return slot;
}

/** localStorage de mentira con un tope de caracteres, como los ~5 MB del navegador. */
function limitedStorage(limit: number) {
  const items = new Map<string, string>();
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (value.length > limit) throw new DOMException('QuotaExceededError');
      items.set(key, value);
    },
    removeItem: (key: string) => void items.delete(key),
  } as unknown as Storage;
  return { storage, items };
}

const documentWithPadding = (padding: number) => {
  const document = createDocument();
  document.artboards[0].name = 'x'.repeat(padding);
  return document;
};

describe('autoguardado en el navegador', () => {
  it('si cabe, va a localStorage y no toca IndexedDB', async () => {
    const { storage, items } = limitedStorage(1_000_000);
    const slot = memorySlot();
    const result = await saveAutosave(createDocument(), storage, slot);
    expect(result.where).toBe('localStorage');
    expect(items.has(AUTOSAVE_KEY)).toBe(true);
    expect(slot.value).toBeNull();
  });

  it('si no cabe en localStorage, pasa a IndexedDB y quita la copia vieja de localStorage', async () => {
    const { storage, items } = limitedStorage(5_000);
    items.set(AUTOSAVE_KEY, serializeProject(createDocument()));
    const slot = memorySlot();
    const big = documentWithPadding(20_000);
    const result = await saveAutosave(big, storage, slot);
    expect(result).toMatchObject({ where: 'indexedDB' });
    expect(items.has(AUTOSAVE_KEY)).toBe(false);
    const restored = await loadAutosave(storage, slot);
    expect(restored?.document.artboards[0].name).toBe(big.artboards[0].name);
  });

  it('cuando vuelve a caber en localStorage, se borra la copia de IndexedDB', async () => {
    const { storage } = limitedStorage(5_000);
    const slot = memorySlot();
    await saveAutosave(documentWithPadding(20_000), storage, slot);
    expect(slot.value).not.toBeNull();
    const result = await saveAutosave(createDocument(), storage, slot);
    expect(result.where).toBe('localStorage');
    expect(slot.value).toBeNull();
  });

  it('si no cabe en ninguno, lo dice con el motivo (no se pierde en silencio)', async () => {
    const { storage } = limitedStorage(5_000);
    const result = await saveAutosave(documentWithPadding(20_000), storage, memorySlot({ failWrites: true }));
    expect(result.where).toBeNull();
    expect(result).toMatchObject({ reason: expect.stringContaining('localStorage') });
    expect((result as { reason: string }).reason).toContain('IndexedDB');
    expect(result.bytes).toBeGreaterThan(20_000);
  });

  it('sin IndexedDB y sin cuota en localStorage, avisa en vez de fallar', async () => {
    const { storage } = limitedStorage(5_000);
    const result = await saveAutosave(documentWithPadding(20_000), storage, undefined);
    expect(result.where).toBeNull();
    expect((result as { reason: string }).reason).toContain('IndexedDB no está disponible');
  });

  it('al arrancar manda la copia más reciente de las dos', async () => {
    const { storage, items } = limitedStorage(1_000_000);
    const slot = memorySlot();
    const old = createDocument();
    old.artboards[0].name = 'vieja';
    const recent = createDocument();
    recent.artboards[0].name = 'reciente';
    items.set(AUTOSAVE_KEY, serializeProject(old).replace(/"savedAt": "[^"]+"/, '"savedAt": "2026-01-01T00:00:00.000Z"'));
    slot.value = serializeProject(recent).replace(/"savedAt": "[^"]+"/, '"savedAt": "2026-06-01T00:00:00.000Z"');
    expect((await loadAutosave(storage, slot))?.document.artboards[0].name).toBe('reciente');
  });

  it('si la más reciente está corrupta, sirve la otra; sin ninguna, null', async () => {
    const { storage, items } = limitedStorage(1_000_000);
    const slot = memorySlot();
    items.set(AUTOSAVE_KEY, serializeProject(createDocument()).replace(/"savedAt": "[^"]+"/, '"savedAt": "2026-01-01T00:00:00.000Z"'));
    slot.value = '{"format":"animador","savedAt":"2026-06-01T00:00:00.000Z", corrupto';
    expect(await loadAutosave(storage, slot)).not.toBeNull();
    items.clear();
    expect(await loadAutosave(storage, slot)).toBeNull();
  });

  it('con un IndexedDB que falla al leer, arranca igual', async () => {
    const { storage } = limitedStorage(1_000_000);
    const slot: TextSlot = { read: async () => Promise.reject(new Error('boom')), write: async () => undefined, clear: async () => undefined };
    expect(await loadAutosave(storage, slot)).toBeNull();
  });
});

describe('arranque con IndexedDB colgada, lenta, rota o ausente', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const withLocalCopy = () => {
    const { storage, items } = limitedStorage(1_000_000);
    const document = createDocument();
    document.artboards[0].name = 'de localStorage';
    items.set(AUTOSAVE_KEY, serializeProject(document));
    return storage;
  };
  const neverSlot: TextSlot = { read: () => new Promise<string | null>(() => undefined), write: async () => undefined, clear: async () => undefined };

  it('colgada: arranca a los pocos ms con lo de localStorage y avisa', async () => {
    const started = Date.now();
    const result = await restoreAutosave(withLocalCopy(), neverSlot, 40);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(result.project?.document.artboards[0].name).toBe('de localStorage');
    expect(result.warning).toContain('IndexedDB');
    expect(result.warning).toContain('40 ms');
  });

  it('colgada y sin localStorage: arranca vacío con aviso', async () => {
    const { storage } = limitedStorage(1_000_000);
    const result = await restoreAutosave(storage, neverSlot, 40);
    expect(result.project).toBeNull();
    expect(result.warning).toBeDefined();
  });

  it('lenta pero dentro del tope: se restaura sin aviso', async () => {
    const recent = createDocument();
    recent.artboards[0].name = 'lenta';
    const text = serializeProject(recent);
    const slow: TextSlot = { ...neverSlot, read: () => new Promise((resolve) => setTimeout(() => resolve(text), 30)) };
    const result = await restoreAutosave(limitedStorage(1_000_000).storage, slow, 500);
    expect(result.project?.document.artboards[0].name).toBe('lenta');
    expect(result.warning).toBeUndefined();
  });

  it('con error: arranca con lo de localStorage y avisa del motivo', async () => {
    const broken: TextSlot = { ...neverSlot, read: () => Promise.reject(new Error('boom')) };
    const result = await restoreAutosave(withLocalCopy(), broken, 500);
    expect(result.project).not.toBeNull();
    expect(result.warning).toContain('boom');
  });

  it('ausente: arranca sin avisar', async () => {
    const result = await restoreAutosave(withLocalCopy(), undefined, 500);
    expect(result.project).not.toBeNull();
    expect(result.warning).toBeUndefined();
  });

  describe('indexedDbSlot con un indexedDB falso', () => {
    const stubOpen = (behave: (request: Record<string, unknown>) => void) => {
      const request: Record<string, unknown> = {};
      vi.stubGlobal('indexedDB', { open: () => (queueMicrotask(() => behave(request)), request) });
      return request;
    };
    const callback = (request: Record<string, unknown>, name: string) => (request[name] as (() => void) | undefined)?.();

    it('open que nunca responde: read rechaza al pasar el tope', async () => {
      vi.useFakeTimers();
      stubOpen(() => undefined);
      const outcome = indexedDbSlot()!.read('document').then(() => 'resolvió', (error: Error) => error.message);
      await vi.advanceTimersByTimeAsync(IDB_TIMEOUT_MS + 1);
      expect(await outcome).toContain('no respondió');
    });

    it('open bloqueada por otra pestaña: rechaza enseguida, sin esperar al tope', async () => {
      stubOpen((request) => callback(request, 'onblocked'));
      await expect(indexedDbSlot()!.read('document')).rejects.toThrow('bloqueada');
    });

    it('open con error: rechaza con el error', async () => {
      stubOpen((request) => {
        request.error = new Error('privado');
        callback(request, 'onerror');
      });
      await expect(indexedDbSlot()!.read('document')).rejects.toThrow('privado');
    });

    it('open que llega tarde: se cierra la conexión para no dejarla abierta', async () => {
      vi.useFakeTimers();
      const close = vi.fn();
      const request = stubOpen(() => undefined);
      const outcome = indexedDbSlot()!.read('document').catch(() => 'rechazó');
      await vi.advanceTimersByTimeAsync(IDB_TIMEOUT_MS + 1);
      expect(await outcome).toBe('rechazó');
      request.result = { close };
      callback(request, 'onsuccess');
      expect(close).toHaveBeenCalledOnce();
    });

    it('sin indexedDB no hay almacén', () => {
      vi.stubGlobal('indexedDB', undefined);
      expect(indexedDbSlot()).toBeUndefined();
    });
  });
});
