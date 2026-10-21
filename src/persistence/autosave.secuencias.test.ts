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
    expect(restored.recoverable).toBe(1);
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
  it('toda copia que existió sigue en el historial salvo borrado explícito', async () => {
    for (let seed = 1; seed <= 250; seed++) {
      const random = mulberry32(seed);
      const pick = <T,>(items: T[]) => items[Math.floor(random() * items.length)];
      const { b, tab } = world();
      const live = new Map<string, string>();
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

      const tabs: { app: Autosave; view: ReturnType<typeof b.view>; document: AnimDocument }[] = [];
      const log: string[] = [];
      const check = () => {
        const stored = b.everything();
        for (const [owner, t] of live) {
          if (!stored.some((text) => text.includes(t))) throw new Error(`semilla ${seed}: se perdió ${t} de ${owner}. Pasos: ${log.join(' > ')}`);
        }
      };

      for (let step = 0; step < 24; step++) {
        const action = pick(['boot', 'boot', 'edit', 'edit', 'edit', 'open', 'remove', 'close']);
        if (action === 'boot' || tabs.length === 0) {
          const mode = pick<'sano' | 'colgado' | 'lento' | 'roto'>(['sano', 'sano', 'colgado', 'lento', 'roto']);
          const { view, app } = tab(`T${seed}-${step}`, mode === 'sano' ? 'ok' : mode === 'roto' ? 'fail' : 'hang');
          log.push(`boot ${mode}`);
          const restored = await app.restore(mode === 'sano' ? 1000 : 3);
          if (mode === 'sano' && restored.warning === undefined && b.metas.size > 0) {
            if (!restored.project) throw new Error(`semilla ${seed}: arranque sano sin restaurar. Pasos: ${log.join(' > ')}`);
          }
          if (mode === 'lento') {
            b.arrive(view);
            await restored.late;
          }
          tabs.push({ app, view, document: restored.project?.document ?? createDocument() });
        } else if (action === 'edit') {
          const t = pick(tabs);
          const edited = named(token());
          log.push(`edit ${t.app.sessionId}`);
          const result = await t.app.save(edited);
          if (result.where !== null) live.set(t.app.sessionId, edited.artboards[0].name);
          t.document = edited;
        } else if ((action === 'open' || action === 'remove') && !tabs.some((x) => x.view.mode !== 'hang')) {
          continue; // un almacén colgado no contesta ni al diálogo
        } else if (action === 'open') {
          const t = pick(tabs.filter((x) => x.view.mode !== 'hang'));
          const { entries } = await t.app.list();
          log.push('open');
          if (entries.length > 0) t.document = (await t.app.open(pick(entries))).document;
        } else if (action === 'remove') {
          const t = pick(tabs.filter((x) => x.view.mode !== 'hang'));
          const { entries } = await t.app.list();
          if (entries.length > 0) {
            const entry: RecoverableEntry = pick(entries);
            const removedToken = (await t.app.open(entry)).document.artboards[0].name;
            await t.app.remove(entry);
            log.push(`remove ${removedToken}`);
            for (const [owner, tok] of [...live]) if (tok === removedToken) live.delete(owner);
          }
        } else {
          tabs.splice(Math.floor(random() * tabs.length), 1);
          log.push('close');
        }
        check();
      }
    }
  }, 120_000);
});
