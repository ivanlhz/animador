// Comprobaciones en Chrome real de las keys del Timeline: rectángulo de selección (filas de propiedad, fila
// resumen, Shift, clic en vacío, regla), arrastre y su cancelación, copiar/pegar (mismas pistas y otra capa),
// duplicar con Ctrl+D, deshacer, y que pegar una imagen siga funcionando.
// Uso: pnpm dev (en otra terminal) y después node scripts/check-timeline-keys.mjs   (pnpm check:timeline)
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = await mkdtemp(path.join(os.tmpdir(), 'animador-timeline-'));
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const setField = async (row, prefix, value) => {
  const rowLocator = page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: new RegExp(`^${row}$`) }) });
  const input = rowLocator.locator('.number-field', { has: page.locator(`span:text-is("${prefix}")`) }).locator('input');
  await input.fill(String(value));
  await input.press('Enter');
};
const setFrame = async (frame) => {
  const current = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
  await current.fill(String(frame));
  await current.press('Enter');
};
const drag = async (from, to, options = {}) => {
  if (options.shift) await page.keyboard.down('Shift');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  if (options.shift) await page.keyboard.up('Shift');
  await page.waitForTimeout(120);
};
const selectedCount = () => page.locator('.keyframe--selected:not(.keyframe--summary)').count();
const rowByLabel = (label) => page.locator('.timeline__row', { has: page.locator('.timeline__row-label--property', { hasText: new RegExp(`^${label}$`) }) });
/** Frames de las keys de la pista de una propiedad (de la capa que muestra el Timeline), por orden. */
const framesOf = async (rowIndex) =>
  (await page.locator('.timeline__row').nth(rowIndex).locator('.keyframe').evaluateAll((els) => els.map((e) => Number(/Frame (\d+)/.exec(e.title)[1])))).sort((a, b) => a - b);
