// Arranque de la app con un IndexedDB que no funciona, en Chrome real. Un IndexedDB colgado no puede dejar #root vacío:
// con tope de 1,5 s (IDB_TIMEOUT_MS) el editor se pinta sin el autoguardado de IndexedDB y avisa de que no se pudo recuperar.
// Escenarios: normal, ausente, open que lanza, que falla en async, bloqueado (onblocked), que nunca responde y que tarda 3 s.
// Además, secuencias en el mismo perfil: un arranque con IndexedDB colgada y otro sano (la copia buena tiene que seguir en
// File > Recuperar, abrirse con deshacer y no borrarse al editar) y dos pestañas reales a la vez que no se pisan.
// Uso: pnpm dev (en otra terminal) y después node scripts/check-arranque.mjs   (pnpm check:arranque)
// Con otro puerto: $env:ANIMADOR_URL='http://127.0.0.1:5281/'. Código 1 si algo falla.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';

const APP_URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
// Tope de IndexedDB (1,5 s) más lo que tarda en pintar la app; con 3 s de retraso del open, sin el tope tardaría más.
const MAX_MS_WHEN_BROKEN = 3600;
const ADVERTENCIA = 'autoguardado de IndexedDB';

const scenarios = [
  { name: 'normal', init: null, warns: false },
  { name: 'IndexedDB ausente', init: `Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true });`, warns: false },
  { name: 'open lanza una excepción', init: `window.indexedDB.open = () => { throw new DOMException('bloqueado', 'SecurityError'); };`, warns: true },
  {
    name: 'open falla en async',
    init: `window.indexedDB.open = () => { const r = { error: new DOMException('privado', 'InvalidStateError') }; setTimeout(() => r.onerror && r.onerror({ target: r }), 50); return r; };`,
    warns: true,
  },
  { name: 'open bloqueado (onblocked)', init: `window.indexedDB.open = () => { const r = {}; setTimeout(() => r.onblocked && r.onblocked({}), 50); return r; };`, warns: true },
  { name: 'open que nunca responde', init: `window.indexedDB.open = () => ({});`, warns: true, bounded: true },
  {
    name: 'open que tarda 3 s',
    init: `const real = window.indexedDB.open.bind(window.indexedDB); window.indexedDB.open = (...a) => { const r = real(...a); const fake = {}; r.onsuccess = () => { setTimeout(() => { fake.result = r.result; fake.onsuccess && fake.onsuccess(); }, 3000); }; r.onerror = () => fake.onerror && fake.onerror(); r.onupgradeneeded = (e) => fake.onupgradeneeded && (fake.result = r.result, fake.onupgradeneeded(e)); return fake; };`,
    warns: true,
    bounded: true,
  },
];

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const browser = await chromium.launch({ executablePath, headless: true });
try {
  for (const { name, init, warns, bounded } of scenarios) {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      if (init) await page.addInitScript(init);
      const started = Date.now();
      await page.goto(APP_URL);
      const painted = await page.waitForSelector('.stage canvas', { timeout: 8000 }).then(() => true, () => false);
      const elapsed = Date.now() - started;
      const toasts = painted ? await page.locator('.toast span').allInnerTexts() : [];
      const warned = toasts.some((text) => text.includes(ADVERTENCIA));
      check(`${name}: el editor se pinta`, painted, `${elapsed} ms`);
      if (bounded) check(`${name}: sin esperar a IndexedDB más del tope`, painted && elapsed < MAX_MS_WHEN_BROKEN, `${elapsed} ms < ${MAX_MS_WHEN_BROKEN} ms`);
      check(`${name}: ${warns ? 'avisa de que no se pudo recuperar' : 'no avisa'}`, warned === warns, toasts.join(' | ') || 'sin avisos');
      check(`${name}: sin errores de página`, errors.length === 0, errors.join(' | '));
    } finally {
      await context.close();
    }
  }

  // Secuencias en el mismo perfil: localStorage e IndexedDB persisten entre las páginas de un contexto.
  const failedPageErrors = [];
  const openApp = async (context, init) => {
    const page = await context.newPage();
    page.on('pageerror', (e) => failedPageErrors.push(e.message));
    if (init) await page.addInitScript(init);
    await page.goto(APP_URL);
    await page.waitForSelector('.stage canvas', { timeout: 8000 });
    return page;
  };
  // Edita el documento con el store de la app (el autoguardado sale del mismo camino que una edición del usuario).
  const rename = (page, name) =>
    page.evaluate(async (value) => {
      const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/store/useEditor.ts')) ?? '/src/store/useEditor.ts';
      const { editorStore } = await import(url);
      editorStore.updateDocument((d) => void (d.artboards[0].name = value));
    }, name);
  // Nombres de las copias que hay en IndexedDB, leídos con el indexedDB real (en una página sin parche).
  const stored = (page) =>
    page.evaluate(
      () =>
        new Promise((resolve) => {
          const request = indexedDB.open('animador', 1);
          request.onsuccess = () => {
            const get = request.result.transaction('autosave').objectStore('autosave').getAll(IDBKeyRange.bound('meta:', 'meta:￿'));
            get.onsuccess = () => resolve(get.result.map((m) => m.name));
          };
        }),
    );
  const bodyText = (page) => page.locator('body').innerText();

  {
    const NAME = 'COPIA-BUENA-DE-ANTES';
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    try {
      // Arranque 0: sano; una edición deja la copia buena en IndexedDB.
      const first = await openApp(context, null);
      await rename(first, NAME);
      await first.waitForTimeout(1500);
      check('secuencia, arranque 0: la edición queda como copia en IndexedDB', (await stored(first)).includes(NAME), (await stored(first)).join(', '));
      await first.close();

      // Arranque intermedio: se abre sin cambios (la copia buena se restaura y queda vista).
      const looked = await openApp(context, null);
      check('secuencia: abrir sin cambios restaura la copia buena', (await bodyText(looked)).includes(NAME));
      await looked.close();

      // Arranque 1: IndexedDB colgada. La sesión edita y guarda en su respaldo de localStorage, sin tocar la copia buena.
      const hung = await openApp(context, `window.indexedDB.open = () => ({});`);
      await rename(hung, 'VACIA-DE-LA-SESION-COLGADA');
      await hung.waitForTimeout(3600);
      const fallback = await hung.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('animador:autosave:')));
      check('secuencia, arranque 1 (colgada): el autoguardado va al respaldo propio de localStorage', fallback.length === 1, fallback.join(', '));
      await hung.close();

      // Arranque 2: sano. Se restaura la buena (no la de la sesión colgada), se avisa de la otra aunque la buena ya estuviera
      // vista, y todo se abre desde File > Recuperar sin que se borre nada.
      const sane = await openApp(context, null);
      const shown = await bodyText(sane);
      check('secuencia, arranque 2 (sano): restaura la copia buena y no la de la sesión colgada', shown.includes(NAME) && !shown.includes('VACIA-DE-LA-SESION-COLGADA'));
      const toast = await sane.locator('.toast').innerText().catch(() => '');
      check('secuencia, arranque 2 (sano): avisa de las copias recuperables con Ver', toast.includes('recuperable') && toast.includes('Ver'), toast.split(String.fromCharCode(10)).join(' | '));
      check('secuencia, arranque 2: el aviso no se cierra solo', await sane.waitForTimeout(5000).then(() => sane.locator('.toast').count()).then((n) => n === 1));
      await sane.locator('.toast__action').click();
      const dialog = sane.getByRole('dialog', { name: /Recuperar/ });
      await dialog.waitFor({ timeout: 5000 });
      const row = dialog.locator('.recover__row', { hasText: 'VACIA-DE-LA-SESION-COLGADA' });
      await row.waitFor({ timeout: 5000 });
      check('secuencia, arranque 2: el diálogo lista la copia buena y la de la sesión colgada', (await dialog.locator('.recover__row').allInnerTexts()).some((t) => t.includes('VACIA-DE-LA-SESION-COLGADA')));
      await row.getByRole('button', { name: 'Borrar', exact: true }).click();
      check('secuencia, arranque 2: borrar pide confirmación dentro del diálogo', await row.getByRole('button', { name: 'Borrar para siempre' }).isVisible());
      await row.getByRole('button', { name: 'Cancelar' }).click();
      await row.getByRole('button', { name: 'Abrir' }).click();
      await sane.waitForTimeout(300);
      check('secuencia, arranque 2: Abrir muestra la copia de la sesión colgada', (await bodyText(sane)).includes('VACIA-DE-LA-SESION-COLGADA'));
      await sane.keyboard.press('Control+z');
      await sane.waitForTimeout(200);
      const afterUndo = await bodyText(sane);
      check('secuencia, arranque 2: Ctrl+Z vuelve a la copia buena', !afterUndo.includes('VACIA-DE-LA-SESION-COLGADA') && afterUndo.includes(NAME));
      await rename(sane, 'EDICION-DESPUES-DE-DESHACER');
      await sane.waitForTimeout(1600);
      const names = await stored(sane);
      check('secuencia, arranque 2: tras abrir, deshacer y editar, la copia buena sigue en el historial', names.includes(NAME) && names.includes('EDICION-DESPUES-DE-DESHACER'), names.join(', '));
    } finally {
      await context.close();
    }
  }

  // Dos pestañas reales a la vez: cada una guarda en lo suyo y no se pisan.
  {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    try {
      const [tabA, tabB] = [await openApp(context, null), await openApp(context, null)];
      await rename(tabA, 'PESTANA-A-1');
      await rename(tabB, 'PESTANA-B-1');
      await tabA.waitForTimeout(1500);
      await rename(tabA, 'PESTANA-A-2');
      await tabA.waitForTimeout(1500);
      const names = await stored(tabB);
      check('dos pestañas: la B conserva lo suyo y la A su última edición, sin pisarse', names.includes('PESTANA-B-1') && names.includes('PESTANA-A-2') && !names.includes('PESTANA-A-1'), names.join(', '));
    } finally {
      await context.close();
    }
  }
  // Cargar otro documento (File > New / Open) en la misma pestaña: el anterior queda en el historial.
  {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    try {
      const page = await openApp(context, null);
      await rename(page, 'DOCUMENTO-UNO');
      await page.waitForTimeout(1500);
      await page.evaluate(async () => {
        const find = (name) => performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes(name)) ?? name;
        const { editorStore } = await import(find('/src/store/useEditor.ts'));
        const { createDocument } = await import(find('/src/model/factory.ts'));
        editorStore.loadDocument(createDocument());
      });
      await rename(page, 'DOCUMENTO-DOS');
      await page.waitForTimeout(1500);
      const names = await stored(page);
      check('cargar otro documento deja el anterior en el historial', names.includes('DOCUMENTO-UNO') && names.includes('DOCUMENTO-DOS'), names.join(', '));
    } finally {
      await context.close();
    }
  }
  check('secuencias: sin errores de página', failedPageErrors.length === 0, failedPageErrors.join(' | '));
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} comprobaciones fallan` : '\nTodo correcto');
process.exit(failed ? 1 : 0);
