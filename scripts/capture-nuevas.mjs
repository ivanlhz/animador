// Capturas de las funciones nuevas (layout del panel inferior, escala en %, marquee, multi-selección...).
// Uso: pnpm dev y después ANIMADOR_URL=... node scripts/capture-nuevas.mjs [layout|escala|marquee|...]
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import path from 'node:path';

const URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.resolve('evidence');
const EXAMPLE = path.resolve('examples', 'boton-rive101.anim.json');
const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find((p) => existsSync(p));
const only = process.argv[2];
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'OK   ' : 'FALLO'} ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
};
const shot = (name) => page.screenshot({ path: path.join(OUT, name) });

await page.goto(URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('.stage canvas');
await page.getByRole('button', { name: 'File' }).click();
const chooser = page.waitForEvent('filechooser');
await page.getByRole('button', { name: /^Open/ }).click();
await (await chooser).setFiles(EXAMPLE);
await page.waitForTimeout(400);

const scenes = {
  async layout() {
    await page.getByRole('button', { name: 'Animate', exact: true }).click();
    await page.waitForTimeout(300);
    await page.locator('.list-row[data-kind="animation"]', { hasText: 'hover' }).first().click();
    await page.locator('.tree__row', { hasText: 'button' }).first().click();
    await page.waitForTimeout(300);
    const tree = await page.locator('.sidebar .tree').first().boundingBox();
    const list = await page.locator('.bottom-panel__animations .list-row').first().boundingBox();
    const panel = await page.locator('.bottom-panel').boundingBox();
    check('Jerarquía y lista de animaciones visibles a la vez', !!tree && !!list && tree.width > 0 && list.width > 0);
    check('El panel inferior ocupa todo el ancho de la ventana', panel.x <= 1 && panel.width >= 1598, `x=${panel.x} w=${panel.width}`);
    check('La lista de animaciones es lo más a la izquierda del panel inferior', Math.abs(list.x - panel.x) < 4);
    await shot('35-layout-jerarquia-y-animaciones.png');
  },
  async escala() {
    await page.getByRole('button', { name: 'Design', exact: true }).click();
    await page.locator('.tree__row', { hasText: 'hover' }).first().click();
    const row = page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: /^Scale$/ }) });
    const inputs = row.locator('input');
    await inputs.first().fill('150');
    await inputs.first().press('Enter');
    await page.waitForTimeout(200);
    check('Scale X muestra 150 con el sufijo %', (await inputs.first().inputValue()) === '150' && (await row.locator('.number-field__suffix').first().textContent()) === '%');
    await page.waitForTimeout(1200);
    const saved = await page.evaluate(() => Object.values(localStorage).join(' '));
    const at = saved.indexOf('"scaleX"');
    check('El documento guarda el factor 1.5, no 150', /"scaleX":\s*1.5(?![0-9])/.test(saved), saved.slice(at, at + 40));
    await page.locator('.inspector').screenshot({ path: path.join(OUT, '36-escala-en-porcentaje.png') });
  },
};
for (const [name, run] of Object.entries(scenes)) if (!only || only === name) await run();
check('Sin errores de página', errors.length === 0, errors.join(' | '));
await browser.close();
process.exit(failed ? 1 : 0);
