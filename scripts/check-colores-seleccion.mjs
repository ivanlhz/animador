// Sección Selected Colors (F84), por la interfaz real en Chrome y sin simular nada.
//   Se dibujan cuatro formas con el ratón: X (rojo, fuera del grupo), A (rojo) y B (verde) que se agrupan, e Y (verde,
//   fuera). Con el grupo seleccionado se comprueba que la lista solo trae los colores del grupo; cambiar uno se mide en
//   píxeles dentro del grupo y fuera (no cambia), el arrastre en vivo, un solo Ctrl+Z y rehacer. Lo mismo con una
//   multi-selección por marquee (X y el grupo), y que con una sola forma no sale. Con el artboard sigue Colors.
// Uso: vite en un puerto libre (pnpm exec vite --port 5455 --strictPort) y node scripts/check-colores-seleccion.mjs.
//   Otro puerto: $env:ANIMADOR_URL='http://127.0.0.1:5455/'. $env:HEADED='1' abre Chrome con ventana.
// Capturas en evidence\ (ignorada) y código 1 si algo falla.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fillRow } from './lib/paint-ui.mjs';

const APP_URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.resolve('evidence');
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath, headless: !process.env.HEADED });
const errors = [];
let failed = 0;
let total = 0;
const check = (name, ok, detail = '') => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const RED = '#E11D48';
const GREEN = '#16A34A';
const SKY = '#0EA5E9';
const VIOLET = '#7C3AED';
const WHITE = '#FFFFFF';

const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const near = (a, b, tolerance = 4) => a.length === b.length && a.every((c, i) => Math.abs(c - b[i]) <= tolerance);

