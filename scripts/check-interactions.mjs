// Comprobaciones de interacción en Chrome real: manejadores del Stage, Hierarchy,
// keys desde el Inspector, Interpolation panel, herramienta Artboard, selector de color,
// candado, orden de capas, Align, tema claro/oscuro/sistema y texto (T, edición en el lienzo,
// fuente y peso, deshacer y fuente local).
// Uso: pnpm dev (en otra terminal) y después node scripts/check-interactions.mjs
import { chromium } from 'playwright-core';
import { Font, Glyph, Path } from 'opentype.js/dist/opentype.mjs';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { addPaint, closeOptions, makeLinear, optionsPopover } from './lib/paint-ui.mjs';

const URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.resolve('evidence');
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const results = [];
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  results.push(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
  console.log(results[results.length - 1]);
};

/** Valor del campo numérico del Inspector por fila y prefijo (X, Y, W...). */
const field = async (row, prefix) => {
  const rowLocator = page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: new RegExp(`^${row}$`) }) });
  const input = prefix ? rowLocator.locator('.number-field', { has: page.locator(`span:text-is("${prefix}")`) }).locator('input') : rowLocator.locator('input').first();
  return Number(await input.inputValue());
};
const setField = async (row, prefix, value) => {
  const rowLocator = page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: new RegExp(`^${row}$`) }) });
  const input = prefix ? rowLocator.locator('.number-field', { has: page.locator(`span:text-is("${prefix}")`) }).locator('input') : rowLocator.locator('input').first();
  await input.fill(String(value));
  await input.press('Enter');
};
const drag = async (from, to) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
};

/** Deja el navegador como nuevo: localStorage y las copias de autoguardado de IndexedDB (si no, "recargar" las restaura). */
const clearStorage = () =>
  page.evaluate(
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

await page.goto(URL);
await clearStorage();
await page.reload();
await page.waitForSelector('.stage canvas');
const tabs = await page.getByRole('tab').allTextContents();
check('Pestañas de la Sidebar en el orden de Rive (Animations ya no está: vive en el panel inferior)', tabs.join(',') === 'Hierarchy,Data,Assets', tabs.join(','));
const tabsByShortcut = [];
for (const digit of ['2', '3', '1']) {
  await page.keyboard.press(`Control+Digit${digit}`);
  tabsByShortcut.push(await page.locator('[role="tab"][aria-selected="true"]').first().textContent());
}
check('Ctrl+2, Ctrl+3 y Ctrl+1 abren Data, Assets y Hierarchy', tabsByShortcut.join(',') === 'Data,Assets,Hierarchy', tabsByShortcut.join(','));
const box = await page.locator('.stage canvas').boundingBox();
const c = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };

// Elipse con O
await page.keyboard.press('KeyO');
await drag({ x: c.x - 50, y: c.y - 50 }, { x: c.x + 50, y: c.y + 50 });
const zoom = Number((await page.locator('.stage__zoom').textContent()).replace(/[^\d]/g, '')) / 100;
const width = await field('Size', 'W');
check('O + arrastrar crea una elipse del tamaño arrastrado', Math.abs(width - 100 / zoom) < 1.5, `W=${width}, zoom=${zoom}`);

// Rotar con el anillo del gizmo (radio 92 px de pantalla alrededor del origen, que está en el centro)
await drag({ x: c.x - 66, y: c.y - 66 }, { x: c.x + 66, y: c.y - 66 });
const rotation = await field('Rotation');
check('El anillo de rotación gira la forma alrededor de su origen', Math.abs(rotation - 90) < 3, `rotation=${rotation}`);
await setField('Rotation', null, 0);

// Escalar desde la esquina inferior derecha (escala desde el origen, en el centro)
await drag({ x: c.x + 50, y: c.y + 50 }, { x: c.x + 100, y: c.y + 100 });
const scaleX = await field('Scale', 'X');
check('El manejador de esquina escala (el Inspector lo muestra en %)', Math.abs(scaleX - 200) < 5, `scaleX=${scaleX}`);

// Mover el origen (Design) sin desplazar la forma
const xBefore = await field('Position', 'X');
await drag({ x: c.x, y: c.y }, { x: c.x + 40, y: c.y });
const originX = await field('Origin', 'X');
const xAfter = await field('Position', 'X');
check('Arrastrar el origen lo mueve y compensa la posición', Math.abs(originX - 20 / zoom) < 1.5 && Math.abs(xAfter - xBefore - 40 / zoom) < 1.5, `origin=${originX}, x ${xBefore}->${xAfter}`);
await page.screenshot({ path: path.join(OUT, '12-origen-movido.png') });

// Duplicar, agrupar, renombrar y ocultar desde Hierarchy
await page.keyboard.press('Control+KeyD');
let rows = await page.locator('.tree__row:not(.tree__row--artboard)').count();
check('Ctrl+D duplica', rows === 2, `filas=${rows}`);
await page.locator('.tree__row:not(.tree__row--artboard)').nth(1).click({ modifiers: ['Shift'] });
await page.keyboard.press('Control+KeyG');
const groupRow = page.locator('.tree__row', { hasText: 'Group' });
check('Ctrl+G agrupa la selección', (await groupRow.count()) === 1);
await groupRow.dblclick();
await page.locator('.tree__name input').fill('Bolas');
await page.locator('.tree__name input').press('Enter');
check('Doble clic renombra', (await page.locator('.tree__row', { hasText: 'Bolas' }).count()) === 1);
await page.locator('.tree__row', { hasText: 'Bolas' }).getByRole('button', { name: 'Ocultar' }).click();
check('El ojo oculta la capa', (await page.locator('.tree__row.tree__hidden', { hasText: 'Bolas' }).count()) === 1);
await page.locator('.tree__row', { hasText: 'Bolas' }).getByRole('button', { name: 'Mostrar' }).click();
await page.keyboard.press('Control+Shift+KeyG');
rows = await page.locator('.tree__row:not(.tree__row--artboard)').count();
check('Ctrl+Shift+G desagrupa', rows === 2, `filas=${rows}`);

// Animate: sin timeline se crea uno; cambiar una propiedad crea key
await page.locator('.tree__row:not(.tree__row--artboard)').first().click();
await page.keyboard.press('Tab');
const addTimeline = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
if (await addTimeline.count()) await addTimeline.click();
const current = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
await current.fill('30');
await current.press('Enter');
const keysBefore = await page.locator('.keyframe:not(.keyframe--summary)').count();
await setField('Position', 'X', 300);
const keysAfter = await page.locator('.keyframe:not(.keyframe--summary)').count();
const keyState = await page.locator('.inspector .key-btn[aria-label="Key x"]').getAttribute('data-key-state');
check('En Animate, cambiar X en el Inspector crea una key en el playhead', keysAfter === keysBefore + 1 && keyState === 'onKey', `keys ${keysBefore}->${keysAfter}, estado=${keyState}`);

// Botón de key: rombo de Rotation
await page.locator('.inspector .key-btn[aria-label="Key rotation"]').click();
check('El botón de key añade la key', (await page.locator('.inspector .key-btn[aria-label="Key rotation"]').getAttribute('data-key-state')) === 'onKey');

// Interpolation panel: Cubic + arrastrar un manejador de la curva
await page.locator('.keyframe:not(.keyframe--summary)').first().click();
await page.locator('.interpolation').getByRole('button', { name: 'Cubic' }).click();
const handle = page.locator('.curve-editor circle').first();
const hb = await handle.boundingBox();
await drag({ x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 }, { x: hb.x + 40, y: hb.y - 50 });
const x1 = Number(await page.locator('.curve-values input').nth(0).inputValue());
const y1 = Number(await page.locator('.curve-values input').nth(1).inputValue());
check('El editor de curva cambia x1/y1 al arrastrar', Math.abs(x1 - 0.42) > 0.05 && y1 > 0.1, `x1=${x1}, y1=${y1}`);
await page.screenshot({ path: path.join(OUT, '13-curva-editada.png') });
await page.keyboard.press('F6');
check('F6 pone Hold', (await page.locator('.interpolation [aria-pressed="true"]').textContent()) === 'Hold');

// Arrastrar la key y borrarla
const key = page.locator('.keyframe--selected:not(.keyframe--summary)').first();
const kb = await key.boundingBox();
const titleBefore = await key.getAttribute('title');
await drag({ x: kb.x + kb.width / 2, y: kb.y + kb.height / 2 }, { x: kb.x + kb.width / 2 + 60, y: kb.y + kb.height / 2 });
const titleAfter = await page.locator('.keyframe--selected:not(.keyframe--summary)').first().getAttribute('title');
check('Arrastrar una key la mueve con snap a frames', titleBefore !== titleAfter, `${titleBefore} -> ${titleAfter}`);
const beforeDelete = await page.locator('.keyframe:not(.keyframe--summary)').count();
await page.keyboard.press('Backspace');
const afterDelete = await page.locator('.keyframe:not(.keyframe--summary)').count();
check('Backspace borra la key seleccionada', afterDelete === beforeDelete - 1, `${beforeDelete} -> ${afterDelete}`);

