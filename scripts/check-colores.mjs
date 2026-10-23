// Sección Colors del artboard (F83), por la interfaz real en Chrome y sin simular nada.
//   Se dibujan tres formas con el ratón: A (Fill y Stroke del mismo color con alfa distinto), B (el mismo color al 50 %) y
//   C (un degradado). Con el artboard seleccionado se comprueba la lista y los recuentos; cambiar un color se mide en
//   píxeles del Stage en todas sus apariciones. También: el alfa (se conserva o se aplica a todas), el arrastre en vivo,
//   un solo Ctrl+Z, el botón de seleccionar y Animate (la key se reemplaza y no se crea ninguna).
// Uso: vite en un puerto libre (pnpm exec vite --port 5455 --strictPort) y node scripts/check-colores.mjs.
//   Otro puerto: $env:ANIMADOR_URL='http://127.0.0.1:5455/'. $env:HEADED='1' abre Chrome con ventana.
// Captura en evidence\ (ignorada) y código 1 si algo falla.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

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
const KEYED = '#111111';
const WHITE = '#FFFFFF';

const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** Color con alfa sobre el fondo blanco del artboard. */
const overWhite = (hex, alpha) => hexToRgb(hex).map((c) => Math.round(c * alpha + 255 * (1 - alpha)));
const near = (a, b, tolerance = 4) => a.length === b.length && a.every((c, i) => Math.abs(c - b[i]) <= tolerance);

