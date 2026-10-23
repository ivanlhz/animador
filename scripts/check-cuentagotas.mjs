// Cuentagotas del selector de color (F75), por la interfaz real en Chrome.
//   Fill y Stroke sólidos, stops de degradado, fondo del artboard y selección múltiple; Esc/cancelar; conserva el alfa;
//   un solo Ctrl+Z; en Animate crea una key; sin EyeDropper el botón se desactiva y lo explica.
// EyeDropper abre un selector nativo del sistema que no se puede accionar desde Playwright: se simula inyectando
// window.EyeDropper con un color y un modo (ok / cancel) que el script elige. La API real se comprueba en Electron
// (node scripts/check-electron.mjs, apartado del cuentagotas).
// Uso: pnpm dev (otra terminal) y node scripts/check-cuentagotas.mjs. Otro puerto: $env:ANIMADOR_URL='http://127.0.0.1:5295/'.
// Capturas en evidence\ (ignorada) y código 1 si algo falla.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const APP_URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.resolve('evidence');
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};

/** window.EyeDropper simulado: devuelve window.__pick.color, o rechaza con AbortError si window.__pick.cancel. */
await page.addInitScript(() => {
  window.__pick = { color: '#ff0000', cancel: false, opened: 0 };
  window.EyeDropper = class {
    async open() {
      window.__pick.opened++;
      if (window.__pick.cancel) throw new DOMException('cancelado', 'AbortError');
      return { sRGBHex: window.__pick.color };
    }
  };
});
const setPick = (color, cancel = false) => page.evaluate(([c, x]) => Object.assign(window.__pick, { color: c, cancel: x }), [color, cancel]);

await page.goto(APP_URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('.stage canvas');
const box = await page.locator('.stage canvas').boundingBox();
const c = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
const tick = () => page.waitForTimeout(100);

async function drawRect([x0, y0], [x1, y1]) {
  await page.keyboard.press('KeyR');
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x1, y1, { steps: 6 });
  await page.mouse.up();
}
const section = (name) => page.locator('.inspector section', { has: page.locator('h3', { hasText: new RegExp(`^${name}$`) }) });
const hexOf = async (scope) => {
  await tick();
  return scope.locator('.color-field__hex').first().textContent();
};
const alphaOf = (scope) => scope.locator('.number-field input').last().inputValue();
const dropper = page.locator('.cp button[aria-label="Eyedropper"]');
const keyCount = () => page.locator('.keyframe:not(.keyframe--summary)').count();

async function pickWith(swatch, color) {
  await setPick(color);
  await swatch.click();
  await dropper.click();
  await tick();
}

// 1. Fill sólido: aplica, conserva el alfa y un solo Ctrl+Z.
await drawRect([c.x - 80, c.y - 60], [c.x + 60, c.y + 40]);
const fill = section('Fill');
const fillBefore = await hexOf(fill);
await fill.locator('.number-field input').last().fill('50');
await fill.locator('.number-field input').last().press('Enter');
await fill.locator('.swatch').first().click();
check('El popover tiene el botón de cuentagotas activo', (await dropper.count()) === 1 && (await dropper.isEnabled()));
await page.screenshot({ path: path.join(OUT, 'cuentagotas-1-boton.png') });
await setPick('#12ab34');
await dropper.click();
await tick();
check('Fill: el cuentagotas aplica el color elegido', (await hexOf(fill)) === '#12AB34', await hexOf(fill));
check('Fill: conserva el alfa actual (50 %)', (await alphaOf(fill)) === '50', await alphaOf(fill));
await page.screenshot({ path: path.join(OUT, 'cuentagotas-2-fill-aplicado.png') });
await page.keyboard.press('Escape');
await page.keyboard.press('Control+KeyZ');
await tick();
check('Fill: un solo Ctrl+Z devuelve el color anterior', (await hexOf(fill)) === fillBefore && (await alphaOf(fill)) === '50', await hexOf(fill));
await page.keyboard.press('Control+Shift+KeyZ');
check('Fill: rehacer devuelve el elegido', (await hexOf(fill)) === '#12AB34');

