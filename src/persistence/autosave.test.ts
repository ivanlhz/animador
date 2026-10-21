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
    // Avisar no la marca vista: el aviso se repite hasta que el usuario mira File > Recuperar.
    expect((await session(b, 'D').tab.restore()).recoverable).toBe(1);
    await session(b, 'E').tab.list();
    expect((await session(b, 'F').tab.restore()).recoverable).toBe(0);
  });

  it('si la más reciente está corrupta, sirve la anterior', async () => {
    const b = fakeBrowser();
    await session(b, 'A').tab.save(named('buena'));
    b.metas.set('Z', { id: 'Z', savedAt: '2030-01-01T00:00:00.000Z', name: 'rota', bytes: 5 });
    b.texts.set('Z', '{corrupto');
    expect(nameOf((await session(b, 'C').tab.restore()).project)).toBe('buena');
  });

  it('la secuencia del reviewer: sano, abrir sin cambios, colgado con un clic, sano: restaura la buena y no pierde el aviso', async () => {
    const b = fakeBrowser();
    const first = session(b, 'primera').tab;
    await first.restore();
    await first.save(named('buena-'));
    const quiet = await session(b, 'sin-cambios').tab.restore();
    expect(nameOf(quiet.project)).toBe('buena-');
    const hung = session(b, 'colgada', 'hang').tab;
    expect((await hung.restore(10)).project).toBeNull();
    await hung.save(named('vacia-'));
    const r = await session(b, 'sana').tab.restore();
    expect(nameOf(r.project)).toBe('buena-');
    expect(r.recoverable).toBe(1);
    expect((await session(b, 'otra-vez').tab.restore()).recoverable).toBe(1);
  });

  it('un clic que deja el documento vacío (trivial) no se restaura ni se avisa', async () => {
    const b = fakeBrowser();
    await session(b, 'primera').tab.save(named('buena-'));
    await session(b, 'sana1').tab.restore();
    const hung = session(b, 'colgada', 'hang').tab;
    await hung.restore(10);
    await hung.save(createDocument());
    const r = await session(b, 'sana2').tab.restore();
    expect(nameOf(r.project)).toBe('buena-');
    expect(r.recoverable).toBe(0);
  });

  it('si todas las sesiones arrancaron a ciegas, se restaura la más reciente de todas modos', async () => {
    const b = fakeBrowser();
    const blind = session(b, 'a', 'fail').tab;
    await blind.restore(10);
    await blind.save(named('de-ciega'));
    expect(nameOf((await session(b, 'sana').tab.restore()).project)).toBe('de-ciega');
  });

  it('el aviso no marca vista la copia: tras 8 días y 11 sesiones sigue ahí', async () => {
    const b = fakeBrowser();
    b.metas.set('buena', { id: 'buena', savedAt: '2026-05-20T00:00:00.000Z', name: 'buena-', bytes: 10, trivial: false });
    b.texts.set('buena', serializeProject(named('buena-'), '2026-05-20T00:00:00.000Z'));
    await session(b, 'reciente').tab.save(named('reciente'));
    expect((await session(b, 'avisa').tab.restore()).recoverable).toBe(1);
    for (let i = 0; i < 11; i++) {
      const next = session(b, `sesion${i}`).tab;
      await next.restore();
      await next.save(named(`otra${i}`));
    }
    expect(b.texts.get('buena')).toContain('buena-');
  });

  it('en cambio, si el usuario la ve en File > Recuperar, ya se puede podar', async () => {
    const b = fakeBrowser();
    b.metas.set('buena', { id: 'buena', savedAt: '2026-05-20T00:00:00.000Z', name: 'buena-', bytes: 10, trivial: false });
    b.texts.set('buena', serializeProject(named('buena-'), '2026-05-20T00:00:00.000Z'));
    await session(b, 'reciente').tab.save(named('reciente'));
    await session(b, 'mira').tab.list();
    for (let i = 0; i < 11; i++) {
      const next = session(b, `sesion${i}`).tab;
      await next.restore();
      await next.save(named(`otra${i}`));
    }
    expect(b.texts.has('buena')).toBe(false);
  });

  it('cuando la lectura tardía llega, las copias de la sesión dejan de ser a ciegas', async () => {
    const b = fakeBrowser();
    await session(b, 'antes').tab.save(named('buena-'));
    const hung = session(b, 'colgada', 'hang');
    const restored = await hung.tab.restore(10);
    await hung.tab.save(named('a-ciegas'));
    b.arrive(hung.view);
    await restored.late;
    await hung.tab.save(named('con-historial'));
    expect(b.metas.get('colgada')?.blind).toBeUndefined();
    expect(b.metas.get('colgada.ls')?.blind).toBe(true);
  });

  it('la ruta tardía no cuenta como recuperable la copia que ya está abierta (migrada con otro id)', async () => {
    const b = fakeBrowser();
    await session(b, 'otra').tab.save(named('otra-'));
    const blind = session(b, 'rota', 'fail').tab;
    await blind.restore(10);
    await blind.save(named('abierta-'));
    const hung = session(b, 'colgada', 'hang');
    const restored = await hung.tab.restore(10);
    expect(nameOf(restored.project)).toBe('abierta-');
    b.arrive(hung.view);
    expect(await restored.late).toBe(1);
  });

  it('listar en File > Recuperar marca las copias como vistas', async () => {
    const b = fakeBrowser();
    await session(b, 'a').tab.save(named('uno'));
    await session(b, 'b').tab.save(named('dos'));
    await session(b, 'c').tab.list();
    expect((await session(b, 'd').tab.restore()).recoverable).toBe(0);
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
  const MB = 1024 * 1024;
  const now = Date.UTC(2026, 5, 30);
  const entry = (id: string, daysAgo: number, bytes = 1, trivial = false): EntryMeta => ({ id, savedAt: new Date(now - daysAgo * DAY).toISOString(), name: id, bytes, trivial });
  const policy = { keepRecent: 2, keepDays: 7, maxTotalBytes: 100 };
  const all = (entries: EntryMeta[]) => new Set(entries.map((e) => e.id));

  it('quita las vistas viejas que sobran y respeta las N recientes y la última semana', () => {
    const entries = [entry('hoy', 0), entry('ayer', 1), entry('hace3', 3), entry('hace30', 30), entry('hace40', 40)];
    expect(pruneIds(entries, 'hoy', now, all(entries), policy).ids.sort()).toEqual(['hace30', 'hace40']);
  });

  it('nunca quita una copia no trivial que el usuario no ha visto, por vieja que sea', () => {
    const entries = [entry('hoy', 0), entry('ayer', 1), entry('hace3', 3), entry('hace30', 30), entry('hace40', 40)];
    expect(pruneIds(entries, 'hoy', now, new Set(['hace40']), policy).ids).toEqual(['hace40']);
  });

  it('nunca toca la sesión actual ni la más reciente de las demás, aunque sean viejas', () => {
    const entries = [entry('actual', 100), entry('otra1', 90), entry('otra2', 80), entry('otra3', 70)];
    const { ids } = pruneIds(entries, 'actual', now, all(entries), { ...policy, keepRecent: 0 });
    expect(ids.sort()).toEqual(['otra1', 'otra2']);
  });

  it('las entradas de otros documentos de la sesión y sus respaldos cuentan como propias', () => {
    const entries = [entry('S', 100), entry('S+1', 100), entry('S+2.ls', 100), entry('otra', 100)];
    expect(pruneIds(entries, 'S', now, all(entries), { ...policy, keepRecent: 0 }).ids).toEqual([]);
  });

  it('11 sesiones de un clic no desplazan a la buena de hace 8 días: las triviales no cuentan y se podan primero', () => {
    const clicks = Array.from({ length: 11 }, (_, i) => entry('clic' + i, 0, 1, true));
    const entries = [entry('buena', 8), ...clicks];
    const { ids } = pruneIds(entries, 'clic10', now, all(entries), { ...policy, keepRecent: 10 });
    expect(ids).not.toContain('buena');
    expect(ids).toHaveLength(clicks.length - 2);
  });

  it('a los 8 días una copia vista se poda si hay más de N; una no vista, no', () => {
    const entries = [entry('hoy', 0), entry('a', 0.5), entry('b', 1), entry('vieja', 8), entry('nunca-vista', 9)];
    expect(pruneIds(entries, 'hoy', now, new Set(['vieja']), { ...policy, keepRecent: 3 }).ids).toEqual(['vieja']);
  });

  it('por tamaño poda las vistas más viejas, salvo las protegidas', () => {
    const entries = [entry('actual', 0, 60), entry('a', 1, 60), entry('b', 2, 60), entry('c', 3, 60)];
    expect(pruneIds(entries, 'actual', now, all(entries), { ...policy, keepRecent: 10, maxTotalBytes: 130 }).ids).toEqual(['c', 'b']);
    expect(pruneIds(entries, 'actual', now, all(entries), { ...policy, keepRecent: 10, maxTotalBytes: 1 }).ids).not.toContain('a');
  });

  it('tres proyectos de 80 MB de hoy: se poda el más viejo si ya se vio; si no, se avisa y no se poda', () => {
    const entries = [entry('manana', 0.3, 80 * MB), entry('mediodia', 0.2, 80 * MB), entry('ahora', 0, 80 * MB)];
    expect(pruneIds(entries, 'ahora', now, all(entries))).toMatchObject({ ids: ['manana'] });
    const unseen = pruneIds(entries, 'ahora', now, new Set());
    expect(unseen.ids).toEqual([]);
    expect(unseen.overflowBytes).toBe(240 * MB);
  });

  it('guardar poda de verdad y avisa de cuántas', async () => {
    const b = fakeBrowser();
    for (let i = 0; i < 12; i++) {
      b.metas.set(`v${i}`, { id: `v${i}`, savedAt: new Date(Date.UTC(2020, 0, i + 1)).toISOString(), name: `v${i}`, bytes: 10 });
      b.texts.set(`v${i}`, 'x');
    }
    const tab = session(b, 'A').tab;
    await tab.list(); // las ve el usuario
    const result = await tab.save(named('mia'));
    expect(result).toMatchObject({ where: 'indexedDB', pruned: 3 });
    expect([...b.metas.keys()].sort()).toEqual(['A', 'v11', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10'].sort());
  });

  it('con copias sin ver pasadas de tamaño no poda y avisa del tamaño', async () => {
    const b = fakeBrowser();
    for (let i = 0; i < 3; i++) {
      b.metas.set(`g${i}`, { id: `g${i}`, savedAt: new Date(Date.UTC(2020, 0, i + 1)).toISOString(), name: `g${i}`, bytes: 90 * MB });
      b.texts.set(`g${i}`, 'x');
    }
    const result = await session(b, 'A').tab.save(named('mia'));
    expect(result).toMatchObject({ where: 'indexedDB', overflowBytes: expect.any(Number) });
    expect(b.metas.size).toBe(4);
  });
});

describe('cuota llena', () => {
  const old = (b: ReturnType<typeof fakeBrowser>) => {
    for (let i = 0; i < 12; i++) {
      b.metas.set(`v${i}`, { id: `v${i}`, savedAt: new Date(Date.UTC(2020, 0, i + 1)).toISOString(), name: `v${i}`, bytes: 10 });
      b.texts.set(`v${i}`, 'x'.repeat(100));
    }
    // Caben las 12 copias viejas más media docena de textos de ese tamaño, pero no la 13.ª: hay que podar para hacer sitio.
    b.limits.quota = 1200 + serializeProject(named('mia')).length - 100;
  };

  it('al guardar sin sitio y sin nada podable, cae a localStorage diciendo que es por espacio', async () => {
    const b = fakeBrowser();
    await session(b, 'antes').tab.save(named('buena-'));
    b.limits.quota = 1;
    const result = await session(b, 'llena').tab.save(named('nueva-'));
    expect(result).toMatchObject({ where: 'localStorage', cause: 'quota' });
    expect(b.items.has(`${LOCAL_PREFIX}llena`)).toBe(true);
    expect(b.texts.get('antes')).toContain('buena-');
  });

  it('antes de caer a localStorage poda lo ya visto y reintenta una vez', async () => {
    const b = fakeBrowser();
    old(b);
    const tab = session(b, 'A').tab;
    await tab.list();
    expect(await tab.save(named('mia'))).toMatchObject({ where: 'indexedDB' });
    expect(b.metas.has('A')).toBe(true);
  });

  it('si lo que habría que podar no se ha visto, no borra nada', async () => {
    const b = fakeBrowser();
    old(b);
    expect(await session(b, 'A').tab.save(named('mia'))).toMatchObject({ where: 'localStorage', cause: 'quota' });
    expect(b.metas.size).toBe(12);
  });

  it('al arrancar con cuota llena y un respaldo ajeno, la migración falla con aviso y se restaura igual', async () => {
    const b = fakeBrowser();
    await session(b, 'vieja').tab.save(named('vieja-'));
    b.items.set(`${LOCAL_PREFIX}otra`, serializeProject(named('otra-'), '2026-05-01T00:00:00.000Z'));
    await session(b, 'nueva').tab.save(named('nueva-'));
    b.limits.quota = 1;
    const r = await session(b, 'llena').tab.restore();
    expect(r.warning).toContain('falta de espacio');
    expect(r.warning).toContain(`${LOCAL_PREFIX}otra`);
    expect(nameOf(r.project)).toBe('nueva-');
    expect(b.items.has(`${LOCAL_PREFIX}otra`)).toBe(true);
  });
});

describe('una entrada por documento', () => {
  it('cargar otro documento en la misma sesión deja el anterior en el historial', async () => {
    const b = fakeBrowser();
    const { tab } = session(b, 'A');
    await tab.save(named('primero'));
    tab.startNewEntry();
    await tab.save(named('segundo'));
    await tab.save(named('segundo-editado'));
    expect([...b.metas.values()].map((m) => m.name).sort()).toEqual(['primero', 'segundo-editado']);
    expect([...b.metas.keys()].sort()).toEqual(['A', 'A+1']);
  });

  it('el respaldo de localStorage también es por documento', async () => {
    const b = fakeBrowser();
    const { tab } = session(b, 'A', 'fail');
    await tab.save(named('primero'));
    tab.startNewEntry();
    await tab.save(named('segundo'));
    expect([...b.items.keys()].sort()).toEqual([`${LOCAL_PREFIX}A`, `${LOCAL_PREFIX}A+1`]);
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