const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(APP_URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('.stage canvas');

const tick = () => page.waitForTimeout(100);
const section = (name) => page.locator('.inspector section', { has: page.locator('h3', { hasText: new RegExp(`^${name}$`) }) });
const colorsSection = () => section('Colors');
const keyCount = () => page.locator('.keyframe:not(.keyframe--summary)').count();

async function waitFor(read, ok, timeout = 4000) {
  const start = Date.now();
  let value = await read();
  while (!ok(value) && Date.now() - start < timeout) {
    await page.waitForTimeout(60);
    value = await read();
  }
  return { ok: ok(value), value };
}

/** Centro del canvas: se mantiene al cambiar el tamaño del Stage (Animate), así que sirve de ancla. */
async function anchor() {
  const box = await page.locator('.stage canvas').boundingBox();
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

/** Puntos de medida, relativos al ancla. A: [-150,-250]..[-30,-160], B: [10,-250]..[130,-160], C: [-150,-100]..[130,0]. */
const POINTS = {
  aFill: [-90, -205],
  aStrokeOuter: [-155, -205],
  bFill: [70, -205],
  cLeft: [-140, -50],
  cRight: [120, -50],
  background: [0, 200],
};

async function pixel(name) {
  const a = await anchor();
  const [dx, dy] = POINTS[name];
  return page.evaluate(
    ([x, y]) => {
      const canvas = document.querySelector('.stage canvas');
      const rect = canvas.getBoundingClientRect();
      const sx = canvas.width / rect.width;
      const sy = canvas.height / rect.height;
      const data = canvas.getContext('2d').getImageData(Math.round((x - rect.left) * sx), Math.round((y - rect.top) * sy), 1, 1).data;
      return [data[0], data[1], data[2]];
    },
    [a.x + dx, a.y + dy],
  );
}

const pixels = async () => Object.fromEntries(await Promise.all(Object.keys(POINTS).map(async (name) => [name, await pixel(name)])));

/** Espera a que el píxel tenga ese color (el Stage se repinta en el siguiente fotograma). */
async function pixelIs(name, expected, tolerance = 4) {
  const result = await waitFor(() => pixel(name), (value) => near(value, expected, tolerance));
  return { ok: result.ok, detail: `${name}=${result.value} esperado ${expected}` };
}

async function drawRect([x0, y0], [x1, y1]) {
  const a = await anchor();
  await page.keyboard.press('KeyR');
  await page.mouse.move(a.x + x0, a.y + y0);
  await page.mouse.down();
  await page.mouse.move(a.x + x1, a.y + y1, { steps: 6 });
  await page.mouse.up();
  await section('Fill').waitFor();
}

/** Fija un color con el campo HEX del selector y lo cierra con Esc. */
async function setHex(swatch, hex) {
  await swatch.click();
  const field = page.locator('.cp__hex');
  await field.fill(hex);
  await field.press('Enter');
  await page.keyboard.press('Escape');
  await tick();
}

async function setAlpha(scope, percent) {
  const input = scope.locator('.color-field .number-field input').last();
  await input.fill(String(percent));
  await input.press('Enter');
  await tick();
}

const setMode = async (mode) => {
  await page.locator('button[aria-pressed]', { hasText: new RegExp(`^${mode}$`, 'i') }).click();
  await page.waitForFunction(([label]) => [...document.querySelectorAll('button[aria-pressed="true"]')].some((b) => b.textContent.trim().toLowerCase() === label), [mode]);
};

const selectArtboard = async () => {
  await page.locator('.tree__row--artboard').first().click();
  await colorsSection().waitFor();
};

/** Filas de la lista como "HEX|alfa|recuento". */
const listRows = () =>
  page.$$eval('.artboard-colors__row', (rows) =>
    rows.map((r) => [r.querySelector('.artboard-colors__hex').textContent, r.querySelector('.artboard-colors__alpha').textContent, r.querySelector('.artboard-colors__count').textContent].join('|')),
  );

async function listIs(expected) {
  const result = await waitFor(listRows, (rows) => rows.join(',') === expected.join(','));
  return { ok: result.ok, detail: `lista ${result.value.join(' ; ')}` };
}

/** Posiciones (en Hierarchy, sin el artboard) de las filas seleccionadas. */
const selectedRows = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.tree__row:not(.tree__row--artboard)')].flatMap((row, i) => (row.classList.contains('tree__row--selected') ? [i] : [])),
  );

const undo = async () => {
  await page.keyboard.press('Control+KeyZ');
  await tick();
};

const rowByHex = (hex, alpha = '') => colorsSection().locator('.artboard-colors__row', { has: page.locator('.artboard-colors__hex', { hasText: hex }) }).filter({ has: page.locator('.artboard-colors__alpha', { hasText: alpha ? new RegExp(`^${alpha}$`) : /^$/ }) });

// ====================== 1. Tres formas ======================
// A: Fill y Stroke del mismo color con alfa distinto. B: el mismo color al 50 %. C: degradado verde a rojo.
await drawRect([-150, -250], [-30, -160]);
await setHex(section('Fill').locator('.swatch').first(), RED);
await section('Stroke').locator('input[type="checkbox"]').check();
await setHex(section('Stroke').locator('.swatch').first(), RED);
await setAlpha(section('Stroke'), 50);
const thickness = page.locator('.inspector .field-row', { hasText: 'Thickness' }).locator('.number-field input').first();
await thickness.fill('20');
await thickness.press('Enter');
await tick();

await drawRect([10, -250], [130, -160]);
await setHex(section('Fill').locator('.swatch').first(), RED);
await setAlpha(section('Fill'), 50);

await drawRect([-150, -100], [130, 0]);
await section('Fill').getByRole('button', { name: 'Linear', exact: true }).click();
await setHex(page.locator('.inspector .field-row', { hasText: 'Stop 1' }).locator('.swatch'), GREEN);
await setHex(page.locator('.inspector .field-row', { hasText: 'Stop 2' }).locator('.swatch'), RED);

// ====================== 2. La lista del artboard ======================
await selectArtboard();
const baseList = [`${RED}||2 usos`, `${RED}|50 %|2 usos`, `${WHITE}||1 uso`, `${GREEN}||1 uso`];
const list = await listIs(baseList);
check('Con el artboard seleccionado aparece la sección Colors a la derecha', (await colorsSection().count()) === 1 && (await colorsSection().boundingBox()).x > 1100);
check('La lista agrupa por color exacto, con alfa y recuento, de más a menos usos', list.ok, list.detail);
const layout = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.artboard-colors__row')];
  return {
    swatches: rows.map((r) => Math.min(r.querySelector('.swatch').getBoundingClientRect().width, r.querySelector('.swatch').getBoundingClientRect().height)),
    fonts: ['.artboard-colors__hex', '.artboard-colors__alpha', '.artboard-colors__count'].map((s) => getComputedStyle(rows[0].querySelector(s)).fontSize),
    overflow: rows.some((r) => r.scrollWidth > r.clientWidth || r.getBoundingClientRect().right > document.querySelector('.inspector').getBoundingClientRect().right),
  };
});
check('Muestras de 24 px como mínimo, letra de 15 px y sin desbordar', layout.swatches.every((s) => s >= 24) && layout.fonts.every((f) => f === '15px') && !layout.overflow, JSON.stringify(layout));
check('El título avisa de que no crea keys nuevas', ((await colorsSection().locator('h3').getAttribute('title')) ?? '').includes('no crea keys nuevas'));
await page.mouse.move(5, 5);
await page.screenshot({ path: path.join(OUT, 'colores-1-seccion.png') });

