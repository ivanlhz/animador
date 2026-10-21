// Capturas del panel Hierarchy en reposo, con hover, selección múltiple y a mitad de un arrastre, en los dos temas.
// Uso: pnpm dev (en otra terminal) y después node scripts/capture-hierarchy.mjs
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';

const URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.resolve('evidence');
mkdirSync(OUT, { recursive: true });
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(error.message));
const written = [];
// Cualquier fallo (selector que no aparece, excepción en la página, captura vacía) deja el código de salida en 1.
try {
await page.goto(URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('.stage canvas');

const b = await page.locator('.stage canvas').boundingBox();
const cx = Math.round(b.x + b.width / 2);
const cy = Math.round(b.y + b.height / 2);
const rows = page.locator('.tree__row:not(.tree__row--artboard)');
const rename = async (row, name) => {
  await row.locator('.tree__name').dblclick();
  await page.locator('.tree__name input').fill(name);
  await page.locator('.tree__name input').press('Enter');
};
for (let i = 0; i < 4; i++) {
  await page.keyboard.press(i % 2 ? 'KeyO' : 'KeyR');
  await page.mouse.move(cx - 150 + i * 60, cy - 100 + i * 20);
  await page.mouse.down();
  await page.mouse.move(cx - 100 + i * 60, cy - 60 + i * 20, { steps: 4 });
  await page.mouse.up();
}
// Filas, de arriba abajo: 3, 2, 1, 0. Se agrupan las dos de abajo y se nombran.
await rename(rows.nth(0), 'Botón');
await rename(rows.nth(1), 'Sombra');
await rename(rows.nth(2), 'Cara');
await rename(rows.nth(3), 'Fondo');
await rows.nth(2).click();
await rows.nth(3).click({ modifiers: ['Shift'] });
await page.keyboard.press('Control+KeyG');
await rename(page.locator('.tree__row', { hasText: 'Group' }), 'Personaje');
await rows.filter({ hasText: 'Sombra' }).getByRole('button', { name: 'Ocultar' }).click();
await rows.filter({ hasText: 'Fondo' }).getByRole('button', { name: 'Bloquear' }).click();
await page.mouse.move(900, 900);

const sidebar = page.locator('.sidebar');
const shot = async (theme, name) => {
  const file = path.join(OUT, `24-jerarquia-${name}-${theme}.png`);
  await page.screenshot({ path: file, clip: { ...(await sidebar.boundingBox()), height: 430 } });
  written.push(file);
};
const rowNamed = (n) => page.locator('.tree__row', { has: page.locator('.tree__name', { hasText: new RegExp(`^${n}$`) }) });

for (const theme of ['oscuro', 'claro']) {
  await page.evaluate((t) => (document.documentElement.dataset.theme = t === 'oscuro' ? 'dark' : 'light'), theme);
  await page.mouse.move(900, 900);
  await page.locator('.tree__row--artboard').click();
  await page.mouse.move(900, 900);
  await shot(theme, 'reposo');

  await rowNamed('Cara').hover();
  await shot(theme, 'hover');

  await rowNamed('Botón').click();
  await rowNamed('Sombra').click({ modifiers: ['Control'] });
  await rowNamed('Cara').click({ modifiers: ['Control'] });
  await page.mouse.move(900, 900);
  await shot(theme, 'seleccion-multiple');
  await page.locator('.tree__row--artboard').click();

  const orderOf = async () => (await page.locator('.tree__row:not(.tree__row--artboard) .tree__name').allTextContents()).join('|');
  const lockedBefore = await page.locator('.tree__lock--on').count();
  const orderBefore = await orderOf();
  // Arrastre a medias: Botón entre Sombra y Personaje (línea) y sobre Personaje (contorno).
  const src = await rowNamed('Botón').boundingBox();
  const sombra = await rowNamed('Sombra').boundingBox();
  await page.mouse.move(src.x + 60, src.y + src.height / 2);
  await page.mouse.down();
  await page.mouse.move(src.x + 60, src.y + 12, { steps: 3 });
  await page.mouse.move(sombra.x + 60, sombra.y + sombra.height - 3, { steps: 6 });
  await page.mouse.move(sombra.x + 61, sombra.y + sombra.height - 2, { steps: 2 });
  await page.waitForTimeout(100);
  await shot(theme, 'arrastre-entre-filas');
  const grupo = await rowNamed('Personaje').boundingBox();
  await page.mouse.move(grupo.x + 80, grupo.y + grupo.height / 2, { steps: 6 });
  await page.mouse.move(grupo.x + 81, grupo.y + grupo.height / 2, { steps: 2 });
  await page.waitForTimeout(100);
  await shot(theme, 'arrastre-dentro-de-grupo');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.waitForTimeout(150);
  // Escape cancela el arrastre: solo se deshace si aun así cambió el orden; si no, Ctrl+Z desharía el último cambio real (el candado de Fondo).
  if ((await orderOf()) !== orderBefore) await page.keyboard.press('Control+KeyZ');
  if ((await orderOf()) !== orderBefore) throw new Error('El arrastre cancelado dejó la jerarquía en otro orden');
  if ((await page.locator('.tree__lock--on').count()) !== lockedBefore) throw new Error('Se perdió el candado de Fondo al restaurar el orden');
}
if (pageErrors.length) throw new Error(`Errores de página: ${pageErrors.join(' | ')}`);
const empty = written.filter((file) => !existsSync(file) || statSync(file).size === 0);
if (written.length !== 10 || empty.length) throw new Error(`Capturas incompletas: ${written.length}/10 escritas, vacías: ${empty.join(', ')}`);
console.log(`${written.length} capturas escritas en ${OUT}`);
} catch (error) {
  console.error(`capture-hierarchy falló: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