const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(APP_URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('.stage canvas');

const tick = () => page.waitForTimeout(100);
const section = (name) => page.locator('.inspector section', { has: page.locator('h3', { hasText: new RegExp(`^${name}$`) }) });
const selectedColors = () => section('Selected Colors');

async function waitFor(read, ok, timeout = 4000) {
  const start = Date.now();
  let value = await read();
  while (!ok(value) && Date.now() - start < timeout) {
    await page.waitForTimeout(60);
    value = await read();
  }
  return { ok: ok(value), value };
}

async function anchor() {
  const box = await page.locator('.stage canvas').boundingBox();
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

/** Puntos de medida, relativos al ancla. X: [-150,-250]..[-30,-160], A: [10,-250]..[130,-160], B: [-150,-100]..[-30,0], Y: [10,-100]..[130,0]. */
const POINTS = { x: [-65, -185], a: [95, -185], b: [-65, -30], y: [95, -30], background: [0, 200] };

async function pixel(name) {
  const a = await anchor();
  const [dx, dy] = POINTS[name];
  return page.evaluate(
    ([x, y]) => {
      const canvas = document.querySelector('.stage canvas');
      const rect = canvas.getBoundingClientRect();
      const data = canvas.getContext('2d').getImageData(Math.round((x - rect.left) * (canvas.width / rect.width)), Math.round((y - rect.top) * (canvas.height / rect.height)), 1, 1).data;
      return [data[0], data[1], data[2]];
    },
    [a.x + dx, a.y + dy],
  );
}

/** Espera a que el píxel tenga ese color (el Stage se repinta en el siguiente fotograma). */
async function pixelIs(name, expected, tolerance = 4) {
  const result = await waitFor(() => pixel(name), (value) => near(value, expected, tolerance));
  return { ok: result.ok, detail: `${name}=${result.value} esperado ${expected}` };
}

async function pixelsAre(expected) {
  const results = await Promise.all(Object.entries(expected).map(([name, hex]) => pixelIs(name, hexToRgb(hex))));
  return { ok: results.every((r) => r.ok), detail: results.map((r) => r.detail).join('; ') };
}

const treeRows = () => page.locator('.tree__row:not(.tree__row--artboard)').count();

async function drawRect([x0, y0], [x1, y1]) {
  const a = await anchor();
  const rows = await treeRows();
  await page.keyboard.press('KeyR');
  await page.mouse.move(a.x + x0, a.y + y0);
  await page.mouse.down();
  await page.mouse.move(a.x + x1, a.y + y1, { steps: 6 });
  await page.mouse.up();
  await waitFor(treeRows, (n) => n === rows + 1);
  await fillRow(page).waitFor();
}

async function setHex(swatch, hex) {
  await swatch.click();
  const field = page.locator('.cp__hex');
  await field.fill(hex);
  await field.press('Enter');
  await page.keyboard.press('Escape');
  await tick();
}

async function drawFilled(from, to, hex) {
  await drawRect(from, to);
  await setHex(fillRow(page).locator('.swatch'), hex);
}

/** Filas de Selected Colors como "HEX|alfa|recuento", en el orden en que salen. */
const listRows = () =>
  page.$$eval('.inspector section[aria-label="Selected Colors"] .artboard-colors__row', (rows) =>
    rows.map((r) => [r.querySelector('.artboard-colors__hex').textContent, r.querySelector('.artboard-colors__alpha').textContent, r.querySelector('.artboard-colors__count').textContent].join('|')),
  );

async function listIs(expected) {
  const sorted = (rows) => [...rows].sort().join(',');
  const result = await waitFor(listRows, (rows) => sorted(rows) === sorted(expected));
  return { ok: result.ok, detail: `lista ${result.value.join(' ; ')}` };
}

const rowByHex = (hex) => selectedColors().locator('.artboard-colors__row', { has: page.locator('.artboard-colors__hex', { hasText: hex }) });

async function pickColor(hex, newHex) {
  await rowByHex(hex).locator('.swatch').click();
  await page.locator('.cp__hex').fill(newHex);
  await page.locator('.cp__hex').press('Enter');
  await tick();
}

const undo = async () => {
  await page.keyboard.press('Control+KeyZ');
  await tick();
};

const clickAt = async ([dx, dy], { shift = false } = {}) => {
  const a = await anchor();
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.click(a.x + dx, a.y + dy);
  if (shift) await page.keyboard.up('Shift');
  await tick();
};

// ====================== 1. Las cuatro formas ======================
await drawFilled([-150, -250], [-30, -160], RED); // X, fuera del grupo
await drawFilled([10, -250], [130, -160], RED); // A
await drawFilled([-150, -100], [-30, 0], GREEN); // B
await drawFilled([10, -100], [130, 0], GREEN); // Y, fuera del grupo
await page.keyboard.press('KeyV');
const before = { x: RED, a: RED, b: GREEN, y: GREEN, background: WHITE };
await page.screenshot({ path: path.join(OUT, 'colores-sel-0-formas.png') });
check('Las cuatro formas se ven con sus colores', (await pixelsAre(before)).ok, (await pixelsAre(before)).detail);

// Una sola forma seleccionada: no sale Selected Colors.
await clickAt(POINTS.a);
await fillRow(page).waitFor();
check('Con una sola forma seleccionada no hay Selected Colors', (await selectedColors().count()) === 0);

// A y B se agrupan.
await clickAt(POINTS.b, { shift: true });
await page.locator('.inspector[data-multi="2"]').waitFor();
check('Con A y B seleccionadas sale Selected Colors (multi-selección)', (await selectedColors().count()) === 1);
await page.keyboard.press('Control+KeyG');
await tick();
await selectedColors().waitFor();

// ====================== 2. Grupo seleccionado ======================
const groupList = ['#E11D48||1 uso', '#16A34A||1 uso'];
const listed = await listIs(groupList);
check('Con el grupo seleccionado la lista trae solo sus colores (rojo de A y verde de B), con un uso cada uno', listed.ok, listed.detail);
check('Y la sección Colors del artboard no está', (await section('Colors').count()) === 0);
const layout = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.inspector section[aria-label="Selected Colors"] .artboard-colors__row')];
  const inspector = document.querySelector('.inspector').getBoundingClientRect();
  return {
    heights: rows.map((r) => r.getBoundingClientRect().height),
    swatches: rows.map((r) => Math.min(r.querySelector('.swatch').getBoundingClientRect().width, r.querySelector('.swatch').getBoundingClientRect().height)),
    fonts: ['.artboard-colors__hex', '.artboard-colors__alpha', '.artboard-colors__count'].map((s) => getComputedStyle(rows[0].querySelector(s)).fontSize),
    overflow: rows.some((r) => r.scrollWidth > r.clientWidth || r.getBoundingClientRect().right > inspector.right),
  };
});
check('Filas de 48 px como mínimo, muestras de 24 px, letra de 15 px y sin desbordar', layout.heights.every((h) => h >= 48) && layout.swatches.every((s) => s >= 24) && layout.fonts.every((f) => f === '15px') && !layout.overflow, JSON.stringify(layout));
check('El título explica el ámbito y que no crea keys', ((await selectedColors().locator('h3').getAttribute('title')) ?? '').includes('no crea keys nuevas'));
await page.mouse.move(5, 5);
await page.screenshot({ path: path.join(OUT, 'colores-sel-1-grupo.png') });

