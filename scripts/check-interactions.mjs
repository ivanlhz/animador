// Comprobaciones de interacción en Chrome real: manejadores del Stage, Hierarchy,
// keys desde el Inspector, Interpolation panel y herramienta Artboard.
// Uso: pnpm dev (en otra terminal) y después node scripts/check-interactions.mjs
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.resolve('evidence');
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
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

await page.goto(URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('.stage canvas');
const tabs = await page.getByRole('tab').allTextContents();
check('Pestañas de la Sidebar en el orden de Rive', tabs.join(',') === 'Hierarchy,Assets,Animations', tabs.join(','));
const box = await page.locator('.stage canvas').boundingBox();
const c = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };

// Elipse con O
await page.keyboard.press('KeyO');
await drag({ x: c.x - 50, y: c.y - 50 }, { x: c.x + 50, y: c.y + 50 });
const zoom = Number((await page.locator('.stage__zoom').textContent()).replace(/[^\d]/g, '')) / 100;
const width = await field('Size', 'W');
check('O + arrastrar crea una elipse del tamaño arrastrado', Math.abs(width - 100 / zoom) < 1.5, `W=${width}, zoom=${zoom}`);

// Rotar con el manejador superior
await drag({ x: c.x, y: c.y - 50 - 28 }, { x: c.x + 78, y: c.y });
const rotation = await field('Rotation');
check('El manejador de rotación gira la forma', Math.abs(rotation - 90) < 3, `rotation=${rotation}`);
await setField('Rotation', null, 0);

// Escalar desde la esquina inferior derecha (escala desde el origen, en el centro)
await drag({ x: c.x + 50, y: c.y + 50 }, { x: c.x + 100, y: c.y + 100 });
const scaleX = await field('Scale', 'X');
check('El manejador de esquina escala', Math.abs(scaleX - 2) < 0.05, `scaleX=${scaleX}`);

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
await page.locator('.inspector').getByRole('button', { name: 'Linear', exact: true }).click();
check('Fill pasa a Linear Gradient con dos stops', (await page.locator('.inspector .field-row', { hasText: 'Stop 2' }).count()) === 1);
await page.screenshot({ path: path.join(OUT, '15-degradado.png') });

check('Sin errores de página', errors.length === 0, errors.join(' | '));
await writeFile(path.join(OUT, 'interacciones.log'), [...results, failed ? `FALLOS: ${failed}` : 'TODO OK'].join('\n'));
await browser.close();
if (failed) {
  console.error(`${failed} comprobaciones fallidas`);
  process.exit(1);
}
