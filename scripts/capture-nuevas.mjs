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

const fresh = async () => {
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.stage canvas');
};
const openExample = async () => {
  await fresh();
  await page.getByRole('button', { name: 'File' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /^Open/ }).click();
  await (await chooser).setFiles(EXAMPLE);
  await page.waitForTimeout(400);
};
const drag = async (from, to, options = {}) => {
  if (options.shift) await page.keyboard.down('Shift');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  if (options.hold) return;
  await page.mouse.up();
  if (options.shift) await page.keyboard.up('Shift');
};
const selectionCount = async () => (await page.locator('.tree__row--selected:not(.tree__row--artboard)').count());

const scenes = {
  async layout() {
    await openExample();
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
    await openExample();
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
  async marquee() {
    await fresh();
    const box = await page.locator('.stage canvas').boundingBox();
    const c = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
    await page.keyboard.press('KeyR');
    await drag({ x: c.x - 150, y: c.y - 120 }, { x: c.x - 90, y: c.y - 70 });
    await page.keyboard.press('KeyR');
    await drag({ x: c.x - 40, y: c.y - 120 }, { x: c.x + 30, y: c.y - 60 });
    await page.keyboard.press('KeyR');
    await drag({ x: c.x + 70, y: c.y + 60 }, { x: c.x + 140, y: c.y + 130 });
    await page.keyboard.press('KeyV');
    await page.mouse.click(c.x - 200, c.y + 150);
    check('Clic en vacío sin arrastrar deselecciona', (await selectionCount()) === 0);
    // Rectángulo que toca los dos primeros (el segundo solo a medias: intersección) y deja fuera el tercero.
    await drag({ x: c.x - 190, y: c.y - 160 }, { x: c.x - 20, y: c.y - 100 }, { hold: true });
    await shot('37-marquee-stage-en-curso.png');
    await page.mouse.up();
    check('El rectángulo selecciona los 2 elementos que toca', (await selectionCount()) === 2, `${await selectionCount()}`);
    check('El Inspector resume la selección múltiple', (await page.locator('.inspector[data-multi="2"]').count()) === 1);
    await shot('38-multiseleccion-inspector.png');
    // Shift + rectángulo sobre el tercero: lo añade
    await drag({ x: c.x + 50, y: c.y + 40 }, { x: c.x + 160, y: c.y + 150 }, { shift: true });
    check('Shift + rectángulo añade el tercero', (await selectionCount()) === 3, `${await selectionCount()}`);
    // Mover juntos: arrastrar uno de los seleccionados mueve los tres
    const xs = async () => (await page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: /^Position$/ }) }).locator('input').first().inputValue());
    await page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: /^Position$/ }) }).locator('input').first().fill('222');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    check('Editar X con 3 seleccionados la aplica a todos', (await xs()) === '222');
    await page.keyboard.press('Control+KeyZ');
    await page.waitForTimeout(150);
    check('Un solo Ctrl+Z deshace la edición de los 3', (await xs()) === '');
    await page.mouse.click(c.x - 200, c.y + 150);
    check('Clic en vacío deselecciona la multiselección', (await selectionCount()) === 0);
  },
  async smMarquee() {
    await openExample();
    await page.getByRole('button', { name: 'Animate', exact: true }).click();
    await page.locator('.list-row[data-kind="stateMachine"]').first().click();
    await page.waitForSelector('.sm-node');
    const boxes = await page.locator('.sm-node').evaluateAll((els) => els.map((el) => ({ id: el.getAttribute('data-state-id'), r: el.getBoundingClientRect().toJSON() })));
    check('El Graph tiene varios estados', boxes.length >= 4, `${boxes.length}`);
    const graph = await page.locator('.sm-graph__canvas').boundingBox();
    const minX = Math.min(...boxes.map((b) => b.r.x));
    const minY = Math.min(...boxes.map((b) => b.r.y));
    const maxX = Math.max(...boxes.map((b) => b.r.x + b.r.width));
    const maxY = Math.max(...boxes.map((b) => b.r.y + b.r.height));
    const start = { x: Math.max(graph.x + 4, minX - 50), y: Math.max(graph.y + 4, minY - 50) };
    await drag(start, { x: maxX + 30, y: maxY + 30 }, { hold: true });
    await shot('39-marquee-state-machine.png');
    await page.mouse.up();
    const selected = await page.locator('.sm-node--selected').count();
    check('El rectángulo selecciona todos los estados que toca', selected === boxes.length, `${selected}/${boxes.length}`);
    check('El Inspector resume los estados seleccionados', (await page.locator('.inspector', { hasText: `${boxes.length} estados seleccionados` }).count()) === 1);
    // Mover juntos: arrastrar uno mueve todos los seleccionados
    const before = await page.locator('.sm-node').evaluateAll((els) => els.map((el) => [el.getBoundingClientRect().x, el.getBoundingClientRect().y]));
    const first = boxes.find((b) => b.id && b.r.y > 0);
    await drag({ x: first.r.x + first.r.width / 2, y: first.r.y + first.r.height / 2 }, { x: first.r.x + first.r.width / 2 + 30, y: first.r.y + first.r.height / 2 + 20 });
    const after = await page.locator('.sm-node').evaluateAll((els) => els.map((el) => [el.getBoundingClientRect().x, el.getBoundingClientRect().y]));
    check('Arrastrar uno mueve todos los seleccionados', after.every((p, i) => Math.abs(p[0] - before[i][0] - 30) < 2 && Math.abs(p[1] - before[i][1] - 20) < 2), JSON.stringify([before[0], after[0]]));
    await page.keyboard.press('Control+KeyZ');
    await page.waitForTimeout(150);
    const undone = await page.locator('.sm-node').evaluateAll((els) => els.map((el) => [el.getBoundingClientRect().x, el.getBoundingClientRect().y]));
    check('Un solo Ctrl+Z devuelve todos a su sitio', undone.every((p, i) => Math.abs(p[0] - before[i][0]) < 2 && Math.abs(p[1] - before[i][1]) < 2));
    // Clic en el lienzo vacío deselecciona
    const visible = await page.locator('.sm-graph').boundingBox();
    await page.mouse.click(visible.x + visible.width - 20, visible.y + visible.height - 20);
    check('Clic en el hueco del Graph deselecciona', (await page.locator('.sm-node--selected').count()) === 0);
  },
};
for (const [name, run] of Object.entries(scenes)) if (!only || only === name) await run();
check('Sin errores de página', errors.length === 0, errors.join(' | '));
await browser.close();
process.exit(failed ? 1 : 0);