const center = async (locator) => {
  const b = await locator.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
/** Vacía la selección con un clic en un hueco: sin selección no hay panel de interpolación y las filas están donde se miden. */
const clearKeys = async () => {
  await page.locator('.timeline__row-track').nth(1).click({ position: { x: 2, y: 2 } });
  await page.waitForTimeout(150);
};
/** Rodea con un rectángulo las dos keys de la fila X (se mide de nuevo cada vez: el panel de interpolación mueve las filas). */
const marqueeX = async () => {
  await clearKeys();
  const keys = page.locator('.timeline__row').nth(1).locator('.keyframe');
  const first = await center(keys.nth(0));
  const last = await center(keys.nth(1));
  await drag({ x: first.x - 20, y: first.y - 8 }, { x: last.x + 20, y: last.y + 8 });
  await page.waitForTimeout(150);
};
const layerRow = (n) => page.locator('.tree__row:not(.tree__row--artboard)').nth(n);

await page.goto(URL);
await page.evaluate(
  () =>
    new Promise((resolve) => {
      localStorage.clear();
      const open = indexedDB.open('animador', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('autosave');
      open.onerror = () => resolve();
      open.onsuccess = () => {
        const clear = open.result.transaction('autosave', 'readwrite').objectStore('autosave').clear();
        clear.onsuccess = clear.onerror = () => resolve();
      };
    }),
);
await page.reload();
await page.waitForSelector('.stage canvas');
const box = await page.locator('.stage canvas').boundingBox();
const c = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };

// Dos rectángulos: el segundo queda arriba en Hierarchy (índice 0).
await page.keyboard.press('KeyR');
await drag({ x: c.x - 200, y: c.y - 60 }, { x: c.x - 120, y: c.y + 20 });
await page.keyboard.press('KeyR');
await drag({ x: c.x + 100, y: c.y - 60 }, { x: c.x + 180, y: c.y + 20 });
await page.keyboard.press('Tab');
const addTimeline = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
if (await addTimeline.count()) await addTimeline.click();

// Capa A (Hierarchy 1): keys de X en 10 y 20, y de Y en 20 y 40.
await layerRow(1).click();
await setFrame(10);
await setField('Position', 'X', 300);
await setFrame(20);
await setField('Position', 'X', 400);
await setField('Position', 'Y', 100);
await setFrame(40);
await setField('Position', 'Y', 200);
await page.waitForSelector('.timeline__row-label--property');
// Filas: 0 resumen de A, 1 X, 2 Y
check('Preparación: X tiene keys en 10 y 20, Y en 20 y 40', (await framesOf(1)).join() === '10,20' && (await framesOf(2)).join() === '20,40', `${await framesOf(1)} / ${await framesOf(2)}`);

// ---- Rectángulo de selección ----
const xKeys = page.locator('.timeline__row').nth(1).locator('.keyframe');
const k10 = await center(xKeys.nth(0));
const k20 = await center(xKeys.nth(1));
const emptyRight = { x: k20.x + 120, y: k20.y };
await drag({ x: k10.x - 20, y: k10.y - 8 }, { x: k20.x + 20, y: k20.y + 8 });
check('El rectángulo sobre la fila X selecciona sus dos keys y nada más', (await selectedCount()) === 2, `seleccionadas=${await selectedCount()}`);
await page.screenshot({ path: path.join(OUT, 'marquee-filas.png') });

await drag(emptyRight, { x: emptyRight.x + 10, y: emptyRight.y + 4 });
check('Un rectángulo en vacío que no toca ningún rombo deselecciona', (await selectedCount()) === 0);

// Fila resumen: el rombo del frame 20 representa X e Y en 20.
const summary = page.locator('.timeline__row').nth(0).locator('.keyframe--summary');
const s20 = await center(summary.nth(1));
await drag({ x: s20.x - 15, y: s20.y - 8 }, { x: s20.x + 15, y: s20.y + 8 });
check('El rectángulo sobre un rombo resumen selecciona todas las keys que representa (X e Y en 20)', (await selectedCount()) === 2 && (await summary.nth(1).evaluate((e) => e.classList.contains('keyframe--selected'))), `seleccionadas=${await selectedCount()}`);

// Shift alterna: rodear de nuevo la key de Y en 20 la quita; añadir la de Y en 40 la suma.
const y40 = await center(page.locator('.timeline__row').nth(2).locator('.keyframe').nth(1));
await drag({ x: y40.x - 15, y: y40.y - 8 }, { x: y40.x + 15, y: y40.y + 8 }, { shift: true });
check('Shift + rectángulo suma a la selección actual', (await selectedCount()) === 3, `seleccionadas=${await selectedCount()}`);
const y20 = await center(page.locator('.timeline__row').nth(2).locator('.keyframe').nth(0));
await drag({ x: y20.x - 15, y: y20.y - 8 }, { x: y20.x + 15, y: y20.y + 8 }, { shift: true });
check('Shift + rectángulo sobre una key ya seleccionada la quita (como el Stage)', (await selectedCount()) === 2, `seleccionadas=${await selectedCount()}`);

// Clic en vacío sin arrastrar: deselecciona.
await page.mouse.click(emptyRight.x, emptyRight.y);
check('Clic en vacío sin arrastrar deselecciona', (await selectedCount()) === 0);

// La regla sigue moviendo el playhead y no dibuja rectángulo.
const ruler = await page.locator('.timeline__ruler-track').boundingBox();
await page.mouse.move(ruler.x + 200, ruler.y + 12);
await page.mouse.down();
check('En la regla no aparece rectángulo', (await page.locator('.timeline__marquee').count()) === 0);
await page.mouse.move(ruler.x + 260, ruler.y + 12, { steps: 3 });
await page.mouse.up();
const frameAfterScrub = Number(await page.locator('.timeline__control', { hasText: 'Current' }).locator('input').inputValue());
check('La regla sigue moviendo el playhead (scrub)', frameAfterScrub > 0, `frame=${frameAfterScrub}`);

// ---- Arrastre de keys y cancelación ----
await marqueeX();
const framesX = async () => framesOf(1);
const original = (await framesX()).join();
const grab = await center(xKeys.nth(1));
await page.mouse.move(grab.x, grab.y);
await page.mouse.down();
await page.mouse.move(grab.x + 40, grab.y, { steps: 4 });
const dragged = (await framesX()).join();
// El navegador cancela el gesto (p. ej. un dragstart sobre una selección de texto) y no llega ningún pointerup.
await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true })));
await page.mouse.move(grab.x + 120, grab.y, { steps: 4 });
check('Un pointercancel a mitad de arrastre lo termina: mover más el ratón ya no mueve las keys', dragged !== original && (await framesX()).join() === dragged, `${original} -> ${dragged} -> ${await framesX()}`);
await page.mouse.up();
await page.keyboard.press('Control+KeyZ');
check('Y el arrastre cancelado era un solo paso de deshacer', (await framesX()).join() === original, (await framesX()).join());
await marqueeX();
const beforeDrag = await center(xKeys.nth(1));
await drag({ x: beforeDrag.x, y: beforeDrag.y }, { x: beforeDrag.x - 30, y: beforeDrag.y });
const afterDrag = await center(xKeys.nth(1));
check('Después, el siguiente arrastre sigue al cursor (escala descongelada)', Math.abs(afterDrag.x - (beforeDrag.x - 30)) <= 6, `x ${beforeDrag.x}->${afterDrag.x}`);
await page.keyboard.press('Control+KeyZ');

