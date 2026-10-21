import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDocument } from '../model/factory';
import { Autosave, IDB_TIMEOUT_MS, LOCAL_PREFIX, indexedDbStore, pruneIds, type EntryMeta } from './autosave';
import { fakeBrowser } from './autosave.testkit';
import { AUTOSAVE_KEY, serializeProject } from './projectFile';

const named = (name: string) => {
  const document = createDocument();
  document.artboards[0].name = name;
  return document;
};
const nameOf = (project: { document: { artboards: { name: string }[] } } | null) => project?.document.artboards[0].name;
let tick = 0;
const clock = () => new Date(Date.UTC(2026, 5, 1, 0, 0, tick++)).toISOString();
const session = (b: ReturnType<typeof fakeBrowser>, id: string, mode: 'ok' | 'hang' | 'fail' = 'ok') => {
  const view = b.view(mode);
  return { view, tab: new Autosave(view.store, b.storage, { id, now: clock }) };
};

describe('guardado en el historial', () => {
  it('cada sesión escribe solo su entrada, la reescribe y no usa localStorage', async () => {
    const b = fakeBrowser();
    const a = session(b, 'A').tab;
    const c = session(b, 'C').tab;
    expect(await a.save(named('a1'))).toMatchObject({ where: 'indexedDB' });
    await a.save(named('a2'));
    await c.save(named('c1'));
    expect([...b.metas.keys()].sort()).toEqual(['A', 'C']);
    expect(b.texts.get('A')).toContain('a2');
    expect(b.texts.get('C')).toContain('c1');
    expect(b.metas.get('A')).toMatchObject({ name: 'a2' });
    expect([...b.items.keys()]).toEqual([]);
  });

  it('si IndexedDB falla, el respaldo es una clave de localStorage propia de la sesión', async () => {
    const b = fakeBrowser();
    const a = session(b, 'A', 'fail').tab;
    expect(await a.save(named('a1'))).toMatchObject({ where: 'localStorage' });
    expect([...b.items.keys()]).toEqual([`${LOCAL_PREFIX}A`]);
    expect(b.metas.size).toBe(0);
  });

  it('sin IndexedDB, el respaldo sirve para guardar y para restaurar', async () => {
    const b = fakeBrowser();
    const a = new Autosave(undefined, b.storage, { id: 'A', now: clock });
    expect(await a.save(named('sin-idb'))).toMatchObject({ where: 'localStorage' });
    const next = new Autosave(undefined, b.storage, { id: 'B', now: clock });
    expect(nameOf((await next.restore()).project)).toBe('sin-idb');
  });

  it('si no cabe en ningún sitio, dice por qué', async () => {
    const b = fakeBrowser(100);
    const result = await session(b, 'A', 'fail').tab.save(named('x'));
    expect(result.where).toBeNull();
    expect((result as { reason: string }).reason).toContain('IndexedDB');
    expect((result as { reason: string }).reason).toContain('localStorage');
  });

  it('cuando IndexedDB vuelve, el guardado quita el respaldo propio pero no el de otra sesión', async () => {
    const b = fakeBrowser();
    const a = session(b, 'A', 'fail');
    await a.tab.save(named('a1'));
    b.items.set(`${LOCAL_PREFIX}OTRA`, serializeProject(named('otra')));
    a.view.mode = 'ok';
    await a.tab.save(named('a2'));
    expect([...b.items.keys()]).toEqual([`${LOCAL_PREFIX}OTRA`]);
  });
});