// Con el foco en un checkbox del Timeline los atajos siguen funcionando
const showOnly = page.locator('.timeline label.checkbox', { hasText: 'Show Only Selected' }).locator('input');
await showOnly.click();
const frameBefore = Number(await current.inputValue());
await page.keyboard.press('Period');
// El campo se actualiza en un efecto, un render después del playhead: se espera hasta 1 s.
await page.waitForFunction((expected) => document.querySelector('.timeline__control input')?.value === String(expected), frameBefore + 1, { timeout: 1000 }).catch(() => {});
const frameAfter = Number(await current.inputValue());
check('Con el foco en Show Only Selected, "." avanza el playhead', frameAfter === frameBefore + 1, `${frameBefore} -> ${frameAfter}`);
await showOnly.click();

// Velocidad negativa: exportar avisa en la interfaz
const speed = page.locator('.timeline__control', { hasText: 'Speed' }).locator('input');
await speed.fill('-1');
await speed.press('Enter');
await page.getByRole('button', { name: 'File' }).click();
await page.locator('.menu__item', { hasText: 'Export for Runtime' }).click();
const toast = await page.locator('.toast').textContent();
check('Exportar con Playback Speed negativo avisa al usuario', toast.includes('no guarda la dirección'), toast.slice(0, 60));
await speed.fill('1');
await speed.press('Enter');

// Herramienta Artboard (A)
await page.keyboard.press('Tab');
await page.keyboard.press('KeyA');
await drag({ x: c.x - 120, y: c.y - 120 }, { x: c.x + 80, y: c.y + 80 });
const boards = await page.locator('.tree__row--artboard').count();
check('A + arrastrar crea un artboard nuevo', boards === 2, `artboards=${boards}`);
await page.screenshot({ path: path.join(OUT, '14-artboard-nuevo.png') });

// Degradado lineal en el relleno
await page.locator('.tree__row--artboard').first().click();
await page.keyboard.press('KeyR');
await drag({ x: c.x - 80, y: c.y - 40 }, { x: c.x + 80, y: c.y + 40 });
await makeLinear(page, page.locator('.inspector .paint-row[data-paint-kind="fill"]').first());
check('Fill pasa a Linear Gradient con dos stops', (await optionsPopover(page).locator('.field-row', { hasText: 'Stop 2' }).count()) === 1);
await closeOptions(page);
await page.screenshot({ path: path.join(OUT, '15-degradado.png') });

// ====================================================================
// Selector de color, candado, orden de capas, Align y tema
// ====================================================================
const fresh = async () => {
  await clearStorage();
  await page.reload();
  await page.waitForSelector('.stage canvas');
  await page.waitForTimeout(150);
};
const stageBox = async () => {
  const b = await page.locator('.stage canvas').boundingBox();
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2), box: b };
};
const slowDrag = async (from, to, steps = 30) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
};
const hierarchyRows = () => page.locator('.tree__row:not(.tree__row--artboard)');
const rowNames = async () => (await page.locator('.tree__row:not(.tree__row--artboard) .tree__name').allTextContents()).map((t) => t.trim());
const rowNamed = (name) => hierarchyRows().filter({ has: page.locator('.tree__name', { hasText: new RegExp(`^${name}$`) }) });
const renameFirstRow = async (name) => {
  await hierarchyRows().first().locator('.tree__name').dblclick();
  await page.locator('.tree__name input').fill(name);
  await page.locator('.tree__name input').press('Enter');
};
/** Documento autoguardado: la entrada más reciente del historial de IndexedDB (se espera a que el autoguardado de 800 ms la escriba). */
const savedDocument = async () => {
  await page.waitForTimeout(1100);
  const text = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('animador', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const store = open.result.transaction('autosave').objectStore('autosave');
          const metas = store.getAll(IDBKeyRange.bound('meta:', 'meta:￿'));
          metas.onsuccess = () => {
            const newest = metas.result.sort((x, y) => y.savedAt.localeCompare(x.savedAt))[0];
            const read = store.get(`text:${newest.id}`);
            read.onsuccess = () => resolve(read.result);
          };
        };
      }),
  );
  return JSON.parse(text).document;
};
const flatten = (nodes) => nodes.flatMap((n) => [n, ...(n.children ? flatten(n.children) : [])]);
const keyCount = () => page.locator('.keyframe:not(.keyframe--summary)').count();
const inspectorTitle = async () => (await page.locator('.inspector h3').first().textContent()).trim();
/** React pinta un render después del evento y los campos numéricos se sincronizan en un efecto: se espera antes de leer. */
const tick = () => page.waitForTimeout(100);
// Fill y Stroke son filas de la lista Fills and Strokes (la primera de cada tipo, la de más arriba).
const paintRowOf = (section) => page.locator(`.inspector .paint-row[data-paint-kind="${section.toLowerCase()}"]`).first();
const fillHex = async (section = 'Fill') => {
  await tick();
  return paintRowOf(section).locator('.paint-row__hex').inputValue();
};
/** Alfa en % de la muestra de la fila (lo que se ve). */
const fillAlpha = async (section = 'Fill') => {
  const color = await paintRowOf(section).locator('.swatch span').evaluate((el) => getComputedStyle(el).backgroundColor);
  const alpha = /rgba\(.*,\s*([\d.]+)\)/.exec(color);
  return Math.round((alpha ? Number(alpha[1]) : 1) * 100);
};
const swatchOf = (section = 'Fill', index = 0) => paintRowOf(section).locator('.swatch').nth(index);

// ---------------- 1. Selector de color propio ----------------
await fresh();
let s = await stageBox();
await page.keyboard.press('KeyR');
await drag({ x: s.x - 80, y: s.y - 60 }, { x: s.x + 60, y: s.y + 40 });
check('El Fill ya no usa el selector nativo del sistema', (await page.locator('.inspector input[type="color"]').count()) === 0);
const hexBefore = await fillHex();
await swatchOf('Fill').click();
check('Un clic en la muestra abre el popover del selector', await page.locator('.cp').isVisible());
check('El popover tiene cuadrado S/B, tono, alpha, HEX, modos RGB y HSL y anterior/nuevo',
  (await page.locator('.cp .cp__sv, .cp input[aria-label="Hue"], .cp input[aria-label="Alpha"], .cp .cp__hex, .cp .cp__old, .cp .cp__new').count()) === 6 &&
    (await page.locator('.cp .segmented button').allTextContents()).join() === 'RGB,HSL');
await page.screenshot({ path: path.join(OUT, '18-color-picker-oscuro.png') });

// Un arrastre en el cuadrado, con muchos movimientos, es un solo paso de deshacer.
const sv = await page.locator('.cp__sv').boundingBox();
await slowDrag({ x: sv.x + 12, y: sv.y + 12 }, { x: sv.x + sv.width - 12, y: sv.y + sv.height - 12 }, 40);
const hexAfterSv = await fillHex();
check('Arrastrar en el cuadrado de saturación y brillo cambia el relleno', hexAfterSv !== hexBefore, `${hexBefore} -> ${hexAfterSv}`);
const previousColor = await page.locator('.cp__old span').evaluate((el) => getComputedStyle(el).backgroundColor);
const newColor = await page.locator('.cp__new span').evaluate((el) => getComputedStyle(el).backgroundColor);
check('El color anterior se queda y el nuevo cambia', previousColor === 'rgb(46, 120, 250)' && newColor !== previousColor, `${previousColor} / ${newColor}`);
await page.keyboard.press('Escape');
check('Esc cierra el popover', (await page.locator('.cp').count()) === 0);
await page.keyboard.press('Control+KeyZ');
check('Un arrastre del cuadrado = un solo Ctrl+Z', (await fillHex()) === hexBefore, `tras deshacer: ${await fillHex()}`);
await page.keyboard.press('Control+Shift+KeyZ');
check('Rehacer devuelve el color del arrastre', (await fillHex()) === hexAfterSv);

// Tono y alpha (deslizadores): un arrastre cada uno.
await swatchOf('Fill').click();
const hue = await page.locator('.cp input[aria-label="Hue"]').boundingBox();
const hexBeforeHue = await fillHex();
await slowDrag({ x: hue.x + 4, y: hue.y + hue.height / 2 }, { x: hue.x + hue.width * 0.8, y: hue.y + hue.height / 2 }, 25);
const hexAfterHue = await fillHex();
check('El deslizador de tono cambia el color', hexAfterHue !== hexBeforeHue, `${hexBeforeHue} -> ${hexAfterHue}`);
const alpha = await page.locator('.cp input[aria-label="Alpha"]').boundingBox();
await slowDrag({ x: alpha.x + alpha.width - 4, y: alpha.y + alpha.height / 2 }, { x: alpha.x + alpha.width * 0.3, y: alpha.y + alpha.height / 2 }, 25);
await tick();
const alphaField = await fillAlpha();
check('El deslizador de alpha baja la opacidad del color', alphaField > 20 && alphaField < 40, `A=${alphaField}`);
await page.keyboard.press('Escape');
await page.keyboard.press('Control+KeyZ');
await tick();
check('El arrastre de alpha es un paso de deshacer', (await fillAlpha()) === 100);
await page.keyboard.press('Control+KeyZ');
check('El arrastre de tono es otro paso de deshacer', (await fillHex()) === hexBeforeHue, `${await fillHex()}`);