const baseline = await pixels();
const checkBaseline = async (label) => {
  const results = await Promise.all([
    pixelIs('aFill', hexToRgb(RED)),
    pixelIs('aStrokeOuter', overWhite(RED, 0.5)),
    pixelIs('bFill', overWhite(RED, 0.5)),
    pixelIs('background', hexToRgb(WHITE)),
  ]);
  const gradient = await waitFor(
    pixels,
    (p) => near(p.cLeft, baseline.cLeft, 2) && near(p.cRight, baseline.cRight, 2),
  );
  check(label, results.every((r) => r.ok) && gradient.ok, results.map((r) => r.detail).join('; '));
};
await checkBaseline('Los píxeles del Stage son los esperados antes de tocar nada');
check('El degradado va del verde al rojo de izquierda a derecha', baseline.cLeft[1] > baseline.cLeft[0] && baseline.cRight[0] > baseline.cRight[1], `${baseline.cLeft} -> ${baseline.cRight}`);

// ====================== 3. Cambiar un color ======================
await colorsSection().locator('.artboard-colors__row').first().locator('.swatch').click();
await page.locator('.cp__hex').fill(SKY);
await page.locator('.cp__hex').press('Enter');
await tick();
const changedList = await listIs([`${SKY}||2 usos`, `${RED}|50 %|2 usos`, `${WHITE}||1 uso`, `${GREEN}||1 uso`]);
check('Cambiar el color sustituye el HEX de la fila y los demás no cambian', changedList.ok, changedList.detail);
check('El Fill de A cambia en el Stage', (await pixelIs('aFill', hexToRgb(SKY))).ok);
const afterChange = await waitFor(pixels, (p) => !near(p.cRight, baseline.cRight, 12));
check('La parada del degradado cambia (el lado rojo se vuelve celeste) y el verde no', afterChange.ok && near(afterChange.value.cLeft, baseline.cLeft, 20), `${baseline.cRight} -> ${afterChange.value.cRight}`);
check('Lo que tenía el mismo RGB con otro alfa no se toca (Stroke de A y B al 50 %)', (await pixelIs('aStrokeOuter', overWhite(RED, 0.5))).ok && (await pixelIs('bFill', overWhite(RED, 0.5))).ok);
await page.screenshot({ path: path.join(OUT, 'colores-2-cambiado.png') });
await page.keyboard.press('Escape');
await undo();
check('Un solo Ctrl+Z lo deshace todo', (await listIs(baseList)).ok);
await checkBaseline('Y los píxeles vuelven a los de antes');
await page.keyboard.press('Control+Shift+KeyZ');
await tick();
check('Rehacer lo vuelve a aplicar entero', (await listIs([`${SKY}||2 usos`, `${RED}|50 %|2 usos`, `${WHITE}||1 uso`, `${GREEN}||1 uso`])).ok && (await pixelIs('aFill', hexToRgb(SKY))).ok);
await undo();
await checkBaseline('Deshacer tras rehacer vuelve al principio');

// ====================== 4. Arrastre en vivo ======================
await colorsSection().locator('.artboard-colors__row').first().locator('.swatch').click();
const sv = page.locator('.cp__sv');
const box = await sv.boundingBox();
await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.85);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 6 });
const midDrag = await waitFor(() => pixel('aFill'), (p) => !near(p, hexToRgb(RED), 10));
const midDragC = await waitFor(pixels, (p) => !near(p.cRight, baseline.cRight, 12));
check('Durante el arrastre del selector el Stage se ve en vivo (A y el degradado)', midDrag.ok && midDragC.ok, `aFill=${midDrag.value}`);
await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2, { steps: 6 });
await page.mouse.up();
await tick();
const dragged = await pixel('aFill');
await page.keyboard.press('Escape');
await undo();
check('Todo el arrastre es un solo paso de deshacer', (await listIs(baseList)).ok && (await pixelIs('aFill', hexToRgb(RED))).ok, `tras el arrastre aFill=${dragged}`);

// ====================== 5. Alfa ======================
// Sin tocar el alfa cada aparición conserva el suyo; cambiándolo se aplica a todas.
await rowByHex(RED, '50 %').locator('.swatch').click();
await page.locator('.cp__hex').fill(VIOLET);
await page.locator('.cp__hex').press('Enter');
await tick();
check('El selector escribe su RGBA: el RGB nuevo con el mismo alfa del selector (50 %) se ve en lista y píxeles', (await listIs([`${RED}||2 usos`, `${VIOLET}|50 %|2 usos`, `${WHITE}||1 uso`, `${GREEN}||1 uso`])).ok && (await pixelIs('bFill', overWhite(VIOLET, 0.5))).ok);
check('Cambia también el Stroke de A, que era del mismo color', (await pixelIs('aStrokeOuter', overWhite(VIOLET, 0.5))).ok);
const alphaInput = page.locator('.cp__fields .number-field input').last();
await alphaInput.fill('25');
await alphaInput.press('Enter');
await tick();
await page.keyboard.press('Escape');
check('Cambiar el alfa se aplica a todas las apariciones', (await listIs([`${RED}||2 usos`, `${VIOLET}|25 %|2 usos`, `${WHITE}||1 uso`, `${GREEN}||1 uso`])).ok && (await pixelIs('bFill', overWhite(VIOLET, 0.25))).ok && (await pixelIs('aStrokeOuter', overWhite(VIOLET, 0.25))).ok);
await undo();
await undo();
check('Dos Ctrl+Z (RGB y alfa) devuelven el principio', (await listIs(baseList)).ok);
await checkBaseline('Con sus píxeles');

