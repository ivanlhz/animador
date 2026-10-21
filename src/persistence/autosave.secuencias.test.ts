// Secuencias de arranques, ediciones y pestañas. Invariante: toda copia que existió sigue en el historial salvo la poda por
// política (aquí no se llega: todo ocurre en unos segundos y son pocas sesiones) o el borrado explícito del usuario.
import { describe, expect, it } from 'vitest';
import { createDocument } from '../model/factory';
import type { AnimDocument } from '../model/types';
import { Autosave, type RecoverableEntry } from './autosave';
import { fakeBrowser, type StoreMode } from './autosave.testkit';
import { AUTOSAVE_KEY, serializeProject } from './projectFile';

const named = (name: string): AnimDocument => {
  const document = createDocument();
  document.artboards[0].name = name;
  return document;
};
const nameOf = (project: { document: AnimDocument } | null) => project?.document.artboards[0].name;

function world() {
  const b = fakeBrowser();
  let second = 0;
  const now = () => new Date(Date.UTC(2026, 5, 1, 0, 0, second++)).toISOString();
  const tab = (id: string, mode: StoreMode = 'ok') => {
    const view = b.view(mode);
    return { view, app: new Autosave(view.store, b.storage, { id, now }) };
  };
  return { b, tab };
}

describe('las secuencias que antes perdían datos', () => {
  it('colgado, la sesión autoguarda un documento vacío, y el siguiente arranque sano tiene la copia buena en el historial', async () => {
    const { b, tab } = world();
    await tab('antes').app.save(named('BUENA'));

    const hung = tab('colgada', 'hang');
    expect((await hung.app.restore(10)).project).toBeNull();
    await hung.app.save(createDocument());

    const healthy = tab('sana');
    const restored = await healthy.app.restore();
    expect(nameOf(restored.project)).toBe('BUENA');
    expect(restored.recoverable).toBe(0);
    const { entries } = await healthy.app.list();
    expect(entries.map((e) => e.name)).toContain('BUENA');
    expect(b.everything().some((t) => t.includes('BUENA'))).toBe(true);
  });

  it('lento con llegada tarde: avisa de las copias y no se ha tocado ninguna', async () => {
    const { b, tab } = world();
    await tab('antes').app.save(named('BUENA'));
    const before = [...b.texts.entries()];
    const slow = tab('lenta', 'hang');
    const restored = await slow.app.restore(10);
    await slow.app.save(named('nueva'));
    b.arrive(slow.view);
    expect(await restored.late).toBe(1);
    expect([...b.texts.entries()].filter(([id]) => id === 'antes')).toEqual(before);
  });

  it('abrir una copia, deshacer y seguir editando: ninguna copia se borra', async () => {
    const { b, tab } = world();
    await tab('antes').app.save(named('BUENA'));
    const a = tab('actual');
    await a.app.restore();
    await a.app.save(named('MIA'));
    const { entries } = await a.app.list();
    const buena = entries.find((e) => e.name === 'BUENA')!;
    await a.app.open(buena); // Abrirlo no cambia ningún almacén
    await a.app.save(named('MIA-DESHECHA'));
    await a.app.save(named('MIA-EDITADA-DESPUES'));
    expect(b.everything().some((t) => t.includes('BUENA'))).toBe(true);
    expect((await a.app.list()).entries.map((e) => e.name).sort()).toEqual(['BUENA', 'MIA-EDITADA-DESPUES']);
  });

  it('tardío con dos copias en IndexedDB: las dos siguen y se pueden abrir', async () => {
    const { b, tab } = world();
    await tab('principal').app.save(named('BUENA'));
    await tab('sesion').app.save(named('SESION'));
    const slow = tab('lenta', 'hang');
    const restored = await slow.app.restore(10);
    b.arrive(slow.view);
    expect(await restored.late).toBe(2);
    await slow.app.save(named('x'));
    await slow.app.save(named('y'));
    const { entries } = await slow.app.list();
    expect(nameOf(await slow.app.open(entries.find((e) => e.name === 'BUENA')!))).toBe('BUENA');
    expect(nameOf(await slow.app.open(entries.find((e) => e.name === 'SESION')!))).toBe('SESION');
  });

  it('dos pestañas a la vez: cada una escribe en lo suyo y se ven entre sí', async () => {
    const { b, tab } = world();
    const one = tab('uno');
    const two = tab('dos');
    await one.app.restore();
    await two.app.restore();
    await one.app.save(named('de-uno-1'));
    await two.app.save(named('de-dos-1'));
    await one.app.save(named('de-uno-2'));
    await two.app.save(named('de-dos-2'));
    expect([...b.metas.values()].map((m) => m.name).sort()).toEqual(['de-dos-2', 'de-uno-2']);
    const three = tab('tres');
    expect((await three.app.restore()).recoverable).toBe(1);
  });

  it('un proyecto grande que solo cabe en IndexedDB convive con la copia buena', async () => {
    const { b, tab } = world();
    await tab('antes').app.save(named('BUENA'));
    const big = tab('grande', 'ok');
    await big.app.save(named('G'.repeat(2_000_000)));
    expect(b.texts.get('antes')).toContain('BUENA');
    expect(b.items.size).toBe(0);
  });

  it('borrar es solo explícito: borra esa copia y ninguna otra', async () => {
    const { b, tab } = world();
    await tab('a').app.save(named('A'));
    await tab('b').app.save(named('B'));
    const c = tab('c');
    const { entries } = await c.app.list();
    await c.app.remove(entries.find((e) => e.name === 'A')!);
    expect([...b.metas.values()].map((m) => m.name)).toEqual(['B']);
  });
});