// HEX, RGB y HSL.
await swatchOf('Fill').click();
await page.locator('.cp__hex').fill('#ff0000');
await page.locator('.cp__hex').press('Enter');
check('El campo HEX aplica el color escrito', (await fillHex()) === '#FF0000');
await page.locator('.cp__hex').fill('#0f0');
await page.locator('.cp__hex').press('Enter');
check('El HEX acepta el formato corto de 3 dígitos', (await fillHex()) === '#00FF00');
await page.locator('.cp__hex').fill('zzz');
await page.locator('.cp__hex').press('Enter');
check('Un HEX no válido se descarta y se restaura el anterior', (await fillHex()) === '#00FF00' && (await page.locator('.cp__hex').inputValue()) === '#00FF00');
const cpField = (prefix) => page.locator('.cp__fields .number-field', { has: page.locator(`span:text-is("${prefix}")`) }).locator('input');
await cpField('B').fill('128');
await cpField('B').press('Enter');
check('El modo RGB edita un canal', (await fillHex()) === '#00FF80');
await page.locator('.cp .segmented button', { hasText: 'HSL' }).click();
await cpField('S').fill('0');
await cpField('S').press('Enter');
const gray = await fillHex();
check('El modo HSL con S=0 da un gris', /^#([0-9A-F]{2})\1\1$/.test(gray), gray);
await cpField('L').fill('100');
await cpField('L').press('Enter');
check('El modo HSL con L=100 da blanco', (await fillHex()) === '#FFFFFF');
await page.keyboard.press('Escape');

// Stroke, stops de degradado, fondo del artboard.
await addPaint(page, 'stroke');
await swatchOf('Stroke').click();
await page.locator('.cp__hex').fill('#112233');
await page.locator('.cp__hex').press('Enter');
check('El selector funciona en Stroke', (await fillHex('Stroke')) === '#112233');
await page.keyboard.press('Escape');
await makeLinear(page, paintRowOf('Fill'));
await optionsPopover(page).locator('.field-row', { hasText: 'Stop 2' }).locator('.swatch').click();
await page.locator('.cp__hex').fill('#ff00ff');
await page.locator('.cp__hex').press('Enter');
check('El selector funciona en los stops del degradado', (await optionsPopover(page).locator('.field-row', { hasText: 'Stop 2' }).locator('.color-field__hex').textContent()) === '#FF00FF');
await page.keyboard.press('Escape');
await closeOptions(page);
await page.locator('.tree__row--artboard').first().click();
await page.locator('.inspector .field-row', { hasText: 'Background' }).locator('.swatch').click();
const backgroundBefore = await page.locator('.inspector .field-row', { hasText: 'Background' }).locator('.color-field__hex').textContent();
const sv2 = await page.locator('.cp__sv').boundingBox();
await slowDrag({ x: sv2.x + 20, y: sv2.y + 20 }, { x: sv2.x + 120, y: sv2.y + 100 }, 20);
const backgroundAfter = await page.locator('.inspector .field-row', { hasText: 'Background' }).locator('.color-field__hex').textContent();
check('El selector funciona en el fondo del artboard', backgroundAfter !== backgroundBefore, `${backgroundBefore} -> ${backgroundAfter}`);
await page.keyboard.press('Escape');

// Animate: cambiar el color con el picker crea una key y el arrastre es un paso.
await hierarchyRows().first().click();
await page.keyboard.press('Tab');
const addTl = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
if (await addTl.count()) await addTl.click();
const frameInput = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
await frameInput.fill('20');
await frameInput.press('Enter');
const keysBeforePicker = await keyCount();
await page.screenshot({ path: path.join(OUT, '23-animate-oscuro.png') });
await swatchOf('Stroke').click();
const sv3 = await page.locator('.cp__sv').boundingBox();
await slowDrag({ x: sv3.x + 30, y: sv3.y + 30 }, { x: sv3.x + 150, y: sv3.y + 110 }, 30);
const keysAfterPicker = await keyCount();
check('En Animate, el picker crea una key de color en el playhead (una sola, aunque el arrastre tenga 30 movimientos)', keysAfterPicker === keysBeforePicker + 1, `keys ${keysBeforePicker}->${keysAfterPicker}`);
await page.keyboard.press('Escape');
await page.keyboard.press('Control+KeyZ');
check('Y deshacerlo de una vez quita esa key', (await keyCount()) === keysBeforePicker, `keys=${await keyCount()}`);
await page.keyboard.press('Tab');

// ---------------- 2. Bloquear capas ----------------
await fresh();
s = await stageBox();
const place = async (key, dx) => {
  await page.keyboard.press(key);
  await drag({ x: s.x + dx - 30, y: s.y - 30 }, { x: s.x + dx + 30, y: s.y + 30 });
};
await place('KeyR', -140);
await renameFirstRow('Izq');
await place('KeyO', 0);
await renameFirstRow('Medio');
await place('KeyR', 140);
await renameFirstRow('Der');
const medioRow = page.locator('.tree__row', { hasText: 'Medio' });
await medioRow.getByRole('button', { name: 'Bloquear' }).click();
check('Hay un candado en la fila de Hierarchy, junto al ojo', (await medioRow.getByRole('button', { name: 'Desbloquear' }).getAttribute('aria-pressed')) === 'true' && (await medioRow.locator('.tree__toggle').count()) === 2);
await page.mouse.click(s.x, s.y);
check('Una capa bloqueada no se selecciona desde el Stage', (await inspectorTitle()) === 'Artboard', `Inspector: ${await inspectorTitle()}`);
await medioRow.click();
check('Pero sí se selecciona desde Hierarchy', (await inspectorTitle()) === 'Shape' && (await page.locator('.inspector p').first().textContent()) === 'Medio');
const medioX = await field('Position', 'X');
await drag({ x: s.x, y: s.y }, { x: s.x + 60, y: s.y + 30 });
await medioRow.click();
check('No se puede mover arrastrándola en el Stage', (await field('Position', 'X')) === medioX, `X ${medioX} -> ${await field('Position', 'X')}`);
await page.keyboard.press('ArrowRight');
check('Las flechas tampoco la empujan', (await field('Position', 'X')) === medioX);
await setField('Position', 'X', medioX + 25);
check('Se edita en el Inspector', (await field('Position', 'X')) === medioX + 25);
await page.screenshot({ path: path.join(OUT, '19-candado-oscuro.png') });
// Grupo bloqueado: sus hijos quedan bloqueados.
await medioRow.getByRole('button', { name: 'Desbloquear' }).click();
await rowNamed('Izq').click();
await rowNamed('Der').click({ modifiers: ['Control'] });
await page.keyboard.press('Control+KeyG');
const lockedGroupRow = page.locator('.tree__row', { hasText: 'Group' });
await lockedGroupRow.getByRole('button', { name: 'Bloquear' }).click();
const inheritedLocks = await page.locator('.tree__lock--inherited').count();
check('Bloquear un grupo bloquea también a sus hijos (candados heredados en Hierarchy)', inheritedLocks === 2, `heredados=${inheritedLocks}`);
await page.mouse.click(s.x - 140, s.y);
check('Un hijo de un grupo bloqueado no se selecciona en el Stage', (await inspectorTitle()) === 'Artboard');
const doc = await savedDocument();
const flat = flatten(doc.artboards[0].children);
check('El bloqueo se guarda en el documento (.anim.json)', flat.find((n) => n.type === 'group')?.locked === true && flat.filter((n) => n.locked).length === 1, JSON.stringify(flat.map((n) => [n.name, n.locked ?? false])));
await page.reload();
await page.waitForSelector('.stage canvas');
check('Y sobrevive a recargar', (await page.locator('.tree__lock--on').count()) === 3, `candados activos=${await page.locator('.tree__lock--on').count()}`);

// ---------------- 3. Orden de capas ----------------
await fresh();
s = await stageBox();
await place('KeyR', -140);
await renameFirstRow('A');
await place('KeyO', 0);
await renameFirstRow('B');
await place('KeyR', 140);
await renameFirstRow('C');
const order = async () => (await rowNames()).join('');
check('Hierarchy muestra arriba lo que se pinta encima', (await order()) === 'CBA', await order());
await rowNamed('A').click();
const press = async (combo, expected, label) => {
  await page.keyboard.press(combo);
  check(label, (await order()) === expected, `${combo}: ${await order()} (esperado ${expected})`);
};
await press('Control+BracketRight', 'CAB', 'Ctrl+] sube un puesto');
await press('Control+BracketLeft', 'CBA', 'Ctrl+[ baja un puesto');
await press('Control+BracketLeft', 'CBA', 'Ctrl+[ en el fondo no hace nada');
await press('Control+Alt+BracketRight', 'ACB', 'Ctrl+Alt+] la lleva al tope');
await press('Control+Alt+BracketRight', 'ACB', 'Ctrl+Alt+] en el tope no hace nada');
await press('Control+Alt+BracketLeft', 'CBA', 'Ctrl+Alt+[ la lleva al fondo');
// Menú contextual.
const menuAction = async (rowName, action, expected) => {
  await rowNamed(rowName).click({ button: 'right' });
  await page.getByRole('menuitem', { name: action }).click();
  check(`Menú contextual: ${action} sobre ${rowName}`, (await order()) === expected, `${await order()} (esperado ${expected})`);
};
await rowNamed('B').click({ button: 'right' });
check('El menú contextual de Hierarchy ofrece las cuatro acciones', (await page.getByRole('menuitem').allTextContents()).map((t) => t.replace(/\s*Ctrl.*$/, '')).join() === 'Bring to Front,Bring Forward,Send Backward,Send to Back');
await page.screenshot({ path: path.join(OUT, '22-menu-contextual-orden.png') });
await page.keyboard.press('Escape');
await menuAction('B', 'Bring to Front', 'BCA');
await menuAction('B', 'Send to Back', 'CAB');
await menuAction('C', 'Send Backward', 'ACB');
await menuAction('C', 'Bring Forward', 'CAB');
// Arrastrar en Hierarchy: al fondo (zona bajo la última fila), al tope y justo debajo de la última fila.
await hierarchyRows().first().dragTo(page.locator('.tree__tail'));
check('Arrastrar una fila a la zona bajo la lista la deja en la última posición', (await order()) === 'ABC', await order());
await hierarchyRows().last().dragTo(hierarchyRows().first(), { targetPosition: { x: 40, y: 3 } });
check('Arrastrar una fila sobre la mitad superior de la primera la sube al tope', (await order()) === 'CAB', await order());
const lastBox = await hierarchyRows().last().boundingBox();
await hierarchyRows().first().dragTo(hierarchyRows().last(), { targetPosition: { x: 40, y: lastBox.height - 3 } });
check('Arrastrar una fila sobre la mitad inferior de la última la deja debajo de ella', (await order()) === 'ABC', await order());
await hierarchyRows().last().dragTo(hierarchyRows().nth(1), { targetPosition: { x: 40, y: 3 } });
check('Y arrastrar hacia arriba, entre dos filas, también funciona', (await order()) === 'ACB', await order());
await page.screenshot({ path: path.join(OUT, '21-orden-capas.png') });

// ---------------- 4. Align ----------------
await fresh();
s = await stageBox();
await page.keyboard.press('KeyR');
await drag({ x: s.x - 40, y: s.y - 30 }, { x: s.x + 40, y: s.y + 30 });
/** Los campos del Inspector se actualizan en un efecto, un render después: se espera antes de leer. */
const settled = async (row, prefix) => {
  await page.waitForTimeout(100);
  return field(row, prefix);
};
const alignButton = (name) => page.locator('.inspector').getByRole('button', { name, exact: true });
check('El Inspector tiene la sección Align con las 6 alineaciones y 2 Distribute',
  (await page.locator('.inspector .align-grid button').count()) === 8 &&
    (await alignButton('Distribute Horizontally').isDisabled()) &&
    (await alignButton('Distribute Vertically').isDisabled()), 'Distribute desactivado con 1 elemento');
const rectWidth = await settled('Size', 'W');
const rectHeight = await settled('Size', 'H');
await alignButton('Align Left').click();
check('Un solo elemento: Align Left respecto al artboard', Math.abs((await settled('Position', 'X')) - rectWidth / 2) < 0.2, `X=${await settled('Position', 'X')}, W=${rectWidth}`);
await alignButton('Align Right').click();
check('Align Right respecto al artboard', Math.abs((await settled('Position', 'X')) - (390 - rectWidth / 2)) < 0.2);
await alignButton('Align Center').click();
check('Align Center centra en horizontal', Math.abs((await settled('Position', 'X')) - 195) < 0.2);
await alignButton('Align Top').click();
check('Align Top', Math.abs((await settled('Position', 'Y')) - rectHeight / 2) < 0.2);
await alignButton('Align Bottom').click();
check('Align Bottom', Math.abs((await settled('Position', 'Y')) - (844 - rectHeight / 2)) < 0.2);
await alignButton('Align Middle').click();
check('Align Middle centra en vertical', Math.abs((await settled('Position', 'Y')) - 422) < 0.2);
// Atajos de Rive: Shift+A/D/W/S/H/V.
await page.keyboard.press('Shift+KeyA');
const xLeft = await settled('Position', 'X');
await page.keyboard.press('Shift+KeyD');
const xRight = await settled('Position', 'X');
await page.keyboard.press('Shift+KeyH');
const xCenter = await settled('Position', 'X');
await page.keyboard.press('Shift+KeyW');
const yTop = await settled('Position', 'Y');
await page.keyboard.press('Shift+KeyS');
const yBottom = await settled('Position', 'Y');
await page.keyboard.press('Shift+KeyV');
const yMiddle = await settled('Position', 'Y');
check('Shift+A/D/H = izquierda, derecha y centro', Math.abs(xLeft - rectWidth / 2) < 0.2 && Math.abs(xRight - (390 - rectWidth / 2)) < 0.2 && Math.abs(xCenter - 195) < 0.2, `${xLeft} ${xRight} ${xCenter}`);
check('Shift+W/S/V = arriba, abajo y medio', Math.abs(yTop - rectHeight / 2) < 0.2 && Math.abs(yBottom - (844 - rectHeight / 2)) < 0.2 && Math.abs(yMiddle - 422) < 0.2, `${yTop} ${yBottom} ${yMiddle}`);
// Varios elementos: caja envolvente y Distribute con tres.
await page.keyboard.press('KeyO');
await drag({ x: s.x + 60, y: s.y + 100 }, { x: s.x + 100, y: s.y + 140 });
await page.keyboard.press('KeyR');
await drag({ x: s.x - 100, y: s.y - 150 }, { x: s.x - 60, y: s.y - 110 });
await hierarchyRows().nth(0).click();
await hierarchyRows().nth(1).click({ modifiers: ['Shift'] });
check('Con 2 elementos Distribute está desactivado y el tooltip pide 3', (await alignButton('Distribute Horizontally').isDisabled()) && /3 o más/.test(await alignButton('Distribute Vertically').getAttribute('title')));
await hierarchyRows().nth(2).click({ modifiers: ['Shift'] });
check('Con 3 elementos Distribute se activa', !(await alignButton('Distribute Horizontally').isDisabled()) && !(await alignButton('Distribute Vertically').isDisabled()));
await alignButton('Align Left').click();
let boxes = (await savedDocument()).artboards[0].children.map((n) => ({ x: n.transform.x, w: n.geometry.width, y: n.transform.y, h: n.geometry.height }));
const lefts = boxes.map((b) => b.x - b.w / 2);
check('Varios elementos: Align Left alinea los bordes izquierdos entre sí (caja envolvente, no el artboard)', Math.max(...lefts) - Math.min(...lefts) < 0.2 && Math.min(...lefts) > 1, lefts.map((l) => l.toFixed(1)).join(', '));
await page.locator('.inspector').getByRole('button', { name: 'Align Top', exact: true }).click();
await page.keyboard.press('Shift+KeyV');
await page.screenshot({ path: path.join(OUT, '20-alinear-oscuro.png') });
// Animate: alinear crea keys de posición.
await page.keyboard.press('Tab');
const addTl2 = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
if (await addTl2.count()) await addTl2.click();
const frame2 = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
await frame2.fill('15');
await frame2.press('Enter');
const keysBeforeAlign = await keyCount();
await page.keyboard.press('Shift+KeyD');
const keysAfterAlign = await keyCount();
check('En Animate, alinear crea keys de posición en el playhead', keysAfterAlign > keysBeforeAlign, `keys ${keysBeforeAlign}->${keysAfterAlign}`);
await page.keyboard.press('Control+KeyZ');
check('Y alinear varios elementos es un solo paso de deshacer', (await keyCount()) === keysBeforeAlign, `keys=${await keyCount()}`);
await page.keyboard.press('Tab');

// ---------------- 4b. Cadena de proporción ----------------
await fresh();
s = await stageBox();
await page.keyboard.press('KeyR');
await drag({ x: s.x - 60, y: s.y - 30 }, { x: s.x + 60, y: s.y + 30 });
const chain = (row) => page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: new RegExp(`^${row}$`) }) }).locator('.aspect-lock');
check('Hay una cadena junto a Scale y otra junto a Size, apagadas por defecto',
  (await chain('Scale').getAttribute('aria-pressed')) === 'false' && (await chain('Size').getAttribute('aria-pressed')) === 'false');
