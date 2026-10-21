import { describe, expect, it } from 'vitest';
import { createDocument } from '../model/factory';
import { loadAutosave, saveAutosave, type TextSlot } from './autosave';
import { AUTOSAVE_KEY, serializeProject } from './projectFile';

function memorySlot(options: { failWrites?: boolean } = {}): TextSlot & { value: string | null } {
  const slot = {
    value: null as string | null,
    read: async () => slot.value,
    write: async (text: string) => {
      if (options.failWrites) throw new DOMException('QuotaExceededError');
      slot.value = text;
    },
    clear: async () => {
      slot.value = null;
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