// 2. Cancelación: no cambia nada ni gasta un paso de deshacer.
await fill.locator('.swatch').first().click();
await setPick('#000000', true);
const opened = await page.evaluate(() => window.__pick.opened);
await dropper.click();
await tick();
check('Cancelar (AbortError) no cambia el Fill', (await hexOf(fill)) === '#12AB34' && (await page.evaluate(() => window.__pick.opened)) === opened + 1);
await page.keyboard.press('Escape');
await page.keyboard.press('Control+KeyZ');
await tick();
check('Y no dejó un paso de deshacer: Ctrl+Z deshace el anterior', (await hexOf(fill)) === fillBefore, await hexOf(fill));
await page.keyboard.press('Control+Shift+KeyZ');

// 3. Stroke sólido.
await section('Stroke').locator('input[type="checkbox"]').check();
await pickWith(section('Stroke').locator('.swatch').first(), '#ff8000');
check('Stroke: el cuentagotas aplica el color', (await hexOf(section('Stroke'))) === '#FF8000');
await page.keyboard.press('Escape');

// 4. Stops de degradado.
await fill.getByRole('button', { name: 'Linear', exact: true }).click();
const stop2 = page.locator('.inspector .field-row', { hasText: 'Stop 2' });
await pickWith(stop2.locator('.swatch'), '#00ffcc');
check('Stop de degradado: el cuentagotas aplica el color', (await stop2.locator('.color-field__hex').textContent()) === '#00FFCC');
await page.screenshot({ path: path.join(OUT, 'cuentagotas-3-stop.png') });
await page.keyboard.press('Escape');

// 5. Fondo del artboard.
await page.locator('.tree__row--artboard').first().click();
const background = page.locator('.inspector .field-row', { hasText: 'Background' });
await pickWith(background.locator('.swatch'), '#223344');
check('Fondo del artboard: el cuentagotas aplica el color', (await background.locator('.color-field__hex').textContent()) === '#223344');
await page.keyboard.press('Escape');

// 6. Selección múltiple: dos rectángulos, color común.
await drawRect([c.x + 100, c.y - 60], [c.x + 200, c.y + 40]);
await page.keyboard.press('Control+KeyA');
await tick();
const multiFill = section('Fill');
await pickWith(multiFill.locator('.swatch').first(), '#abcdef');
check('Selección múltiple: el cuentagotas aplica el color a todos', (await hexOf(multiFill)) === '#ABCDEF', await hexOf(multiFill));
await page.screenshot({ path: path.join(OUT, 'cuentagotas-4-multiple.png') });
await page.keyboard.press('Escape');

// 7. Animate: crea una key como editar el color a mano.
await page.keyboard.press('Escape');
await page.mouse.click(c.x + 150, c.y - 10);
await page.keyboard.press('Tab');
const addTl = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
if (await addTl.count()) await addTl.click();
const frameInput = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
await frameInput.fill('20');
await frameInput.press('Enter');
const keysBefore = await keyCount();
await pickWith(section('Fill').locator('.swatch').first(), '#ff00aa');
const keysAfter = await keyCount();
check('Animate: el cuentagotas crea una key de color en el playhead', keysAfter === keysBefore + 1, `keys ${keysBefore}->${keysAfter}`);
await page.screenshot({ path: path.join(OUT, 'cuentagotas-5-animate.png') });
await page.keyboard.press('Escape');
await page.keyboard.press('Control+KeyZ');
await tick();
check('Animate: un Ctrl+Z quita esa key', (await keyCount()) === keysBefore, `keys=${await keyCount()}`);
await page.keyboard.press('Tab');

// 8. Sin EyeDropper (Firefox, Safari): botón desactivado con tooltip.
await page.evaluate(() => delete window.EyeDropper);
await page.mouse.click(c.x + 150, c.y - 10);
await section('Fill').locator('.swatch').first().click();
check('Sin EyeDropper el botón está desactivado', await dropper.isDisabled());
check('Y el tooltip explica por qué', ((await dropper.getAttribute('title')) ?? '').includes('no ofrece cuentagotas'));
await page.screenshot({ path: path.join(OUT, 'cuentagotas-6-sin-soporte.png') });

check('Sin errores de página', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `\n${failed} comprobaciones fallaron` : '\nTodo OK');
process.exit(failed ? 1 : 0);