const w0 = await settled('Size', 'W');
const h0 = await settled('Size', 'H');
await setField('Size', 'W', w0 * 2);
check('Sin cadena, cambiar W no toca H', (await settled('Size', 'H')) === h0);
await page.keyboard.press('Control+KeyZ');
await chain('Size').click();
check('La cadena de Size se activa (aria-pressed)', (await chain('Size').getAttribute('aria-pressed')) === 'true');
await setField('Size', 'W', w0 * 2);
check('Con la cadena, doblar W dobla H', Math.abs((await settled('Size', 'H')) - h0 * 2) < 0.2, `H ${h0} -> ${await settled('Size', 'H')}`);
await page.keyboard.press('Control+KeyZ');
check('Y deshacer devuelve W y H de una vez', (await settled('Size', 'W')) === w0 && (await settled('Size', 'H')) === h0, `${await settled('Size', 'W')}x${await settled('Size', 'H')}`);
await page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: /^Size$/ }) }).locator('input').first().focus();
await page.keyboard.press('ArrowUp');
await page.keyboard.press('Tab');
const hArrow = await settled('Size', 'H');
check('Las flechas también arrastran el otro valor', Math.abs(hArrow - h0 * (w0 + 1) / w0) < 0.2, `H=${hArrow}`);
await page.keyboard.press('Control+KeyZ');
await chain('Scale').click();
await setField('Scale', 'X', 200);
check('Con la cadena de Scale, X=200 % deja Y=200 %', (await settled('Scale', 'Y')) === 200, `Y=${await settled('Scale', 'Y')}`);
await setField('Scale', 'Y', 0);
await setField('Scale', 'X', 300);
check('Si el otro vale 0 no se toca', (await settled('Scale', 'Y')) === 0 && (await settled('Scale', 'X')) === 300);
await page.keyboard.press('Control+KeyZ');
await page.keyboard.press('Control+KeyZ');
await setField('Scale', 'X', 100);
const savedRect = flatten((await savedDocument()).artboards[0].children)[0];
check('La cadena se guarda en el documento', savedRect.lockAspect === true, JSON.stringify(savedRect.lockAspect));
await page.screenshot({ path: path.join(OUT, '25-cadena-proporcion-oscuro.png') });
// Animate: una sola key doble
await page.keyboard.press('Tab');
const addTlChain = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
if (await addTlChain.count()) await addTlChain.click();
const keysB = await keyCount();
await setField('Scale', 'X', 200);
check('En Animate, con la cadena, un valor crea las keys de X e Y a la vez', (await keyCount()) >= keysB + 2 && (await settled('Scale', 'Y')) === 200, `keys ${keysB}->${await keyCount()}`);
await page.keyboard.press('Tab');
// Artboard
await page.keyboard.press('Escape');
await page.waitForTimeout(100);
const aw = await settled('Size', 'W');
const ah = await settled('Size', 'H');
await chain('Size').click();
await setField('Size', 'W', aw * 2);
check('Artboard: la cadena mantiene la proporción', (await settled('Size', 'H')) === ah * 2, `${aw}x${ah} -> ${await settled('Size', 'W')}x${await settled('Size', 'H')}`);
await page.keyboard.press('Control+KeyZ');