// Cambiar el rojo del grupo: A cambia, X (también roja, fuera) no.
await pickColor(RED, SKY);
const changed = { x: RED, a: SKY, b: GREEN, y: GREEN, background: WHITE };
const afterChange = await pixelsAre(changed);
check('Cambiar el rojo del grupo cambia A y deja X (mismo rojo, fuera) como estaba', afterChange.ok, afterChange.detail);
check('La lista refleja el cambio', (await listIs(['#0EA5E9||1 uso', '#16A34A||1 uso'])).ok);
await page.mouse.move(5, 5);
await page.screenshot({ path: path.join(OUT, 'colores-sel-2-grupo-cambiado.png') });
await page.keyboard.press('Escape');
await undo();
check('Un solo Ctrl+Z lo deshace', (await listIs(groupList)).ok && (await pixelsAre(before)).ok, (await pixelsAre(before)).detail);
await page.keyboard.press('Control+Shift+KeyZ');
await tick();
check('Rehacer lo vuelve a aplicar y X sigue roja', (await pixelsAre(changed)).ok);
await undo();
check('Deshacer tras rehacer vuelve al principio', (await pixelsAre(before)).ok);

// Arrastre en vivo: el verde del grupo; Y (también verde, fuera) no se mueve.
await rowByHex(GREEN).locator('.swatch').click();
const sv = page.locator('.cp__sv');
const box = await sv.boundingBox();
await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.85);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 6 });
const midDrag = await waitFor(() => pixel('b'), (p) => !near(p, hexToRgb(GREEN), 10));
check('Durante el arrastre del selector B se ve cambiar en vivo', midDrag.ok, `b=${midDrag.value}`);
check('Y mientras tanto Y (mismo verde, fuera del grupo) no se mueve', (await pixelIs('y', hexToRgb(GREEN))).ok);
await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2, { steps: 6 });
await page.mouse.up();
await tick();
await page.keyboard.press('Escape');
await undo();
check('Todo el arrastre es un solo paso de deshacer', (await pixelsAre(before)).ok, (await pixelsAre(before)).detail);

// El botón de seleccionar elige, dentro del grupo, las formas del color.
await rowByHex(GREEN).getByRole('button', { name: /^Seleccionar/ }).click();
await tick();
const onlyB = await page.evaluate(() => [...document.querySelectorAll('.tree__row.tree__row--selected')].map((r) => r.textContent.trim()));
check('Seleccionar en una fila elige solo la forma del grupo que lo usa (B), no Y', onlyB.length === 1, onlyB.join(' | '));

// ====================== 3. Multi-selección por marquee ======================
await page.keyboard.press('KeyV');
await clickAt([0, 200]);
// El rectángulo toca X y B (que está en el grupo, así que entra el grupo entero); deja fuera Y.
const a0 = await anchor();
await page.mouse.move(a0.x - 175, a0.y - 275);
await page.mouse.down();
await page.mouse.move(a0.x - 15, a0.y + 15, { steps: 8 });
await page.mouse.up();
await page.locator('.inspector[data-multi]').waitFor();
await selectedColors().waitFor();
const multiList = ['#E11D48||2 usos', '#16A34A||1 uso'];
const multi = await listIs(multiList);
check('Con X y el grupo seleccionados por marquee, Selected Colors suma sus colores (rojo 2, verde 1)', multi.ok, multi.detail);
await page.mouse.move(5, 5);
await page.screenshot({ path: path.join(OUT, 'colores-sel-3-marquee.png') });

await pickColor(GREEN, VIOLET);
const multiChanged = { x: RED, a: RED, b: VIOLET, y: GREEN, background: WHITE };
const multiAfter = await pixelsAre(multiChanged);
check('Cambiar el verde: B cambia y Y (mismo verde, fuera de la selección) no', multiAfter.ok, multiAfter.detail);
await page.keyboard.press('Escape');
await undo();
check('Un solo Ctrl+Z en la multi-selección', (await listIs(multiList)).ok && (await pixelsAre(before)).ok);

await pickColor(RED, SKY);
const redAfter = await pixelsAre({ x: SKY, a: SKY, b: GREEN, y: GREEN, background: WHITE });
check('Cambiar el rojo cambia X y A (las dos de la selección)', redAfter.ok, redAfter.detail);
await page.keyboard.press('Escape');
await undo();
check('Y un solo Ctrl+Z lo devuelve', (await pixelsAre(before)).ok);

// ====================== 4. Con el artboard sigue Colors ======================
await page.locator('.tree__row--artboard').first().click();
await section('Colors').waitFor();
check('Con el artboard seleccionado sigue la sección Colors y no Selected Colors', (await section('Colors').count()) === 1 && (await selectedColors().count()) === 0);
const artboardRows = await page.$$eval('.artboard-colors__row .artboard-colors__count', (cells) => cells.map((c) => c.textContent));
check('Colors cuenta todo el artboard (rojo 2, verde 2, fondo 1)', artboardRows.slice().sort().join(',') === '1 uso,2 usos,2 usos', artboardRows.join(' ; '));

check('Sin errores de página', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${total - failed} OK, ${failed} FALLO`);
process.exit(failed ? 1 : 0);