// ---- Arrastre que salta por encima de otra key de la misma pista ----
// React reordena los rombos de la pista al pasar por encima de otra key; el arrastre no puede perder la captura por eso.
await clearKeys();
const jumpFrom = await center(xKeys.nth(0));
const pxPerFrame = ((await center(xKeys.nth(1))).x - jumpFrom.x) / 10;
await page.mouse.move(jumpFrom.x, jumpFrom.y);
await page.mouse.down();
const jumpSeen = [];
for (const f of [3, 7, 11, 13, 15, 17]) {
  await page.mouse.move(jumpFrom.x + f * pxPerFrame, jumpFrom.y, { steps: 2 });
  await page.waitForTimeout(60);
  jumpSeen.push((await framesX()).join('/'));
}
await page.mouse.up();
check('Arrastrar una key por encima de otra de su pista sigue al cursor hasta soltar (10,20 -> 20,27)', jumpSeen[jumpSeen.length - 1] === '20/27', jumpSeen.join('  '));
await page.keyboard.press('Control+KeyZ');
check('y es un solo paso de deshacer', (await framesX()).join() === original, (await framesX()).join());

// ---- Rectángulo con keys ya seleccionadas y el panel de interpolación abierto ----
// El panel estrecha el Timeline; no puede abrirse ni cerrarse bajo el cursor mientras dura el gesto.
await marqueeX();
check('Preparación: con keys seleccionadas el panel de interpolación está abierto', (await page.locator('.interpolation').count()) === 1);
const y40Key = page.locator('.timeline__row').nth(2).locator('.keyframe').nth(1);
const y40Before = await center(y40Key);
await page.mouse.move(y40Before.x - 25, y40Before.y - 8);
await page.mouse.down();
await page.mouse.move(y40Before.x + 5, y40Before.y + 8, { steps: 5 });
const y40During = await center(y40Key);
check('Durante el rectángulo el panel sigue abierto y los rombos no se mueven', (await page.locator('.interpolation').count()) === 1 && Math.abs(y40During.x - y40Before.x) < 1, `x ${y40Before.x} -> ${y40During.x}`);
await page.mouse.up();
await page.waitForTimeout(150);
const selectedY40 = await y40Key.evaluate((e) => e.classList.contains('keyframe--selected'));
check('El rectángulo que empieza con keys seleccionadas selecciona justo lo que toca (solo Y40)', selectedY40 && (await selectedCount()) === 1, `seleccionadas=${await selectedCount()}`);
await clearKeys();

// ---- Copiar y pegar ----
// Escribir en un campo no copia keys.
await marqueeX();
const currentInput = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
await currentInput.focus();
await page.keyboard.press('Control+KeyC');
await setFrame(30);
await marqueeX();
await page.keyboard.press('Control+KeyV');
check('Ctrl+C dentro de un campo de texto no copia keys (y Ctrl+V sin copia previa no pega)', (await framesX()).join() === original, (await framesX()).join());