describe('arranque', () => {
  it('restaura la entrada más reciente y avisa de las demás una sola vez', async () => {
    const b = fakeBrowser();
    await session(b, 'A').tab.save(named('vieja'));
    await session(b, 'B').tab.save(named('reciente'));
    const first = await session(b, 'C').tab.restore();
    expect(nameOf(first.project)).toBe('reciente');
    expect(first.recoverable).toBe(1);
    expect((await session(b, 'D').tab.restore()).recoverable).toBe(0);
  });

  it('si la más reciente está corrupta, sirve la anterior', async () => {
    const b = fakeBrowser();
    await session(b, 'A').tab.save(named('buena'));
    b.metas.set('Z', { id: 'Z', savedAt: '2030-01-01T00:00:00.000Z', name: 'rota', bytes: 5 });
    b.texts.set('Z', '{corrupto');
    expect(nameOf((await session(b, 'C').tab.restore()).project)).toBe('buena');
  });

  it('sin copias arranca vacío y sin aviso', async () => {
    const result = await session(fakeBrowser(), 'A').tab.restore();
    expect(result).toMatchObject({ project: null, recoverable: 0 });
    expect(result.warning).toBeUndefined();
  });

  it('colgada: arranca pronto con el respaldo de localStorage, avisa, y la sesión no toca las copias', async () => {
    const b = fakeBrowser();
    await session(b, 'A').tab.save(named('buena'));
    const before = [...b.texts.entries()];
    const hung = session(b, 'B', 'hang');
    const started = Date.now();
    const restored = await hung.tab.restore(20);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(restored.project).toBeNull();
    expect(restored.warning).toContain('IndexedDB');
    expect(await hung.tab.save(named('vacia'))).toMatchObject({ where: 'localStorage' });
    expect([...b.texts.entries()]).toEqual(before);
  });

  it('colgada y luego llega: late cuenta las copias', async () => {
    const b = fakeBrowser();
    await session(b, 'A').tab.save(named('buena'));
    const hung = session(b, 'B', 'hang');
    const restored = await hung.tab.restore(20);
    b.arrive(hung.view);
    expect(await restored.late).toBe(1);
  });

  it('colgada que nunca llega: late no se resuelve en falso y la copia sigue en el almacén', async () => {
    const b = fakeBrowser();
    await session(b, 'A').tab.save(named('buena'));
    const failed = session(b, 'B', 'fail');
    const restored = await failed.tab.restore(20);
    expect(await restored.late).toBe(0);
    expect(b.texts.get('A')).toContain('buena');
  });

  it('un tope que se cumple a tiempo no deja temporizadores', async () => {
    vi.useFakeTimers();
    try {
      await session(fakeBrowser(), 'A').tab.restore(1500);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('migración de las copias del formato anterior', () => {
  const legacyText = (name: string, savedAt: string) => serializeProject(named(name), savedAt);

  it('las importa como entradas, verifica y solo entonces quita el origen', async () => {
    const b = fakeBrowser();
    b.legacy.set('document', legacyText('idb-doc', '2026-01-01T00:00:00.000Z'));
    b.legacy.set('session', legacyText('idb-sesion', '2026-02-01T00:00:00.000Z'));
    b.items.set(AUTOSAVE_KEY, legacyText('ls-vieja', '2026-03-01T00:00:00.000Z'));
    const restored = await session(b, 'A').tab.restore();
    expect(nameOf(restored.project)).toBe('ls-vieja');
    expect(restored.recoverable).toBe(2);
    expect(b.legacy.size).toBe(0);
    expect(b.items.has(AUTOSAVE_KEY)).toBe(false);
    expect([...b.metas.values()].map((m) => m.name).sort()).toEqual(['idb-doc', 'idb-sesion', 'ls-vieja']);
  });

  it('si la lectura de vuelta no coincide, el origen se conserva', async () => {
    const b = fakeBrowser();
    b.legacy.set('document', legacyText('idb-doc', '2026-01-01T00:00:00.000Z'));
    b.items.set(AUTOSAVE_KEY, legacyText('ls', '2026-03-01T00:00:00.000Z'));
    const view = b.view('ok');
    view.corruptReadBack = true;
    await new Autosave(view.store, b.storage, { id: 'A', now: clock }).restore();
    expect(b.legacy.size).toBe(1);
    expect(b.items.has(AUTOSAVE_KEY)).toBe(true);
  });

  it('si IndexedDB no responde, no se toca nada', async () => {
    const b = fakeBrowser();
    b.legacy.set('document', legacyText('idb-doc', '2026-01-01T00:00:00.000Z'));
    const { tab } = session(b, 'A', 'hang');
    await tab.restore(20);
    expect(b.legacy.size).toBe(1);
  });

  it('el respaldo de otra pestaña que se reescribió durante la importación no se pierde', async () => {
    const b = fakeBrowser();
    const key = `${LOCAL_PREFIX}OTRA`;
    b.items.set(key, serializeProject(named('v1')));
    const view = b.view('ok');
    const realRead = view.store.read;
    view.store.read = async (id, t) => {
      b.items.set(key, serializeProject(named('v2')));
      return realRead(id, t);
    };
    await new Autosave(view.store, b.storage, { id: 'A', now: clock }).restore();
    expect(b.items.get(key)).toContain('v2');
    expect([...b.texts.values()].some((t) => t.includes('v1'))).toBe(true);
  });
});

describe('poda por política', () => {
  const DAY = 86_400_000;
  const now = Date.UTC(2026, 5, 30);
  const entry = (id: string, daysAgo: number, bytes = 1): EntryMeta => ({ id, savedAt: new Date(now - daysAgo * DAY).toISOString(), name: id, bytes });
  const policy = { keepRecent: 2, keepDays: 7, maxTotalBytes: 100 };

  it('quita las viejas que sobran y respeta las N recientes y la última semana', () => {
    const entries = [entry('hoy', 0), entry('ayer', 1), entry('hace3', 3), entry('hace30', 30), entry('hace40', 40)];
    expect(pruneIds(entries, 'hoy', now, policy).sort()).toEqual(['hace30', 'hace40']);
  });

  it('nunca toca la sesión actual ni la más reciente de las demás, aunque sean viejas', () => {
    const entries = [entry('actual', 100), entry('otra1', 90), entry('otra2', 80), entry('otra3', 70)];
    const doomed = pruneIds(entries, 'actual', now, { ...policy, keepRecent: 0 });
    expect(doomed).not.toContain('actual');
    expect(doomed).not.toContain('otra3');
    expect(doomed.sort()).toEqual(['otra1', 'otra2']);
  });

  it('el tope de tamaño quita las más viejas aunque sean recientes, salvo las protegidas', () => {
    const entries = [entry('actual', 0, 60), entry('a', 1, 60), entry('b', 2, 60), entry('c', 3, 60)];
    const doomed = pruneIds(entries, 'actual', now, { ...policy, keepRecent: 10, maxTotalBytes: 130 });
    expect(doomed).toEqual(['c', 'b']);
    expect(pruneIds(entries, 'actual', now, { ...policy, keepRecent: 10, maxTotalBytes: 1 })).not.toContain('a');
  });

  it('guardar poda de verdad, y nunca la propia', async () => {
    const b = fakeBrowser();
    for (let i = 0; i < 12; i++) b.metas.set(`v${i}`, { id: `v${i}`, savedAt: new Date(Date.UTC(2020, 0, i + 1)).toISOString(), name: `v${i}`, bytes: 10 }), b.texts.set(`v${i}`, 'x');
    await session(b, 'A').tab.save(named('mia'));
    expect([...b.metas.keys()].sort()).toEqual(['A', 'v11', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10'].sort());
  });
});

describe('indexedDbStore con un indexedDB falso', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const stubOpen = (behave: (request: Record<string, unknown>) => void) => {
    const request: Record<string, unknown> = {};
    vi.stubGlobal('indexedDB', { open: () => (queueMicrotask(() => behave(request)), request) });
    return request;
  };
  const callback = (request: Record<string, unknown>, name: string) => (request[name] as (() => void) | undefined)?.();

  it('open que nunca responde: rechaza al pasar el tope', async () => {
    vi.useFakeTimers();
    stubOpen(() => undefined);
    const outcome = indexedDbStore()!.list().then(() => 'resolvió', (error: Error) => error.message);
    await vi.advanceTimersByTimeAsync(IDB_TIMEOUT_MS + 1);
    expect(await outcome).toContain('no respondió');
  });

  it('open bloqueada por otra pestaña: rechaza enseguida', async () => {
    stubOpen((request) => callback(request, 'onblocked'));
    await expect(indexedDbStore()!.list()).rejects.toThrow('bloqueada');
  });

  it('open con error: rechaza con el error', async () => {
    stubOpen((request) => {
      request.error = new Error('privado');
      callback(request, 'onerror');
    });
    await expect(indexedDbStore()!.list()).rejects.toThrow('privado');
  });

  it('open que llega tarde: se cierra la conexión para no dejarla abierta', async () => {
    vi.useFakeTimers();
    const close = vi.fn();
    const request = stubOpen(() => undefined);
    const outcome = indexedDbStore()!.list().catch(() => 'rechazó');
    await vi.advanceTimersByTimeAsync(IDB_TIMEOUT_MS + 1);
    expect(await outcome).toBe('rechazó');
    request.result = { close };
    callback(request, 'onsuccess');
    expect(close).toHaveBeenCalledOnce();
  });

  it('sin indexedDB no hay almacén', () => {
    vi.stubGlobal('indexedDB', undefined);
    expect(indexedDbStore()).toBeUndefined();
  });
});
