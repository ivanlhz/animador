// Secuencias de arranques fallidos o lentos: la copia buena tiene que poder recuperarse, o avisarse que existe.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDocument } from '../model/factory';
import { restoreAutosave, saveAutosave, SESSION_KEY, type SlotKey, type TextSlot } from './autosave';
import { AUTOSAVE_KEY, serializeProject } from './projectFile';

/** El navegador del usuario entre arranques: localStorage e IndexedDB persisten, el módulo se "reinicia" con restoreAutosave. */
function browser(lsLimit = 1_000_000) {
  const items = new Map<string, string>();
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (value.length > lsLimit) throw new DOMException('QuotaExceededError');
      items.set(key, value);
    },
    removeItem: (key: string) => void items.delete(key),
  } as unknown as Storage;
  const idb: Record<SlotKey, string | null> = { document: null, session: null };
  const waiting: (() => void)[] = [];
  const state = { mode: 'ok' as 'ok' | 'hang' | 'fail' | 'fail-then-ok', reads: 0 };
  const slot: TextSlot = {
    read: (key) => {
      state.reads++;
      if (state.mode === 'hang') return new Promise((resolve) => waiting.push(() => resolve(idb[key])));
      if (state.mode === 'fail' || (state.mode === 'fail-then-ok' && state.reads <= 2)) return Promise.reject(new Error('IndexedDB rota'));
      return Promise.resolve(idb[key]);
    },
    write: async (text, key) => void (idb[key] = text),
    clear: async (key) => void (idb[key] = null),
  };
  return { items, storage, idb, slot, state, arrive: () => waiting.splice(0).forEach((resolve) => resolve()) };
}

