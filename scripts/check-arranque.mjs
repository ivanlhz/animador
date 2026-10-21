// Arranque de la app con un IndexedDB que no funciona, en Chrome real. Un IndexedDB colgado no puede dejar #root vacío:
// con tope de 1,5 s (IDB_TIMEOUT_MS) el editor se pinta sin el autoguardado de IndexedDB y avisa de que no se pudo recuperar.
// Escenarios: normal, ausente, open que lanza, que falla en async, bloqueado (onblocked), que nunca responde y que tarda 3 s.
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
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} comprobaciones fallan` : '\nTodo correcto');
process.exit(failed ? 1 : 0);