// ---------------- 4c. Stage con la cadena, campos, atajos de orden, candado heredado, Esc y capa oculta ----------------
await fresh();
s = await stageBox();
await page.keyboard.press('KeyR');
await drag({ x: s.x - 60, y: s.y - 30 }, { x: s.x + 60, y: s.y + 30 });
await page.waitForTimeout(150);
// Manejador de un solo eje (el del borde derecho) con ratón real.
await drag({ x: s.x + 60, y: s.y }, { x: s.x + 120, y: s.y });
const freeScale = [await settled('Scale', 'X'), await settled('Scale', 'Y')];
check('Manejador lateral sin cadena: solo cambia X', Math.abs(freeScale[0] - 200) < 5 && freeScale[1] === 100, `scale=${freeScale}`);
await page.keyboard.press('Control+KeyZ');
await chain('Scale').click();
await drag({ x: s.x + 60, y: s.y }, { x: s.x + 120, y: s.y });
const lockedScale = [await settled('Scale', 'X'), await settled('Scale', 'Y')];
check('Manejador lateral con la cadena de Scale: Y sigue a X', Math.abs(lockedScale[0] - 200) < 5 && Math.abs(lockedScale[1] - 200) < 5, `scale=${lockedScale}`);
await page.keyboard.press('Control+KeyZ');
check('Y el arrastre del Stage con la cadena es un solo paso de deshacer', (await settled('Scale', 'X')) === 100 && (await settled('Scale', 'Y')) === 100);
// Un valor de 4 cifras con decimal se lee entero con la cadena puesta.
await chain('Size').click();
await setField('Size', 'W', 1024.5);
const clipped = await page.evaluate(() => [...document.querySelectorAll('.inspector .field-pair--lock .number-field input')].filter((i) => i.scrollWidth > i.clientWidth).map((i) => i.value));
check('Size con la cadena muestra 1024.5 sin recortar', (await field('Size', 'W')) === 1024.5 && clipped.length === 0, `recortados=${clipped}`);
// Atajos de orden con Ctrl+flechas (teclado español).
await fresh();
s = await stageBox();
await place('KeyR', -140);
await renameFirstRow('A');
await place('KeyO', 0);
await renameFirstRow('B');
await place('KeyR', 140);
await renameFirstRow('C');
await rowNamed('A').click();
await press('Control+ArrowUp', 'CAB', 'Ctrl+↑ sube un puesto');
await press('Control+ArrowDown', 'CBA', 'Ctrl+↓ baja un puesto');
await press('Control+Shift+ArrowUp', 'ACB', 'Ctrl+Shift+↑ la lleva al tope');
await press('Control+Shift+ArrowDown', 'CBA', 'Ctrl+Shift+↓ la lleva al fondo');
const xBeforeNudge = await settled('Position', 'X');
await page.keyboard.press('Control+ArrowRight');
check('Ctrl+→ no empuja la capa (el nudge sigue siendo flecha sola)', (await settled('Position', 'X')) === xBeforeNudge);
await page.keyboard.press('ArrowRight');
check('La flecha sola sí la empuja', (await settled('Position', 'X')) === xBeforeNudge + 1);
await page.keyboard.press('Control+KeyZ');
// AltGr (Ctrl+Alt + AltGraph) no es Ctrl+Alt+[.
await page.evaluate(() => {
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'BracketRight', ctrlKey: true, altKey: true, modifierAltGraph: true, bubbles: true, cancelable: true }));
});
check('AltGr+] no manda la capa al tope', (await order()) === 'CBA', await order());
// Esc cierra el menú contextual sin seleccionar el padre.
await rowNamed('A').click();
await rowNamed('B').click({ modifiers: ['Shift'] });
await page.keyboard.press('Control+KeyG');
await rowNamed('A').click();
check('Un hijo del grupo está seleccionado', (await inspectorTitle()) === 'Shape', await inspectorTitle());
await rowNamed('A').click({ button: 'right' });
await page.keyboard.press('Escape');
check('Esc cierra el menú contextual', (await page.getByRole('menu').count()) === 0);
check('Y no ejecuta "seleccionar padre"', (await inspectorTitle()) === 'Shape', await inspectorTitle());
// Candado heredado desactivado con su explicación.
await rowNamed('Group').getByRole('button', { name: 'Bloquear' }).click();
const inheritedBtn = page.locator('.tree__lock--inherited').first();
check('El candado de un hijo bloqueado por su grupo está desactivado y lo explica', (await inheritedBtn.isDisabled()) && /grupo/.test(await inheritedBtn.getAttribute('title')), await inheritedBtn.getAttribute('title'));
await inheritedBtn.click({ force: true });
const lockedFlat = flatten((await savedDocument()).artboards[0].children);
check('Pulsarlo no crea un locked propio en el hijo', lockedFlat.filter((n) => n.locked).length === 1 && lockedFlat.find((n) => n.type === 'group').locked === true);
await rowNamed('Group').getByRole('button', { name: 'Desbloquear' }).click();
// Nombre de una capa oculta: 4.5:1 en los dos temas.
await rowNamed('C').getByRole('button', { name: 'Ocultar' }).click();
await page.locator('.tree__row--artboard').click();
const hiddenContrast = (theme) =>
  page.evaluate((t) => {
    document.documentElement.dataset.theme = t;
    const el = document.querySelector('.tree__hidden .tree__name');
    const parse = (v) => v.match(/[\d.]+/g).map(Number);
    const lum = ([r, g, b]) => {
      const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    let bg = [255, 255, 255];
    for (let n = el; n; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if ((c[3] ?? 1) === 1) {
        bg = c;
        break;
      }
    }
    const cs = getComputedStyle(el);
    const [hi, lo] = [lum(parse(cs.color)), lum(bg)].sort((a, b) => b - a);
    return { ratio: (hi + 0.05) / (lo + 0.05), opacity: cs.opacity };
  }, theme);
for (const theme of ['dark', 'light']) {
  const { ratio, opacity } = await hiddenContrast(theme);
  check(`Nombre de capa oculta en tema ${theme}: contraste >= 4.5:1 sin opacity`, ratio >= 4.5 && opacity === '1', `${ratio.toFixed(2)}:1, opacity=${opacity}`);
}
await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));