/** Generador pseudoaleatorio con semilla: las secuencias se repiten. */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('secuencias aleatorias', () => {
  /**
   * Invariante: toda copia no trivial guardada sigue listable y abrible desde la API del diálogo, con meta y texto
   * coherentes, salvo que se borre a mano o la poda la quite, y la poda solo puede quitar copias que el usuario ya había visto.
   */
  it('ninguna copia no trivial desaparece salvo borrado explícito o poda de una copia ya vista', async () => {
    const SEEN_KEY = 'animador:recovery-seen';
    for (let seed = 1; seed <= 200; seed++) {
      const random = mulberry32(seed);
      const pick = <T,>(items: T[]) => items[Math.floor(random() * items.length)];
      const b = fakeBrowser(pick([3_000, 1_000_000]));
      let clock = Date.UTC(2026, 5, 1);
      const now = () => new Date((clock += 1000)).toISOString();
      // Política estrecha para que la poda entre en juego en pocas sesiones.
      const policy = { keepRecent: 2, keepDays: 2, maxTotalBytes: pick([Infinity, 5_000, 2_500]) };
      const open = (id: string, mode: StoreMode) => {
        const view = b.view(mode);
        return { view, app: new Autosave(view.store, b.storage, { id, now, policy }) };
      };
      const live = new Map<string, string>(); // entrada -> token de su última copia no trivial guardada
      const holders = new Map<string, Set<string>>(); // token -> ids de entrada que lo han tenido
      const seenEver = new Set<string>();
      let counter = 0;
      const token = () => `TOK${seed}-${counter++}#`;

      // Copias del formato anterior ya presentes antes del primer arranque.
      if (random() < 0.5) {
        const t = token();
        b.legacy.set('document', serializeProject(named(t), '2026-01-01T00:00:00.000Z'));
        live.set('legacy-document', t);
      }
      if (random() < 0.5) {
        const t = token();
        b.items.set(AUTOSAVE_KEY, serializeProject(named(t), '2026-02-01T00:00:00.000Z'));
        live.set('legacy-ls', t);
      }

      const tabs: { app: Autosave; view: ReturnType<typeof b.view> }[] = [];
      const log: string[] = [];
      const fail = (message: string) => {
        throw new Error(`semilla ${seed}: ${message}. Pasos: ${log.join(' > ')}`);
      };
      const readSeen = () => {
        try {
          return JSON.parse(b.items.get(SEEN_KEY) ?? '[]') as string[];
        } catch {
          return [];
        }
      };
      const observer = () => new Autosave(b.view('ok').store, b.storage, { id: 'observador', now });

      const check = async () => {
        readSeen().forEach((id) => seenEver.add(id));
        const { entries } = await observer().list(false);
        for (const [owner, t] of live) {
          const found = entries.filter((e) => e.name === t);
          if (found.length === 0) {
            // Las copias del formato anterior aún sin migrar no salen en la lista, pero tienen que seguir en algún almacén.
            if (owner.startsWith('legacy-') && b.everything().some((text) => text.includes(t))) continue;
            const before = [...(holders.get(t) ?? [])];
            if (before.length === 0 || !before.every((id) => seenEver.has(id))) fail(`se perdió ${t} de ${owner} sin haberse visto`);
            live.delete(owner); // podada con derecho: ya estaba vista
            continue;
          }
          holders.set(t, new Set(found.map((e) => e.id)));
          // Una migración con escritura corrupta deja una entrada ilegible junto al origen intacto: basta con que una abra.
          let opens = false;
          for (const e of found) opens ||= (await observer().open(e).catch(() => null))?.document.artboards[0].name === t;
          if (!opens) fail(`${t} no se abre con su contenido`);
        }
        for (const [id, meta] of b.metas) {
          if (/^legacy-|\.ls$/.test(id)) continue;
          const text = b.texts.get(id);
          if (text === undefined || text.length !== meta.bytes || meta.name !== tryName(text)) fail(`la entrada ${id} no es coherente (meta y texto)`);
        }
        readSeen().forEach((id) => seenEver.add(id));
      };
      const tryName = (text: string) => {
        try {
          return JSON.parse(text).document.artboards[0].name as string;
        } catch {
          return null;
        }
      };

      for (let step = 0; step < 30; step++) {
        if (random() < 0.5) clock += Math.floor(random() * 3 * 86_400_000);
        if (random() < 0.12) b.limits.quota = pick([Infinity, 6_000, 14_000]);
        const action = pick(['boot', 'boot', 'edit', 'edit', 'edit', 'trivial', 'newdoc', 'open', 'remove', 'dialog', 'close']);
        const needsHealthy = ['open', 'remove', 'dialog'].includes(action);
        const usable = tabs.filter((x) => x.view.mode !== 'hang');
        if (action === 'boot' || tabs.length === 0) {
          const mode = pick<'sano' | 'colgado' | 'lento' | 'roto' | 'lectura' | 'escritura'>(['sano', 'sano', 'colgado', 'lento', 'roto', 'lectura', 'escritura']);
          const storeMode: StoreMode = { sano: 'ok', colgado: 'hang', lento: 'hang', roto: 'fail', lectura: 'readfail', escritura: 'writefail' }[mode] as StoreMode;
          const { view, app } = open(`T${seed}-${step}`, storeMode);
          view.corruptMigrationWrite = random() < 0.15;
          view.corruptReadBack = random() < 0.1;
          log.push(`boot ${mode}${view.corruptMigrationWrite ? '+escritura-corrupta' : ''}${view.corruptReadBack ? '+relectura-corrupta' : ''}`);
          const restored = await app.restore(mode === 'sano' ? 1000 : 3);
          if (mode === 'sano' && restored.warning === undefined && !restored.project) {
            const { entries } = await observer().list(false);
            if (entries.some((e) => !e.trivial && e.name !== '(ilegible)')) fail('arranque sano con copias legibles que no restaura nada: ' + JSON.stringify(entries.map((e) => [e.id, e.name, e.trivial, e.source, e.blind])) + [...b.items.keys()].join());
          }
          if (mode === 'lento') {
            b.arrive(view);
            await restored.late;
          }
          tabs.push({ app, view });
        } else if (action === 'edit' || action === 'trivial' || action === 'newdoc') {
          const t = pick(tabs);
          if (action === 'newdoc') {
            t.app.startNewEntry();
            log.push(`nuevo documento en ${t.app.sessionId}`);
          }
          const edited = action === 'trivial' ? createDocument() : named(token());
          log.push(`${action === 'trivial' ? 'clic' : 'edit'} ${t.app.sessionId}`);
          const result = await t.app.save(edited);
          const key = `${t.app.sessionId}|${t.app.entryId}`;
          if (result.where !== null) {
            if (action === 'trivial') live.delete(key);
            else live.set(key, edited.artboards[0].name);
            // La entrada que acaba de escribir esta sesión no la quita ni su propia poda, ni siquiera por el tope de tamaño y esté vista o no.
            if (action !== 'trivial' && !(await observer().list(false)).entries.some((e) => e.name === edited.artboards[0].name)) fail(`la entrada propia ${key} desapareció al guardar`);
          }
        } else if (needsHealthy && usable.length === 0) {
          continue; // un almacén colgado no contesta ni al diálogo
        } else if (action === 'open' || action === 'remove' || action === 'dialog') {
          const t = pick(usable);
          const { entries } = await t.app.list();
          log.push(action);
          if (action === 'open' && entries.length > 0) await t.app.open(pick(entries)).catch(() => undefined);
          if (action === 'remove' && entries.length > 0) {
            const entry: RecoverableEntry = pick(entries);
            const project = await t.app.open(entry).catch(() => null);
            const done = await t.app.remove(entry).then(() => true, () => false); // un almacén roto rechaza el borrado
            const removed = project?.document.artboards[0].name;
            log.push(`remove ${removed ?? entry.id}${done ? '' : ' (falló)'}`);
            if (done) for (const [owner, tok] of [...live]) if (tok === removed) live.delete(owner);
          }
        } else {
          tabs.splice(Math.floor(random() * tabs.length), 1);
          log.push('close');
        }
        await check();
      }
    }
  }, 240_000);
});