// ====================== 6. Seleccionar lo que usa un color ======================
await rowByHex(RED, '50 %').getByRole('button', { name: /^Seleccionar/ }).click();
await tick();
const sel50 = await selectedRows();
check('El botón de seleccionar elige las formas del color (A y B) en Hierarchy', sel50.join() === '1,2', `filas ${sel50}`);
check('El Inspector pasa a la selección múltiple', (await page.locator('.inspector[data-multi]').count()) === 1);
await page.mouse.move(5, 5);
await page.screenshot({ path: path.join(OUT, 'colores-3-seleccionar.png') });
await selectArtboard();
await rowByHex(GREEN).getByRole('button', { name: /^Seleccionar/ }).click();
await tick();
check('El verde solo lo usa C', (await selectedRows()).join() === '0', `filas ${await selectedRows()}`);
await selectArtboard();
await rowByHex(WHITE).getByRole('button', { name: /^Seleccionar/ }).click();
await tick();
check('El color que solo usa el fondo selecciona el artboard', (await page.locator('.tree__row--artboard.tree__row--selected').count()) === 1 && (await selectedRows()).length === 0);

// ====================== 7. Animate: se reemplazan los valores, sin keys nuevas ======================
await setMode('animate');
const addTimeline = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
if (await addTimeline.count()) await addTimeline.click();
const frameInput = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
await frameInput.fill('20');
await frameInput.press('Enter');
// A es la tercera fila de Hierarchy (C, B, A). Se crea la key y se deja con el rojo de diseño.
await page.locator('.tree__row:not(.tree__row--artboard)').nth(2).click();
await page.locator('.inspector:not([data-multi])').waitFor();
await setHex(section('Fill').locator('.swatch').first(), KEYED);
const keysAfterKeyed = await keyCount();
await setHex(section('Fill').locator('.swatch').first(), RED);
const keys = await keyCount();
check('En Animate el cambio de color crea la key de A en el playhead', keys >= 1 && keys === keysAfterKeyed, `keys=${keys}`);
await selectArtboard();
const animateList = await listRows();
const redRow = animateList.find((r) => r.startsWith(`${RED}||`));
const redUses = Number(redRow?.split('|')[2].split(' ')[0]);
check('La key de color cuenta como un uso más del rojo (Fill de A, parada de C y la key)', redUses === 2 + keys, `${redRow}, keys=${keys}`);
check('Animate: A se ve rojo en el frame 20', (await pixelIs('aFill', hexToRgb(RED))).ok);

await colorsSection().locator('.artboard-colors__row').first().locator('.swatch').click();
await page.locator('.cp__hex').fill(SKY);
await page.locator('.cp__hex').press('Enter');
await tick();
await page.keyboard.press('Escape');
check('Animate: la key se reemplaza (A se ve celeste en el frame 20)', (await pixelIs('aFill', hexToRgb(SKY))).ok);
check('Animate: no se crea ninguna key nueva', (await keyCount()) === keys, `keys ${keys} -> ${await keyCount()}`);
check('Animate: la lista refleja el cambio con los mismos usos', (await rowByHex(SKY).first().locator('.artboard-colors__count').textContent()) === `${redUses} usos`);
await page.screenshot({ path: path.join(OUT, 'colores-4-animate.png') });
// En el frame 0 se ve el valor de diseño (o la key, que no cambia antes de su frame): en los dos casos ya es celeste.
await frameInput.fill('0');
await frameInput.press('Enter');
check('Animate: el valor de diseño también cambió (frame 0)', (await pixelIs('aFill', hexToRgb(SKY))).ok);
await frameInput.fill('20');
await frameInput.press('Enter');
await undo();
check('Animate: un solo Ctrl+Z lo deshace (rojo otra vez en la key y en el diseño)', (await pixelIs('aFill', hexToRgb(RED))).ok && (await keyCount()) === keys);
await setMode('design');
await selectArtboard();
check('De vuelta en Design la lista es la del principio más la key', (await rowByHex(RED).first().locator('.artboard-colors__count').textContent()) === `${redUses} usos`);

check('Sin errores de página', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${total - failed} OK, ${failed} FALLO`);
process.exit(failed ? 1 : 0);