// ---------------- 4d. Selección por rango en Hierarchy ----------------
await fresh();
s = await stageBox();
for (const [i, name] of ['A', 'B', 'C', 'D'].entries()) {
  await place(i % 2 ? 'KeyO' : 'KeyR', -150 + i * 100);
  await renameFirstRow(name);
}
const selectedRows = async () => (await page.locator('.tree__row--selected:not(.tree__row--artboard) .tree__name').allTextContents()).map((t) => t.trim()).sort().join('');
await rowNamed('D').click();
await rowNamed('B').click({ modifiers: ['Shift'] });
check('Shift+clic selecciona el rango visible hacia abajo (D..B)', (await selectedRows()) === 'BCD', await selectedRows());
await rowNamed('A').click({ modifiers: ['Control'] });
check('Ctrl+clic añade una fila a la selección', (await selectedRows()) === 'ABCD', await selectedRows());
await rowNamed('B').click({ modifiers: ['Control'] });
check('Ctrl+clic sobre una seleccionada la quita', (await selectedRows()) === 'ACD', await selectedRows());
await rowNamed('A').click();
await rowNamed('C').click({ modifiers: ['Shift'] });
check('Shift+clic hacia arriba (A..C) y el clic simple fijó el ancla', (await selectedRows()) === 'ABC', await selectedRows());
await rowNamed('D').click({ modifiers: ['Shift'] });
check('Un segundo Shift+clic parte del mismo ancla (A..D)', (await selectedRows()) === 'ABCD', await selectedRows());
// Con un grupo plegado, el rango salta sus hijos.
await rowNamed('B').click();
await rowNamed('C').click({ modifiers: ['Shift'] });
await page.keyboard.press('Control+KeyG');
await rowNamed('A').click();
const rangeGroupRow = page.locator('.tree__row', { hasText: 'Group' });
await rangeGroupRow.getByRole('button', { name: 'Contraer' }).click();
await rowNamed('D').click();
await rowNamed('A').click({ modifiers: ['Shift'] });
check('Con el grupo plegado el rango no incluye a sus hijos (D, Group, A)', (await selectedRows()) === 'ADGroup', await selectedRows());
await rangeGroupRow.getByRole('button', { name: 'Expandir' }).click();

// ---------------- 5. Tema ----------------
await fresh();
const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
check('El tema oscuro es el predeterminado', (await theme()) === 'dark');
s = await stageBox();
await page.keyboard.press('KeyR');
await drag({ x: s.x - 80, y: s.y - 60 }, { x: s.x + 60, y: s.y + 40 });
await page.keyboard.press('Tab');
const addTl3 = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
if (await addTl3.count()) await addTl3.click();
await page.locator('.inspector .key-btn[aria-label="Key rotation"]').click();
await page.waitForTimeout(150);

const contrast = () =>
  page.evaluate(() => {
    const parse = (value) => {
      const m = value.match(/[\d.]+/g).map(Number);
      return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 };
    };
    const over = (top, bottom) => ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
    const backgroundOf = (el) => {
      const layers = [];
      for (let node = el; node; node = node.parentElement) {
        const color = parse(getComputedStyle(node).backgroundColor);
        if (color.a > 0) layers.push(color);
        if (color.a === 1) break;
      }
      return layers.reduceRight((acc, layer) => over(layer, acc), { r: 255, g: 255, b: 255, a: 1 });
    };
    const lum = ({ r, g, b }) => {
      const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a, b) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const targets = {
      'Timeline: etiqueta de fila': '.timeline__row-label--node',
      'Timeline: controles': '.timeline__control',
      'Timeline: regla': '.timeline__ruler-label',
      'Inspector: etiqueta': '.inspector .field-row__label',
      'Inspector: título de sección': '.inspector .section-title',
      'Inspector: valor numérico': '.inspector .number-field input',
      'Hierarchy: nombre': '.tree__name',
      'Hierarchy: pestaña activa': '.tabs [aria-selected="true"]',
      'Hierarchy: pestaña inactiva': '.tabs [aria-selected="false"]',
      'Toolbar: botón': '.toolbar .btn',
      'Toolbar: modo activo': '.mode-toggle [aria-pressed="true"]',
      'Stage: pista': '.stage__hint',
      'Stage: zoom': '.stage__zoom',
    };
    const rows = [];
    for (const [name, selector] of Object.entries(targets)) {
      const el = document.querySelector(selector);
      if (!el) {
        rows.push({ name, missing: true });
        continue;
      }
      const fg = parse(getComputedStyle(el).color);
      const bg = backgroundOf(el);
      rows.push({ name, ratio: ratio(over(fg, bg), bg) });
    }
    // Colores que el Stage pinta en canvas: etiqueta del artboard y selección, sobre el fondo del Stage.
    const root = getComputedStyle(document.documentElement);
    const stageBg = parse(getComputedStyle(document.querySelector('.stage')).backgroundColor);
    const css = (name) => {
      const probe = document.createElement('i');
      probe.style.color = root.getPropertyValue(name);
      document.body.appendChild(probe);
      const color = parse(getComputedStyle(probe).color);
      probe.remove();
      return color;
    };
    rows.push({ name: 'Stage (canvas): nombre del artboard (--ink-soft)', ratio: ratio(css('--ink-soft'), stageBg) });
    rows.push({ name: 'Stage (canvas): selección y manejadores (--accent), no texto', ratio: ratio(css('--accent'), stageBg), min: 3 });
    rows.push({ name: 'Stage (canvas): selección en Animate (--animate), no texto', ratio: ratio(css('--animate'), stageBg), min: 3 });
    return rows;
  });

const checkContrast = async (label) => {
  const rows = await contrast();
  for (const row of rows) {
    if (row.missing) {
      check(`Contraste ${label}: ${row.name}`, false, 'el elemento no existe');
      continue;
    }
    const min = row.min ?? 4.5;
    check(`Contraste ${label}: ${row.name}`, row.ratio >= min, `${row.ratio.toFixed(2)}:1 (mínimo ${min})`);
  }
};

// Contraste con el Timeline abierto (Animate), el Inspector, la Hierarchy, el Stage y el picker.
await page.screenshot({ path: path.join(OUT, '16-tema-oscuro-animate.png') });
await checkContrast('oscuro');
await page.keyboard.press('Tab');
await hierarchyRows().first().click();
await swatchOf('Fill').click();
const pickerRows = await page.evaluate(() => {
  const parse = (value) => value.match(/[\d.]+/g).map(Number);
  const lum = ([r, g, b]) => {
    const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const popover = document.querySelector('.cp');
  const bg = parse(getComputedStyle(popover).backgroundColor);
  return ['.cp__hex', '.cp__fields .number-field input', '.cp__fields .number-field span', '.cp .segmented button[aria-pressed="false"]'].map((selector) => {
    const el = popover.querySelector(selector);
    const elBg = getComputedStyle(el).backgroundColor;
    const base = /rgba\(.*, 0\)$/.test(elBg) || elBg === 'transparent' ? bg : parse(elBg);
    return { selector, ratio: ratio(parse(getComputedStyle(el).color), base) };
  });
});
for (const row of pickerRows) check(`Contraste oscuro: picker ${row.selector}`, row.ratio >= 4.5, `${row.ratio.toFixed(2)}:1`);
await page.screenshot({ path: path.join(OUT, '18-color-picker-oscuro.png') });
await page.keyboard.press('Escape');

// Cambiar a Claro con el selector de la barra.
await page.getByRole('button', { name: 'Theme' }).click();
await page.getByRole('menuitemradio', { name: 'Light' }).click();
check('El selector de la barra cambia a Claro', (await theme()) === 'light');
check('La preferencia queda en localStorage', (await page.evaluate(() => localStorage.getItem('animador:theme'))) === 'light');
await page.keyboard.press('Tab');
await page.waitForTimeout(150);
await page.screenshot({ path: path.join(OUT, '17-tema-claro-animate.png') });
await checkContrast('claro');
await hierarchyRows().first().click();
await swatchOf('Fill').click();
await page.screenshot({ path: path.join(OUT, '18-color-picker-claro.png') });
const lightPicker = await page.evaluate(() => {
  const popover = document.querySelector('.cp');
  return { bg: getComputedStyle(popover).backgroundColor, hex: getComputedStyle(popover.querySelector('.cp__hex')).color };
});
check('Claro: el picker usa el fondo claro y texto oscuro', lightPicker.bg === 'rgb(255, 255, 255)' && lightPicker.hex !== lightPicker.bg, JSON.stringify(lightPicker));
await page.keyboard.press('Escape');
await page.reload();
await page.waitForSelector('.stage canvas');
check('Claro persiste al recargar (sin destello: data-theme ya está puesto)', (await theme()) === 'light');
// El canvas del Stage también cambia: el color de fondo del Stage se refleja en el DOM.
const stageLight = await page.locator('.stage').evaluate((el) => getComputedStyle(el).backgroundColor);
await page.getByRole('button', { name: 'Theme' }).click();
await page.getByRole('menuitemradio', { name: 'Dark' }).click();
const stageDark = await page.locator('.stage').evaluate((el) => getComputedStyle(el).backgroundColor);
check('El Stage cambia de color con el tema', stageLight !== stageDark && (await theme()) === 'dark', `${stageLight} -> ${stageDark}`);
await page.screenshot({ path: path.join(OUT, '16-tema-oscuro.png') });
// System sigue al sistema operativo.
await page.emulateMedia({ colorScheme: 'light' });
await page.getByRole('button', { name: 'Theme' }).click();
await page.getByRole('menuitemradio', { name: 'System' }).click();
check('System con el sistema en claro usa Claro', (await theme()) === 'light');
await page.emulateMedia({ colorScheme: 'dark' });
await page.waitForTimeout(100);
check('System reacciona al cambio del sistema sin recargar', (await theme()) === 'dark');
check('La preferencia System se guarda como tal', (await page.evaluate(() => localStorage.getItem('animador:theme'))) === 'system');
await page.reload();
await page.waitForSelector('.stage canvas');
check('System persiste al recargar', (await theme()) === 'dark' && (await page.evaluate(() => localStorage.getItem('animador:theme'))) === 'system');
await page.emulateMedia({ colorScheme: null });

// localStorage que falla: el tema se aplica igualmente, avisa y no revienta.
const hostile = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await hostile.addInitScript(() => {
  const originalSet = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    if (key === 'animador:theme') throw new DOMException('cuota', 'QuotaExceededError');
    return originalSet.call(this, key, value);
  };
  const originalGet = Storage.prototype.getItem;
  Storage.prototype.getItem = function (key) {
    if (key === 'animador:theme') throw new DOMException('bloqueado', 'SecurityError');
    return originalGet.call(this, key);
  };
});
const hostilePage = await hostile.newPage();
const hostileErrors = [];
hostilePage.on('pageerror', (e) => hostileErrors.push(e.message));
await hostilePage.goto(URL);
await hostilePage.waitForSelector('.stage canvas');
const hostileTheme = () => hostilePage.evaluate(() => document.documentElement.dataset.theme);
check('Con localStorage bloqueado arranca en oscuro', (await hostileTheme()) === 'dark');
await hostilePage.getByRole('button', { name: 'Theme' }).click();
await hostilePage.getByRole('menuitemradio', { name: 'Light' }).click();
check('Con localStorage que falla al escribir, el tema cambia igualmente y se avisa', (await hostileTheme()) === 'light' && (await hostilePage.locator('.toast').textContent()).includes('solo para esta sesión'));
check('Sin excepciones con localStorage bloqueado', hostileErrors.length === 0, hostileErrors.join(' | '));
await hostile.close();

