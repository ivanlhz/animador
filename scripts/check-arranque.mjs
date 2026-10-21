// Arranque de la app con un IndexedDB que no funciona, en Chrome real. Un IndexedDB colgado no puede dejar #root vacío:
// con tope de 1,5 s (IDB_TIMEOUT_MS) el editor se pinta sin el autoguardado de IndexedDB y avisa de que no se pudo recuperar.
// Escenarios: normal, ausente, open que lanza, que falla en async, bloqueado (onblocked), que nunca responde y que tarda 3 s.
// Además, la secuencia de dos arranques en el mismo perfil: el 1.º con IndexedDB colgada (la sesión autoguarda un documento
// vacío) y el 2.º con IndexedDB sana. La copia buena de IndexedDB no se puede perder: tiene que verse el aviso y poder abrirse.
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

  // Secuencia de dos arranques sobre el mismo perfil (localStorage e IndexedDB persisten entre páginas del contexto).
  {
    const NAME = 'COPIA-BUENA-DE-ANTES';
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    try {
      const open = async (init) => {
        const page = await context.newPage();
        page.on('pageerror', (e) => failedPageErrors.push(e.message));
        if (init) await page.addInitScript(init);
        await page.goto(APP_URL);
        await page.waitForSelector('.stage canvas', { timeout: 8000 });
        return page;
      };
      const failedPageErrors = [];
      // Arranque 0: crea la base y deja la copia buena en IndexedDB (clave 'document') con fecha antigua; fuera de localStorage.
      const seed = await open(null);
      await seed.waitForTimeout(1200);
      await seed.evaluate(async (name) => {
        const file = JSON.parse(localStorage.getItem('animador:autosave'));
        file.savedAt = '2020-01-01T00:00:00.000Z';
        file.document.artboards[0].name = name;
        const db = await new Promise((resolve, reject) => {
          const request = indexedDB.open('animador', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        await new Promise((resolve, reject) => {
          const tx = db.transaction('autosave', 'readwrite');
          tx.objectStore('autosave').put(JSON.stringify(file), 'document');
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
        db.close();
        localStorage.removeItem('animador:autosave');
      }, NAME);
      await seed.close();

      // Arranque 1: IndexedDB colgada. El editor se pinta vacío y a los 800 ms autoguarda.
      const hung = await open(`window.indexedDB.open = () => ({});`);
      await hung.waitForTimeout(1500);
      const stored = await hung.evaluate(() => ({ main: localStorage.getItem('animador:autosave'), session: localStorage.getItem('animador:autosave-session') !== null }));
      check('secuencia, arranque 1 (colgada): el autoguardado no escribe en la copia principal', stored.main === null && stored.session, stored.session ? 'copia de sesión escrita' : 'sin copia de sesión');
      await hung.close();

      // Arranque 2: IndexedDB sana. Gana la sesión (más reciente) y se avisa de la buena, que se puede abrir.
      const sane = await open(null);
      const toast = await sane.locator('.toast').innerText().catch(() => '');
      check('secuencia, arranque 2 (sano): avisa de la otra copia con Abrirlo / Descartar', toast.includes('Hay otro autoguardado') && toast.includes('Abrirlo') && toast.includes('Descartar'), toast.split(String.fromCharCode(10)).join(' | '));
      check('secuencia, arranque 2: el aviso no se cierra solo', await sane.waitForTimeout(5000).then(() => sane.locator('.toast').count()).then((n) => n === 1));
      check('secuencia, arranque 2: aún no se ve la copia buena', !(await sane.locator('body').innerText()).includes(NAME));
      await sane.getByRole('button', { name: 'Abrirlo' }).click();
      await sane.waitForTimeout(300);
      check('secuencia, arranque 2: Abrirlo muestra la copia buena', (await sane.locator('body').innerText()).includes(NAME));
      await sane.keyboard.press('Control+z');
      await sane.waitForTimeout(200);
      check('secuencia, arranque 2: Ctrl+Z vuelve a lo anterior', !(await sane.locator('body').innerText()).includes(NAME));
      await sane.waitForTimeout(1500);
      const kept = await sane.evaluate(
        () =>
          new Promise((resolve) => {
            const request = indexedDB.open('animador', 1);
            request.onsuccess = () => {
              const get = request.result.transaction('autosave').objectStore('autosave').get('document');
              get.onsuccess = () => resolve(get.result ?? '');
            };
          }),
      );
      check('secuencia, arranque 2: tras Abrirlo y Ctrl+Z, el autoguardado no ha borrado la copia abierta', kept.includes(NAME));
      check('secuencia: sin errores de página', failedPageErrors.length === 0, failedPageErrors.join(' | '));
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} comprobaciones fallan` : '\nTodo correcto');
process.exit(failed ? 1 : 0);