const withName = (name: string, savedAt: string, padding = 0) => {
  const document = createDocument();
  document.artboards[0].name = name + 'x'.repeat(padding);
  return { document, text: serializeProject(document).replace(/"savedAt":\s*"[^"]+"/, `"savedAt": "${savedAt}"`) };
};
const nameOf = (project: { document: { artboards: { name: string }[] } } | null | undefined) => project?.document.artboards[0].name.slice(0, 6);
const GOOD_DATE = '2020-01-01T00:00:00.000Z';

/** Arranque 1 colgado: la sesión autoguarda un documento vacío. Devuelve el navegador con IndexedDB ya sana. */
async function hungThenEmptySession() {
  const b = browser();
  b.idb.document = withName('buena-', GOOD_DATE).text;
  b.state.mode = 'hang';
  await restoreAutosave(b.storage, b.slot, 20);
  await saveAutosave(createDocument(), b.storage, b.slot);
  b.state.mode = 'ok';
  return b;
}

describe('secuencias de arranque con IndexedDB en mal estado', () => {
  afterEach(() => vi.useRealTimers());

  it('colgada, la sesión autoguarda un documento vacío y el siguiente arranque sano no pierde la copia buena', async () => {
    const b = browser();
    b.idb.document = withName('buena-', GOOD_DATE).text;
    b.state.mode = 'hang';
    const first = await restoreAutosave(b.storage, b.slot, 20);
    expect(first.project).toBeNull();
    expect(first.warning).toContain('IndexedDB');
    const saved = await saveAutosave(createDocument(), b.storage, b.slot);
    expect(saved).toMatchObject({ where: 'localStorage', session: true });
    expect(b.items.has(AUTOSAVE_KEY)).toBe(false);
    expect(b.idb.document).toContain('buena-');

    b.state.mode = 'ok';
    const second = await restoreAutosave(b.storage, b.slot, 20);
    expect(second.offer?.kind).toBe('conflict');
    expect(nameOf(second.offer?.project)).toBe('buena-');
    expect(nameOf(second.project)).not.toBe('buena-');
  });

  it('mientras el aviso no se resuelve, ni varias sesiones más pisan la copia buena', async () => {
    const b = await hungThenEmptySession();
    const good = b.idb.document;
    for (let boot = 0; boot < 3; boot++) {
      const restored = await restoreAutosave(b.storage, b.slot, 20);
      expect(nameOf(restored.offer?.project)).toBe('buena-');
      await saveAutosave(restored.project!.document, b.storage, b.slot);
    }
    expect(b.idb.document).toBe(good);
  });

  it('al abrir la otra copia, el autoguardado vuelve a la principal y limpia la de sesión', async () => {
    const b = await hungThenEmptySession();
    const { offer } = await restoreAutosave(b.storage, b.slot, 20);
    offer!.keep();
    expect(await saveAutosave(offer!.project.document, b.storage, b.slot)).toMatchObject({ where: 'localStorage' });
    expect(b.items.has(SESSION_KEY)).toBe(false);
    expect(b.idb.document).toBeNull();
    const next = await restoreAutosave(b.storage, b.slot, 20);
    expect(nameOf(next.project)).toBe('buena-');
    expect(next.offer).toBeUndefined();
  });

  it('al descartarla se borra esa copia y no vuelve a avisar', async () => {
    const b = await hungThenEmptySession();
    const { offer, project } = await restoreAutosave(b.storage, b.slot, 20);
    await offer!.discard();
    expect(b.idb.document).toBeNull();
    await saveAutosave(project!.document, b.storage, b.slot);
    expect((await restoreAutosave(b.storage, b.slot, 20)).offer).toBeUndefined();
  });

  it('lenta: llega después del tope y se ofrece abrirla; mientras tanto la sesión no la pisa', async () => {
    const b = browser();
    b.idb.document = withName('buena-', GOOD_DATE).text;
    const good = b.idb.document;
    b.state.mode = 'hang';
    const restored = await restoreAutosave(b.storage, b.slot, 20);
    expect(restored.project).toBeNull();
    await saveAutosave(createDocument(), b.storage, b.slot);
    b.arrive();
    const late = await restored.late;
    expect(late?.kind).toBe('late');
    expect(nameOf(late?.project)).toBe('buena-');
    expect(b.idb.document).toBe(good);
    late!.keep();
    expect(await saveAutosave(late!.project.document, b.storage, b.slot)).toMatchObject({ where: 'localStorage' });
    expect(b.items.has(SESSION_KEY)).toBe(false);
  });

  it('fallo al leer y reintento que sí funciona: la copia llega como aviso de copia tardía', async () => {
    const b = browser();
    b.idb.document = withName('buena-', GOOD_DATE).text;
    b.state.mode = 'fail-then-ok';
    const restored = await restoreAutosave(b.storage, b.slot, 20);
    expect(restored.warning).toContain('rota');
    expect(nameOf((await restored.late)?.project)).toBe('buena-');
  });

  it('descartar la copia tardía borra la de IndexedDB y libera el autoguardado', async () => {
    const b = browser();
    b.idb.document = withName('buena-', GOOD_DATE).text;
    b.state.mode = 'fail-then-ok';
    const late = await (await restoreAutosave(b.storage, b.slot, 20)).late;
    await late!.discard();
    expect(b.idb.document).toBeNull();
    expect(await saveAutosave(createDocument(), b.storage, b.slot)).toMatchObject({ where: 'localStorage' });
    expect(b.items.has(AUTOSAVE_KEY)).toBe(true);
  });

  it('fallo seguido de un proyecto grande que solo cabe en IndexedDB: va a la clave de sesión y la buena sobrevive', async () => {
    const b = browser(5_000);
    b.idb.document = withName('buena-', GOOD_DATE).text;
    const good = b.idb.document;
    b.state.mode = 'fail';
    await restoreAutosave(b.storage, b.slot, 20);
    const big = withName('grande', '2026-06-01T00:00:00.000Z', 20_000).document;
    expect(await saveAutosave(big, b.storage, b.slot)).toMatchObject({ where: 'indexedDB', session: true });
    expect(b.idb.document).toBe(good);

    b.state.mode = 'ok';
    const second = await restoreAutosave(b.storage, b.slot, 20);
    expect(nameOf(second.project)).toBe('grande');
    expect(nameOf(second.offer?.project)).toBe('buena-');
  });

  it('sin otra copia principal, la de sesión se restaura sin conflicto y se limpia al guardar', async () => {
    const b = browser();
    b.items.set(SESSION_KEY, withName('sesion', '2026-06-01T00:00:00.000Z').text);
    const restored = await restoreAutosave(b.storage, b.slot, 20);
    expect(nameOf(restored.project)).toBe('sesion');
    expect(restored.offer).toBeUndefined();
    await saveAutosave(restored.project!.document, b.storage, b.slot);
    expect(b.items.has(SESSION_KEY)).toBe(false);
    expect(b.items.has(AUTOSAVE_KEY)).toBe(true);
  });

  it('el tope de espera se cancela cuando IndexedDB responde a tiempo', async () => {
    vi.useFakeTimers();
    const b = browser();
    await restoreAutosave(b.storage, b.slot, 1500);
    expect(vi.getTimerCount()).toBe(0);
  });
});