// ---------- Text (F34-F36): T, edición en el lienzo, fuente, peso, deshacer y fuente local ----------
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('.stage canvas');
const setThemeFromMenu = async (name) => {
  await page.getByRole('button', { name: 'Theme' }).click();
  await page.getByRole('menuitemradio', { name }).click();
  await page.waitForTimeout(150);
};
const textInput = page.locator('.stage__text-input');
const textRows = () => page.locator('.tree__row:not(.tree__row--artboard)', { has: page.locator('.tree__name', { hasText: /^Text$/ }) });
const fontButton = () => page.locator('.inspector button[aria-label="Font"]');
const selectValue = (label) => (label === 'Font' ? fontButton().innerText().then((t) => t.trim()) : page.locator('.inspector').getByLabel(label, { exact: true }).inputValue());
const pressedIn = async (row) =>
  (await page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: new RegExp(`^${row}$`) }) }).locator('.segmented [aria-pressed="true"]').textContent()).trim();
const stageCenter = await page.locator('.stage canvas').boundingBox().then((b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 }));
const textZoom = Number((await page.locator('.stage__zoom').textContent()).replace(/[^\d]/g, '')) / 100;
const firstAt = { x: stageCenter.x - 140, y: stageCenter.y - 160 };

await page.keyboard.press('KeyT');
check('T elige la herramienta Text (botón activo en la barra)', (await page.getByRole('button', { name: 'Text', exact: true }).getAttribute('aria-pressed')) === 'true');
await page.mouse.click(firstAt.x, firstAt.y);
await page.waitForTimeout(100);
check('Clic con T crea un texto en edición, con foco en el lienzo', (await textInput.count()) === 1 && (await page.evaluate(() => document.activeElement?.classList.contains('stage__text-input'))));
check('Hierarchy enseña el texto con su propio icono', (await textRows().locator('.tree__icon path').getAttribute('d')) === 'M5 7V5h14v2M12 5v14M9 19h6');
check('El texto nuevo trae "Text" seleccionado (escribir lo sustituye)', (await textInput.evaluate((el) => [el.value, el.selectionStart, el.selectionEnd].join(','))) === 'Text,0,4');
await page.keyboard.type('Hola');
await page.keyboard.press('Enter');
await page.keyboard.type('animador');
check('Escribir y Enter van al texto en el lienzo', (await textInput.inputValue()) === 'Hola\nanimador');
await page.screenshot({ path: path.join(OUT, '34-texto-edicion-caret-oscuro.png') });
await page.keyboard.press('Escape');
await page.waitForTimeout(100);
check('Esc termina la edición', (await textInput.count()) === 0);
check('Clic con T da ancho Auto', (await pressedIn('Width')) === 'Auto');
const textX = await field('Position', 'X');
const textY = await field('Position', 'Y');
check('El texto queda donde se hizo clic', Math.abs(textX - (firstAt.x - stageCenter.x) / textZoom - 195) < 2, `x=${textX}`);

await page.keyboard.press('Control+KeyZ');
await page.waitForTimeout(100);
check('Ctrl+Z deshace crear y escribir de una vez', (await textRows().count()) === 0);
await page.keyboard.press('Control+KeyY');
await page.waitForTimeout(100);
check('Ctrl+Y lo rehace', (await textRows().count()) === 1);

// Doble clic: edición en el lienzo sin tocar el transform; Shift+flechas seleccionan.
await page.mouse.dblclick(firstAt.x + 12, firstAt.y + 14);
await page.waitForTimeout(100);
check('Doble clic sobre el texto lo edita con todo seleccionado', (await textInput.count()) === 1 && (await textInput.evaluate((el) => el.selectionEnd - el.selectionStart)) === 'Hola\nanimador'.length);
await page.keyboard.press('Control+End');
for (let i = 0; i < 8; i++) await page.keyboard.press('Shift+ArrowLeft');
check('Shift+flechas seleccionan dentro del texto', (await textInput.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd))) === 'animador');
await page.screenshot({ path: path.join(OUT, '34-texto-edicion-oscuro.png') });
await page.keyboard.type('mundo');
await page.mouse.click(stageCenter.x + 150, stageCenter.y + 250);
await page.waitForTimeout(100);
check('Clic fuera termina la edición', (await textInput.count()) === 0);
await textRows().first().click();
check('Editar no mueve el texto', (await field('Position', 'X')) === textX && (await field('Position', 'Y')) === textY, `${await field('Position', 'X')}, ${await field('Position', 'Y')}`);
await page.keyboard.press('Control+KeyZ');
await page.keyboard.press('Control+KeyY');

// Arrastrar con T: ancho fijo con ajuste de línea.
await page.keyboard.press('KeyT');
await drag({ x: stageCenter.x - 150, y: stageCenter.y + 20 }, { x: stageCenter.x + 30, y: stageCenter.y + 20 });
await page.keyboard.type('Un texto de ancho fijo que se ajusta solo');
await page.keyboard.press('Escape');
const fixedWidth = await field('Width', 'W');
check('Arrastrar con T crea un texto de ancho fijo (el arrastrado)', (await pressedIn('Width')) === 'Fixed' && Math.abs(fixedWidth - 180 / textZoom) < 2, `W=${fixedWidth}`);

// Fuente y peso, con deshacer, en el primer texto (Hierarchy enseña arriba el último creado).
await textRows().nth(1).click();
await fontButton().click();
await page.locator('[role="option"]', { hasText: /^Space Grotesk$/ }).click();
await page.waitForFunction(() => document.querySelector('.inspector button[aria-label="Font"]')?.textContent === 'Space Grotesk');
await page.locator('.inspector').getByLabel('Weight', { exact: true }).selectOption('700');
const weights = await page.locator('.inspector').getByLabel('Weight', { exact: true }).locator('option').allTextContents();
check('Font cambia a Space Grotesk y Weight ofrece sus pesos', (await selectValue('Font')) === 'Space Grotesk' && (await selectValue('Weight')) === '700' && weights.join(',') === '400 Regular,500 Medium,700 Bold', weights.join(','));
await page.keyboard.press('Control+KeyZ');
check('Ctrl+Z devuelve el peso', (await selectValue('Weight')) === '400');
await page.keyboard.press('Control+KeyZ');
check('Ctrl+Z otra vez devuelve la fuente', (await selectValue('Font')) === 'Inter');
await page.keyboard.press('Control+KeyY');
await page.keyboard.press('Control+KeyY');
check('Ctrl+Y rehace fuente y peso', (await selectValue('Font')) === 'Space Grotesk' && (await selectValue('Weight')) === '700');
await setField('Size', 'px', 44);
await page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: /^Align$/ }) }).getByRole('button', { name: 'Center' }).click();
await swatchOf('Fill').click();
await page.locator('.cp__hex').fill('#2563EB');
await page.locator('.cp__hex').press('Enter');
await page.keyboard.press('Escape');