await page.keyboard.press('Control+KeyC');
await setFrame(30);
await page.keyboard.press('Control+KeyV');
check('Ctrl+C / Ctrl+V pega en el playhead conservando el espaciado', (await framesX()).join() === '10,20,30,40', (await framesX()).join());
check('Las keys pegadas quedan seleccionadas', (await selectedCount()) === 2, `seleccionadas=${await selectedCount()}`);
await page.screenshot({ path: path.join(OUT, 'pegado.png') });
await page.keyboard.press('Control+KeyZ');
check('Deshacer quita todo el pegado de una vez', (await framesX()).join() === original, (await framesX()).join());

// Pegar en otra capa (la de arriba en Hierarchy, que tiene que estar seleccionada sola).
await layerRow(0).click();
await setFrame(5);
await page.keyboard.press('Control+KeyV');
await page.waitForTimeout(100);
const rowsAfterPaste = await page.locator('.timeline__row-label--property').allTextContents();
const bFrames = await page.locator('.timeline__row').evaluateAll((rows) => rows.map((r) => [...r.querySelectorAll('.keyframe')].map((k) => /Frame (\d+)/.exec(k.title)[1]).join('|')));
check('Con otra capa seleccionada, pega en su propiedad equivalente (X en 5 y 15, el playhead y el espaciado)', bFrames.filter((f) => f === '5|15').length === 2, `${rowsAfterPaste.join(',')} / ${bFrames.join(' ; ')}`);
check('La capa original conserva sus keys (X en 10 y 20)', bFrames.includes('10|20'), bFrames.join(' ; '));
await page.keyboard.press('Control+KeyZ');

// ---- Duplicar ----
await layerRow(1).click();
await setFrame(0);
const xNow = page.locator('.timeline__row').nth(1).locator('.keyframe');
const a10 = await center(xNow.nth(0));
const a20 = await center(xNow.nth(1));
await marqueeX();
const layersBefore = await page.locator('.tree__row:not(.tree__row--artboard)').count();
await page.keyboard.press('Control+KeyD');
check('Ctrl+D con keys seleccionadas las duplica justo después de la última (10,20 -> 10,20,21,31)', (await framesX()).join() === '10,20,21,31', (await framesX()).join());
check('Ctrl+D con keys no duplica capas', (await page.locator('.tree__row:not(.tree__row--artboard)').count()) === layersBefore);
await page.keyboard.press('Control+KeyZ');
check('Deshacer revierte el duplicado en un paso', (await framesX()).join() === original, (await framesX()).join());
await clearKeys();
await page.keyboard.press('Control+KeyD');
check('Ctrl+D sin keys seleccionadas sigue duplicando la capa', (await page.locator('.tree__row:not(.tree__row--artboard)').count()) === layersBefore + 1);
await page.keyboard.press('Control+KeyZ');

// ---- Pegar imagen con keys copiadas ----
await marqueeX();
const keysBeforeImage = await page.locator('.keyframe:not(.keyframe--summary)').count();
await page.keyboard.press('Control+KeyC');
const imageLayers = await page.evaluate(async () => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  canvas.getContext('2d').fillRect(0, 0, 16, 16);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const transfer = new DataTransfer();
  transfer.items.add(new File([blob], 'pixel.png', { type: 'image/png' }));
  document.body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }));
  return null;
});
void imageLayers;
await page.waitForTimeout(500);
check('Pegar una imagen con keys copiadas crea la capa de imagen y no pega keys', (await page.locator('.tree__row:not(.tree__row--artboard)').count()) === layersBefore + 1 && (await page.locator('.keyframe:not(.keyframe--summary)').count()) === keysBeforeImage, `capas ${await page.locator('.tree__row:not(.tree__row--artboard)').count()} (antes ${layersBefore}), keys ${keysBeforeImage}`);

check('Sin errores de página', errors.length === 0, errors.join(' | '));
console.log(`Capturas temporales en ${OUT}`);
await browser.close();
console.log(failed === 0 ? '\nTodo OK' : `\n${failed} comprobaciones fallaron`);
process.exit(failed === 0 ? 0 : 1);
