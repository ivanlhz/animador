// Capturas de las funciones nuevas (layout del panel inferior, escala en %, marquee, multi-selección...).
// Uso: pnpm dev y después ANIMADOR_URL=... node scripts/capture-nuevas.mjs [layout|escala|marquee|...]
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.resolve('evidence');
mkdirSync(OUT, { recursive: true });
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
    await drag({ x: c.x - 180, y: c.y - 160 }, { x: c.x - 20, y: c.y - 100 }, { hold: true });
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
    check('El Inspector resume la selección (ahora el rectángulo también coge las transiciones)', (await page.locator('.inspector', { hasText: `${boxes.length} estados, ` }).count()) === 1);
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
  async artboard() {
    await fresh();
    const box = await page.locator('.stage canvas').boundingBox();
    const c = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
    await page.keyboard.press('KeyR');
    await drag({ x: c.x - 60, y: c.y - 40 }, { x: c.x + 60, y: c.y + 40 });
    await page.mouse.click(c.x - 150, c.y + 300);
    check('Sin selección el Inspector es el del artboard', (await page.locator('.inspector', { hasText: 'Presets' }).count()) === 1);
    const size = async () => {
      const row = page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: /^Size$/ }) }).locator('input');
      return [Number(await row.nth(0).inputValue()), Number(await row.nth(1).inputValue())];
    };
    const [w0, h0] = await size();
    const zoom = Number((await page.locator('.stage__zoom').textContent()).replace(/[^0-9]/g, '')) / 100;
    const rectCenterPixel = () => page.evaluate(([x, y]) => {
      const canvas = document.querySelector('.stage canvas');
      const r = canvas.getBoundingClientRect();
      const d = canvas.getContext('2d').getImageData(Math.round((x - r.left) * (canvas.width / r.width)), Math.round((y - r.top) * (canvas.height / r.height)), 1, 1).data;
      return [d[0], d[1], d[2]];
    }, [c.x, c.y]);
    const colorBefore = await rectCenterPixel();
    // El artboard está centrado en el Stage al abrir: sus esquinas salen del tamaño y el zoom.
    const topLeft = { x: c.x - (w0 * zoom) / 2, y: c.y - (h0 * zoom) / 2 };
    const bottomRight = { x: topLeft.x + w0 * zoom, y: topLeft.y + h0 * zoom };
    await page.mouse.move(bottomRight.x, bottomRight.y);
    await page.waitForTimeout(100);
    check('El cursor sobre la esquina es de redimensionado diagonal', (await page.locator('.stage canvas').evaluate((el) => el.style.cursor)) === 'nwse-resize');
    await drag(bottomRight, { x: bottomRight.x + 60, y: bottomRight.y + 30 }, { hold: true });
    const [wMid, hMid] = await size();
    check('El Inspector refleja el tamaño en vivo durante el arrastre', wMid > w0 && hMid > h0, `${w0}x${h0} -> ${wMid}x${hMid}`);
    await shot('40-artboard-redimensionar.png');
    await page.mouse.up();
    const [w1, h1] = await size();
    check('Arrastrar la esquina cambia ancho y alto (enteros)', Math.abs(w1 - (w0 + 60 / zoom)) <= 1 && Math.abs(h1 - (h0 + 30 / zoom)) <= 1 && Number.isInteger(w1) && Number.isInteger(h1), `${w1}x${h1}`);
    await page.keyboard.press('Control+KeyZ');
    await page.waitForTimeout(150);
    const [w2, h2] = await size();
    check('Un solo Ctrl+Z deshace el arrastre completo', w2 === w0 && h2 === h0, `${w2}x${h2}`);
    // Lado derecho: solo cambia el ancho
    const midRight = { x: bottomRight.x, y: topLeft.y + (h0 * zoom) / 2 };
    await drag(midRight, { x: midRight.x - 40, y: midRight.y + 25 });
    const [w3, h3] = await size();
    check('Arrastrar un lado cambia solo esa dimensión', Math.abs(w3 - (w0 - 40 / zoom)) <= 1 && h3 === h0, `${w3}x${h3}`);
    await page.keyboard.press('Control+KeyZ');
    // Shift mantiene la proporción
    await page.waitForTimeout(100);
    await drag(bottomRight, { x: bottomRight.x + 100, y: bottomRight.y + 5 }, { shift: true });
    const [w4, h4] = await size();
    check('Shift mantiene la proporción', Math.abs(w4 / h4 - w0 / h0) < 0.01, `${w4}x${h4}`);
    await page.keyboard.press('Control+KeyZ');
    await page.waitForTimeout(100);
    // Borde izquierdo hacia fuera: el dibujo no se mueve en pantalla y su X sube lo que crece el artboard
    const midLeft = { x: topLeft.x, y: topLeft.y + (h0 * zoom) / 2 };
    await drag(midLeft, { x: midLeft.x - 50, y: midLeft.y });
    const [w5] = await size();
    check('El borde izquierdo hacia fuera agranda el artboard', Math.abs(w5 - (w0 + 50 / zoom)) <= 1, `${w5}`);
    const colorAfter = await rectCenterPixel();
    check('El dibujo se queda quieto en pantalla al mover el borde izquierdo', JSON.stringify(colorAfter) === JSON.stringify(colorBefore), `${colorBefore} -> ${colorAfter}`);
    await page.locator('.tree__row:not(.tree__row--artboard)').first().click();
    const x = Number(await page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: /^Position$/ }) }).locator('input').first().inputValue());
    check('La posición X del dibujo sube lo que se desplazó el borde (origen del artboard movido)', Math.abs(x - (w0 / 2 + 50 / zoom)) <= 1.5, `x=${x}`);
  },
  async gizmo() {
    await fresh();
    const box = await page.locator('.stage canvas').boundingBox();
    const c = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
    const zoom = Number((await page.locator('.stage__zoom').textContent()).replace(/[^0-9]/g, '')) / 100;
    const field = (row, index = 0) => page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: new RegExp(`^${row}$`) }) }).locator('input').nth(index);
    const num = async (row, index = 0) => Number(await field(row, index).inputValue());
    const pixel = (x, y) =>
      page.evaluate(([px, py]) => {
        const canvas = document.querySelector('.stage canvas');
        const r = canvas.getBoundingClientRect();
        const d = canvas.getContext('2d').getImageData(Math.round((px - r.left) * (canvas.width / r.width)), Math.round((py - r.top) * (canvas.height / r.height)), 1, 1).data;
        return [d[0], d[1], d[2]].join(',');
      }, [x, y]);
    const undo = async () => {
      await page.keyboard.press('Control+KeyZ');
      await page.waitForTimeout(100);
    };
    await page.keyboard.press('KeyR');
    await drag({ x: c.x - 60, y: c.y - 40 }, { x: c.x + 60, y: c.y + 40 });
    const x0 = await num('Position', 0);
    const y0 = await num('Position', 1);
    await shot('41-gizmo-ejes.png');

    await drag({ x: c.x + 45, y: c.y }, { x: c.x + 95, y: c.y + 30 });
    check('La flecha X mueve solo en X', Math.abs((await num('Position', 0)) - (x0 + 50 / zoom)) <= 1 && (await num('Position', 1)) === y0, `${await num('Position', 0)},${await num('Position', 1)}`);
    await undo();
    await drag({ x: c.x, y: c.y - 53 }, { x: c.x + 30, y: c.y - 83 });
    check('La flecha Y mueve solo en Y (hacia arriba)', (await num('Position', 0)) === x0 && Math.abs((await num('Position', 1)) - (y0 - 30 / zoom)) <= 1, `${await num('Position', 0)},${await num('Position', 1)}`);
    await undo();
    await drag({ x: c.x + 22, y: c.y - 22 }, { x: c.x + 52, y: c.y + 8 });
    check('El cuadrado de la esquina mueve libre', Math.abs((await num('Position', 0)) - (x0 + 30 / zoom)) <= 1 && Math.abs((await num('Position', 1)) - (y0 + 30 / zoom)) <= 1);
    await undo();
    await page.mouse.move(c.x + 45, c.y);
    await page.waitForTimeout(100);
    check('Con el puntero sobre una flecha el cursor lo indica', (await page.locator('.stage canvas').evaluate((el) => el.style.cursor)) === 'pointer');

    // Modo origen: el pivote se mueve y el dibujo se queda quieto
    const ox0 = await num('Origin', 0);
    const inside = await pixel(c.x - 55, c.y + 20);
    const outside = await pixel(c.x + 75, c.y + 20);
    await page.keyboard.press('KeyY');
    await page.waitForTimeout(100);
    check('Y activa el modo origen con su aviso en el Stage', (await page.locator('.stage__badge').count()) === 1);
    await drag({ x: c.x + 45, y: c.y }, { x: c.x + 85, y: c.y + 20 });
    const ox1 = await num('Origin', 0);
    await shot('42-gizmo-modo-origen.png');
    check('En modo origen la flecha X mueve el origen en X', Math.abs(ox1 - (ox0 + 40 / zoom)) <= 1, `origen X ${ox0} -> ${ox1}`);
    await page.mouse.move(c.x + 300, c.y + 300);
    await page.waitForTimeout(100);
    check('El dibujo no se mueve en pantalla al mover el origen', (await pixel(c.x - 55, c.y + 20)) === inside && (await pixel(c.x + 55, c.y + 20)) === inside && (await pixel(c.x + 75, c.y + 20)) === outside, `${inside} / ${outside}`);
    await undo();
    check('Un solo Ctrl+Z devuelve el origen', (await num('Origin', 0)) === ox0);
    await page.keyboard.press('KeyY');
    check('Y otra vez vuelve al modo normal', (await page.locator('.stage__badge').count()) === 0);

    // Varios: las flechas salen del centro de la selección y mueven todos
    await page.keyboard.press('KeyR');
    await drag({ x: c.x + 140, y: c.y + 80 }, { x: c.x + 200, y: c.y + 140 });
    await page.keyboard.press('KeyV');
    await page.mouse.click(c.x - 250, c.y + 250);
    await drag({ x: c.x - 110, y: c.y - 90 }, { x: c.x + 230, y: c.y + 170 });
    check('Hay 2 seleccionados', (await page.locator('.inspector[data-multi="2"]').count()) === 1);
    await shot('43-gizmo-multiseleccion.png');
    const anchor = { x: c.x + 70, y: c.y + 50 };
    await drag({ x: anchor.x + 45, y: anchor.y }, { x: anchor.x + 95, y: anchor.y });
    const xs = [];
    for (const index of [0, 1]) {
      await page.locator('.tree__row:not(.tree__row--artboard)').nth(index).click();
      await page.waitForTimeout(150);
      xs.push(await num('Position', 0));
    }
    check('Con varios, la flecha X sale del centro de la selección y mueve todos', Math.abs(xs[1] - (x0 + 50 / zoom)) <= 2 && xs[0] > x0 + 100, `x=${xs}`);
    await undo();

    // Animate: mover con la flecha crea keys
    await page.mouse.click(c.x - 40, c.y + 20);
    await page.keyboard.press('Tab');
    const addTimeline = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
    if (await addTimeline.count()) await addTimeline.click();
    await page.keyboard.press('KeyY');
    check('En Animate la tecla Y no activa el modo origen', (await page.locator('.stage__badge').count()) === 0);
    const before = await page.locator('.keyframe:not(.keyframe--summary)').count();
    await page.locator('.timeline__control', { hasText: 'Current' }).locator('input').fill('20');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    // Al aparecer el Timeline el Stage se hace más bajo y el dibujo se mantiene centrado: se recalcula el centro.
    const box2 = await page.locator('.stage canvas').boundingBox();
    const c2 = { x: Math.round(box2.x + box2.width / 2), y: Math.round(box2.y + box2.height / 2) };
    await drag({ x: c2.x + 45, y: c2.y }, { x: c2.x + 95, y: c2.y });
    await page.waitForTimeout(150);
    const after = await page.locator('.keyframe:not(.keyframe--summary)').count();
    check('En Animate la flecha crea keys de posición', after > before, `${before} -> ${after}`);
  },
  async frames() {
    await fresh();
    const box = await page.locator('.stage canvas').boundingBox();
    const c = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
    const field = (row, index = 0) => page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: new RegExp(`^${row}$`) }) }).locator('input').nth(index);
    const current = () => page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
    const tap = async (key) => {
      await page.keyboard.press(key);
      await page.waitForTimeout(120);
    };
    const frame = async () => Number(await current().inputValue());
    await tap('KeyR');
    await drag({ x: c.x - 60, y: c.y - 40 }, { x: c.x + 60, y: c.y + 40 });
    const x0 = Number(await field('Position', 0).inputValue());
    await tap('ArrowRight');
    await page.waitForTimeout(100);
    check('En Design la flecha → empuja la forma 1 unidad', Number(await field('Position', 0).inputValue()) === x0 + 1);
    await tap('Tab');
    const addTimeline = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
    if (await addTimeline.count()) await addTimeline.click();
    await page.waitForTimeout(150);
    for (let i = 0; i < 3; i++) await tap('ArrowRight');
    await page.waitForTimeout(100);
    check('En Animate → avanza el playhead 1 frame por pulsación', (await frame()) === 3, `${await frame()}`);
    await tap('ArrowLeft');
    check('← retrocede un frame', (await frame()) === 2);
    await tap('Shift+ArrowRight');
    check('Shift+→ salta 10 frames', (await frame()) === 12, `${await frame()}`);
    await shot('44-flechas-playhead.png');
    await tap('End');
    const duration = Number(await page.locator('.timeline__control', { hasText: 'Duration' }).locator('input').inputValue());
    check('Fin va al último frame', (await frame()) === duration, `${await frame()} de ${duration}`);
    await tap('Home');
    check('Inicio va al primer frame', (await frame()) === 0);
    check('Las flechas no han tocado la forma ni creado keys', Number(await field('Position', 0).inputValue()) === x0 + 1 && (await page.locator('.keyframe').count()) === 0);
    await tap('ArrowDown');
    await page.waitForTimeout(100);
    const keysAfterDown = await page.locator('.keyframe:not(.keyframe--summary)').count();
    check('↓ sigue empujando: en Animate crea las keys de posición (x e y, como siempre)', keysAfterDown === 2, String(keysAfterDown));
    const xBefore = Number(await field('Position', 0).inputValue());
    await tap('Alt+ArrowRight');
    check('Alt+→ empuja 1 unidad en horizontal en Animate y no mueve el playhead', Number(await field('Position', 0).inputValue()) === xBefore + 1 && (await frame()) === 0);
    // Escribir en un campo: las flechas son del campo, no del playhead
    await page.locator('.timeline__control', { hasText: 'Duration' }).locator('input').focus();
    await tap('ArrowRight');
    check('Con el foco en un campo las flechas no mueven el playhead', (await frame()) === 0);
    await page.locator('.timeline__control', { hasText: 'Duration' }).locator('input').blur();
    await tap('Control+ArrowUp');
    check('Ctrl+↑ (orden de capas) no mueve el playhead', (await frame()) === 0);
  },
  async rotacion() {
    await fresh();
    const box = await page.locator('.stage canvas').boundingBox();
    const c = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
    const field = (row, index = 0) => page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: new RegExp(`^${row}$`) }) }).locator('input').nth(index);
    const num = async (row, index = 0) => Number(await field(row, index).inputValue());
    const tap = async (key) => {
      await page.keyboard.press(key);
      await page.waitForTimeout(120);
    };
    /** ¿Hay algún píxel del color dado (±40) en el entorno de 2 px del punto? */
    const colorNear = (x, y, [r, g, b]) =>
      page.evaluate(([px, py, tr, tg, tb]) => {
        const canvas = document.querySelector('.stage canvas');
        const rect = canvas.getBoundingClientRect();
        const k = canvas.width / rect.width;
        const data = canvas.getContext('2d').getImageData(Math.round((px - rect.left) * k) - 2, Math.round((py - rect.top) * k) - 2, 5, 5).data;
        for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - tr) < 40 && Math.abs(data[i + 1] - tg) < 40 && Math.abs(data[i + 2] - tb) < 40) return true;
        return false;
      }, [x, y, r, g, b]);
    const ORANGE = [245, 158, 11];
    const VIOLET = [139, 92, 246];
    const onRing = (deg) => ({ x: c.x + Math.cos((deg * Math.PI) / 180) * 92, y: c.y + Math.sin((deg * Math.PI) / 180) * 92 });
    await page.keyboard.press('KeyR');
    await drag({ x: c.x - 60, y: c.y - 40 }, { x: c.x + 60, y: c.y + 40 });
    await page.mouse.move(c.x + 300, c.y + 300);
    await page.waitForTimeout(100);
    check('Sin manejador de giro sobre la caja: el anillo naranja rodea el origen', await colorNear(onRing(-135).x, onRing(-135).y, ORANGE));
    await page.mouse.move(onRing(-135).x, onRing(-135).y);
    await page.waitForTimeout(100);
    const cursor = await page.locator('.stage canvas').evaluate((el) => el.style.cursor);
    check('Sobre el anillo el cursor es el de rotación', cursor.startsWith('url('), cursor.slice(0, 30));
    await drag(onRing(-135), onRing(-45));
    await page.waitForTimeout(100);
    check('Arrastrar el anillo gira el objeto alrededor de su origen (+90°)', Math.abs((await num('Rotation')) - 90) < 3, `${await num('Rotation')}`);
    await page.mouse.move(c.x + 300, c.y + 300);
    await shot('45-rotacion-anillo.png');
    await tap('Control+KeyZ');
    check('Un solo Ctrl+Z deshace el giro entero', (await num('Rotation')) === 0);
    await drag(onRing(-135), onRing(-98), { shift: true });
    check('Shift gira en pasos de 15° (37° pasa a 30°)', (await num('Rotation')) === 30, `${await num('Rotation')}`);
    await tap('Control+KeyZ');
    // Las flechas ganan al anillo en su zona
    await drag({ x: c.x + 85, y: c.y }, { x: c.x + 85, y: c.y + 30 });
    check('En la punta de la flecha X gana la flecha, no el anillo (la rotación no cambia)', (await num('Rotation')) === 0);
    await tap('Control+KeyZ');
    // Modo origen: violeta, sin anillo naranja
    await tap('KeyY');
    await page.mouse.move(c.x + 300, c.y + 300);
    await page.waitForTimeout(100);
    check('En modo origen no hay anillo de rotación', !(await colorNear(onRing(-135).x, onRing(-135).y, ORANGE)));
    check('En modo origen las flechas son violetas (no naranjas)', await colorNear(c.x + 40, c.y, VIOLET));
    await drag({ x: c.x + 45, y: c.y }, { x: c.x + 85, y: c.y });
    await page.mouse.move(c.x + 300, c.y + 300);
    await shot('46-modo-origen-violeta.png');
    await tap('KeyY');
    // Animate: crea key de rotación
    await tap('Tab');
    const addTimeline = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
    if (await addTimeline.count()) await addTimeline.click();
    await page.waitForTimeout(300);
    const b3 = await page.locator('.stage canvas').boundingBox();
    const c3 = { x: Math.round(b3.x + b3.width / 2), y: Math.round(b3.y + b3.height / 2) };
    await page.locator('.timeline__control', { hasText: 'Current' }).locator('input').fill('15');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    const before = await page.locator('.keyframe:not(.keyframe--summary)').count();
    // El origen quedó movido +41 px en modo origen, el anillo está centrado en el nuevo origen
    const ring3 = (deg) => ({ x: c3.x + 41 + Math.cos((deg * Math.PI) / 180) * 92, y: c3.y + Math.sin((deg * Math.PI) / 180) * 92 });
    await drag(ring3(-135), ring3(-45));
    const after = await page.locator('.keyframe:not(.keyframe--summary)').count();
    check('En Animate el anillo crea una key de rotación', after === before + 1, `${before} -> ${after}`);
  },
  async smTransiciones() {
    await openExample();
    await page.getByRole('button', { name: 'Animate', exact: true }).click();
    await page.locator('.list-row[data-kind="stateMachine"]').first().click();
    await page.waitForSelector('.sm-node');
    const selectedEdges = () => page.locator('.sm-edge--selected').count();
    const nodeCount = await page.locator('.sm-node').count();
    const edgeCount = await page.locator('.sm-edge').count();
    const transitionCount = await page.locator('.sm-edge__indicator').evaluateAll((els) => els.length);
    check('El Graph tiene transiciones', edgeCount >= 3, `${edgeCount} flechas`);
    // 1. Un rectángulo que solo roza el círculo de una flecha (empieza en un hueco vacío)
    const ind = await page.locator('.sm-edge__indicator').first().boundingBox();
    const mid = { x: ind.x + ind.width / 2, y: ind.y + ind.height / 2 };
    await drag({ x: mid.x - 6, y: mid.y - 34 }, { x: mid.x + 2, y: mid.y - 2 });
    check('El rectángulo que toca el círculo de una transición la selecciona (y ningún estado)', (await selectedEdges()) >= 1 && (await page.locator('.sm-node--selected').count()) === 0, `${await selectedEdges()} flechas, ${await page.locator('.sm-node--selected').count()} estados`);
    check('El Inspector es el de la transición', (await page.locator('.inspector', { hasText: /Borrar la transici/ }).count()) === 1);
    // 2. Shift + rectángulo sobre el mismo círculo la quita
    await drag({ x: mid.x - 6, y: mid.y - 34 }, { x: mid.x + 2, y: mid.y - 2 }, { shift: true });
    check('Shift + rectángulo sobre la misma transición la quita', (await selectedEdges()) === 0);
    // 3. Todo el Graph: estados y transiciones mezclados
    const boxes = await page.locator('.sm-node').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
    const graph = await page.locator('.sm-graph').boundingBox();
    const minX = Math.min(...boxes.map((b) => b.x));
    const minY = Math.min(...boxes.map((b) => b.y));
    const maxX = Math.max(...boxes.map((b) => b.x + b.width));
    const maxY = Math.max(...boxes.map((b) => b.y + b.height));
    await drag({ x: Math.max(graph.x + 4, minX - 50), y: Math.max(graph.y + 4, minY - 50) }, { x: maxX + 30, y: maxY + 30 }, { hold: true });
    await shot('47-marquee-estados-y-transiciones-en-curso.png');
    await page.mouse.up();
    check('Un rectángulo grande selecciona todos los estados y todas las transiciones', (await page.locator('.sm-node--selected').count()) === nodeCount && (await selectedEdges()) === edgeCount, `${await page.locator('.sm-node--selected').count()}/${nodeCount} estados, ${await selectedEdges()}/${edgeCount} flechas`);
    const summary = await page.locator('.inspector').textContent();
    check('El Inspector resume «N estados, M transiciones»', new RegExp(`${nodeCount} estados, ${transitionCount} transiciones`).test(summary), summary.slice(0, 120));
    await shot('48-seleccion-mixta-inspector.png');
    // 4. Mover el grupo: las flechas siguen a sus estados
    const before = await page.locator('.sm-edge__indicator').first().boundingBox();
    const first = boxes[0];
    await drag({ x: first.x + first.width / 2, y: first.y + first.height / 2 }, { x: first.x + first.width / 2 + 30, y: first.y + first.height / 2 + 20 });
    const after = await page.locator('.sm-edge__indicator').first().boundingBox();
    check('Al mover el grupo las transiciones siguen a sus estados', Math.abs(after.x - before.x - 30) < 2 && Math.abs(after.y - before.y - 20) < 2, `${before.x},${before.y} -> ${after.x},${after.y}`);
    await page.keyboard.press('Control+KeyZ');
    await page.waitForTimeout(150);
    // 5. Supr: se borra todo menos Entry, Any State y Exit
    await page.keyboard.press('Delete');
    await page.waitForTimeout(200);
    const left = await page.locator('.sm-node').evaluateAll((els) => els.map((el) => el.getAttribute('data-state-kind')));
    check('Supr borra lo seleccionado y deja Entry, Any State y Exit', left.length === 3 && ['entry', 'anyState', 'exit'].every((k) => left.includes(k)) && (await page.locator('.sm-edge').count()) === 0, left.join(','));
    await shot('49-tras-borrar-seleccion-mixta.png');
    await page.keyboard.press('Control+KeyZ');
    await page.waitForTimeout(200);
    check('Un solo Ctrl+Z devuelve estados y transiciones', (await page.locator('.sm-node').count()) === nodeCount && (await page.locator('.sm-edge').count()) === edgeCount);
  },
};
for (const [name, run] of Object.entries(scenes)) if (!only || only === name) await run();
check('Sin errores de página', errors.length === 0, errors.join(' | '));
await browser.close();
process.exit(failed ? 1 : 0);