// Capturas: el texto en el lienzo, la edición y el Inspector, en los dos temas.
for (const [themeName, suffix] of [
  ['Dark', 'oscuro'],
  ['Light', 'claro'],
]) {
  await setThemeFromMenu(themeName);
  await page.mouse.click(stageCenter.x + 150, stageCenter.y + 250);
  await page.screenshot({ path: path.join(OUT, `34-texto-lienzo-${suffix}.png`) });
  await textRows().nth(1).click();
  // La sección Text arriba del Inspector, con Fill y Stroke debajo.
  await page.locator('.inspector section', { has: page.locator('h3', { hasText: /^Text$/ }) }).last().evaluate((section) => (section.closest('.inspector').scrollTop = section.offsetTop - 8));
  await page.screenshot({ path: path.join(OUT, `34-texto-inspector-${suffix}.png`) });
  await page.locator('.inspector').evaluate((inspector) => (inspector.scrollTop = 0));
  await page.mouse.dblclick(firstAt.x + 12, firstAt.y + 14);
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowLeft');
  if (suffix === 'claro') await page.screenshot({ path: path.join(OUT, '34-texto-edicion-claro.png') });
  await page.keyboard.press('Escape');
}
await setThemeFromMenu('Dark');

// Fuente local: un .otf generado aquí con opentype.js ("Prueba Local", 600).
const localFont = path.join(await mkdtemp(path.join(os.tmpdir(), 'animador-font-')), 'PruebaLocal-SemiBold.otf');
const square = (size) => {
  const p = new Path();
  p.moveTo(50, 0);
  p.lineTo(50 + size, 0);
  p.lineTo(50 + size, 700);
  p.lineTo(50, 700);
  p.close();
  return p;
};
const glyphs = [new Glyph({ name: '.notdef', unicode: 0, advanceWidth: 650, path: square(500) }), new Glyph({ name: 'space', unicode: 32, advanceWidth: 300, path: new Path() })];
for (const char of 'Holamundo') glyphs.push(new Glyph({ name: char, unicode: char.charCodeAt(0), advanceWidth: 600, path: square(420) }));
const generated = new Font({ familyName: 'Prueba Local', styleName: 'SemiBold', unitsPerEm: 1000, ascender: 800, descender: -200, weightClass: 600, glyphs });
await writeFile(localFont, Buffer.from(generated.toArrayBuffer()));
await textRows().nth(1).click();
const chooser = page.waitForEvent('filechooser');
await page.locator('.inspector').getByRole('button', { name: 'Load font…' }).click();
await (await chooser).setFiles(localFont);
await page.waitForFunction(() => document.querySelector('.inspector button[aria-label="Font"]')?.textContent === 'Prueba Local', null, { timeout: 3000 }).catch(() => {});
const fontToast = (await page.locator('.toast').textContent()) ?? '';
check('Load font… embebe la fuente local, la aplica al texto y avisa del tamaño', (await selectValue('Font')) === 'Prueba Local' && (await selectValue('Weight')) === '600' && /Prueba Local 600 .*KB/.test(fontToast), fontToast);
await page.keyboard.press('Control+Digit3');
check('Assets lista la fuente embebida con su tamaño', /Prueba Local 600\s*\d+ KB/.test(await page.locator('.panel .list-row').last().textContent()));
await page.keyboard.press('Control+KeyZ');
check('Ctrl+Z quita la fuente embebida', (await page.locator('.panel .list-row').count()) === 0);
await page.keyboard.press('Control+KeyY');
await page.keyboard.press('Control+Digit1');
await textRows().first().click();
await page.keyboard.press('Escape');

// Lo que se guarda.
await page.getByRole('button', { name: 'File' }).click();
const textDownload = page.waitForEvent('download');
await page.getByRole('button', { name: /^Save(?! As)/ }).click();
const textSaved = JSON.parse(await readFile(await (await textDownload).path(), 'utf8')).document;
const savedTexts = textSaved.artboards[0].children.filter((n) => n.geometry?.kind === 'text').map((n) => n.geometry);
check(
  'File > Save guarda los dos textos (contenido, fuente, peso, ancho) y la fuente embebida',
  savedTexts.length === 2 &&
    savedTexts[0].text === 'Hola\nmundo' &&
    savedTexts[0].width === null &&
    savedTexts[0].fontFamily === 'Prueba Local' &&
    savedTexts[0].fontWeight === 600 &&
    savedTexts[0].fontSize === 44 &&
    savedTexts[0].align === 'center' &&
    savedTexts[1].fontFamily === 'Inter' &&
    savedTexts[1].width > 0 &&
    textSaved.fonts?.length === 1 &&
    textSaved.fonts[0].format === 'otf',
  JSON.stringify(savedTexts.map((t) => [t.text, t.fontFamily, t.fontWeight, t.width])),
);

// Una línea muy ancha: el campo de edición no desplaza el Stage y el lienzo se sigue pintando.
const nextFrame = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
await page.keyboard.press('KeyT');
await page.mouse.click(stageCenter.x + 100, stageCenter.y + 300);
await page.keyboard.insertText('Una línea muy ancha que sale del artboard y sigue, '.repeat(12));
await page.keyboard.type(' fin');
await nextFrame();
const wide = await page.evaluate(() => {
  const stage = document.querySelector('.stage');
  const canvas = stage.querySelector('canvas');
  const scale = canvas.width / canvas.getBoundingClientRect().width;
  // Un píxel del artboard (blanco) a la izquierda del texto.
  const pixel = canvas.getContext('2d').getImageData(Math.round(canvas.width / 2 - 100 * scale), Math.round(canvas.height / 2), 1, 1).data;
  // Que se vea: el lienzo sigue encajado en el Stage (con el Stage desplazado se queda fuera y se ve negro).
  const shift = Math.abs(canvas.getBoundingClientRect().left - stage.getBoundingClientRect().left) + Math.abs(canvas.getBoundingClientRect().top - stage.getBoundingClientRect().top);
  return { scrollLeft: stage.scrollLeft, scrollTop: stage.scrollTop, pixel: [...pixel], shift };
});
check(
  'Escribir una línea muy ancha no desplaza el Stage y el lienzo se sigue pintando',
  wide.scrollLeft === 0 && wide.scrollTop === 0 && wide.shift === 0 && wide.pixel[0] > 200 && wide.pixel[3] === 255,
  `scroll ${wide.scrollLeft},${wide.scrollTop}; lienzo desplazado ${wide.shift} px; píxel del artboard rgba(${wide.pixel.join(',')})`,
);
await page.keyboard.press('Escape');

// Rendimiento: repintar un texto de 1600 caracteres recién editado (layout y glifos incluidos) y pegar 3300 en el lienzo.
const repaint = await page.evaluate(async () => {
  const { editorStore } = await import('/src/store/useEditor.ts');
  const { drawArtboard } = await import('/src/render/canvasRenderer.ts');
  const id = editorStore.addText([10, 10], 360, 'x');
  editorStore.endTextEdit();
  const base = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(29).slice(0, 1600);
  const ctx = Object.assign(document.createElement('canvas'), { width: 800, height: 1600 }).getContext('2d');
  const times = [];
  for (let i = 0; i < 9; i++) {
    editorStore.updateNode(id, (node) => (node.geometry.text = base + 'abcdefghi'.slice(0, i)));
    const start = performance.now();
    drawArtboard(ctx, editorStore.artboard, [1, 0, 0, 1, 0, 0]);
    ctx.getImageData(0, 0, 1, 1);
    times.push(performance.now() - start);
  }
  editorStore.undo();
  return times.sort((a, b) => a - b)[4];
});
check('Repintar un texto de 1600 caracteres recién editado cuesta menos de 16 ms', repaint < 16, `${repaint.toFixed(1)} ms (mediana de 9)`);
await page.keyboard.press('KeyT');
await page.mouse.click(stageCenter.x - 150, stageCenter.y + 330);
const pasteStart = Date.now();
await page.keyboard.insertText('Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(58).slice(0, 3300));
await nextFrame();
const pasteMs = Date.now() - pasteStart;
const keyStart = Date.now();
await page.keyboard.type('x');
await nextFrame();
const keyMs = Date.now() - keyStart;
check('Pegar 3300 caracteres en el lienzo es fluido (y teclear después también)', pasteMs < 300 && keyMs < 100, `pegar ${pasteMs} ms, una tecla ${keyMs} ms`);
await page.keyboard.press('Escape');

check('Sin errores de página', errors.length === 0, errors.join(' | '));
await writeFile(path.join(OUT, 'interacciones.log'), [...results, failed ? `FALLOS: ${failed}` : 'TODO OK'].join('\n'));
await browser.close();
if (failed) {
  console.error(`${failed} comprobaciones fallidas`);
  process.exit(1);
}
