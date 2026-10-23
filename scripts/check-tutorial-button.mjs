// Reproduce en Chrome real, por la interfaz y paso a paso, el botón de "Rive 101 -
// Build a simple button" (https://www.youtube.com/watch?v=hlEPcxhc2pI): rectángulo
// con el texto "Aceptar" (herramienta T), grupos hover > click, timelines no hover / hover / click, View Model con bool y trig,
// layers hover y click con transiciones de 500 ms y listeners con View Model
// Change. Después lo prueba en Play con el ratón real (estado activo, valores en
// vivo y píxeles del botón), lo guarda con File > Save (y, con UPDATE_EXAMPLES=1,
// lo copia a examples/boton-rive101.anim.json) y deja capturas en evidence/.
// Sale con código 1 si algo falla.
// Uso: pnpm dev (en otra terminal) y node scripts/check-tutorial-button.mjs
// (ANIMADOR_URL cambia la dirección, p. ej. http://127.0.0.1:5283/).
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.resolve('evidence');
const EXAMPLE = path.resolve('examples', 'boton-rive101.anim.json');
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('dialog', (dialog) => dialog.accept());
const results = [];
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  results.push(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
  console.log(results[results.length - 1]);
};
const step = (title) => {
  results.push(`--- ${title}`);
  console.log(`--- ${title}`);
};

// ---------- utilidades de la interfaz ----------
/** React pinta después del evento: se espera un poco antes de leer. */
const tick = (ms = 120) => page.waitForTimeout(ms);
const center = async (locator) => {
  const box = await locator.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const drag = async (from, to) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
};
const sidebarTab = (name) =>
  name === 'Animations'
    ? page.getByRole('button', { name: 'Animate', exact: true }).click() // la lista de animaciones vive en el panel inferior (modo Animate)
    : page.locator('.sidebar').getByRole('tab', { name, exact: true }).click();
const fieldInput = (row, prefix) => {
  const rowLocator = page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: new RegExp(`^${row}$`) }) });
  return prefix ? rowLocator.locator('.number-field', { has: page.locator(`span:text-is("${prefix}")`) }).locator('input') : rowLocator.locator('input').first();
};
const setField = async (row, prefix, value) => {
  const input = fieldInput(row, prefix);
  await input.fill(String(value));
  await input.press('Enter');
  await tick(60);
};
const setFill = async (hex) => {
  await page.locator('.inspector section', { has: page.locator('h3', { hasText: /^Fill$/ }) }).locator('.swatch').first().click();
  await page.locator('.cp__hex').fill(hex);
  await page.locator('.cp__hex').press('Enter');
  await page.keyboard.press('Escape');
  await tick();
};
const fillHex = async () => (await page.locator('.inspector section', { has: page.locator('h3', { hasText: /^Fill$/ }) }).locator('.color-field__hex').first().textContent()).trim();
const treeRow = (name) => page.locator('.tree__row:not(.tree__row--artboard)', { has: page.locator('.tree__name', { hasText: new RegExp(`^${name}$`) }) });
const renameTreeRow = async (row, name) => {
  await row.dblclick();
  const input = page.locator('.tree__name input');
  await input.fill(name);
  await input.press('Enter');
  await tick();
};
const selectLayerNode = async (name) => {
  await sidebarTab('Hierarchy');
  await treeRow(name).click();
  await tick();
};
const listRow = (kind, name) => page.locator(`.list-row[data-kind="${kind}"]`, { has: page.locator('.list-row__name', { hasText: new RegExp(`^${name}$`) }) });
const selectTimeline = async (name) => {
  await sidebarTab('Animations');
  await listRow('animation', name).click();
  await tick();
};
const setCurrentFrame = async (frame) => {
  const current = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
  await current.fill(String(frame));
  await current.press('Enter');
  await tick(60);
};

const graph = page.locator('.sm-graph');
const node = (name) => graph.locator('.sm-node', { has: page.locator('.sm-node__name', { hasText: new RegExp(`^${name}$`) }) });
const stateId = (name) => node(name).getAttribute('data-state-id');
const edge = async (from, to) => graph.locator(`.sm-edge[data-from="${await stateId(from)}"][data-to="${await stateId(to)}"]`);
const selectLayer = async (name) => {
  await page.locator('.sm-layers [role="tab"]', { hasText: new RegExp(`^${name}$`) }).click();
  await tick();
};
/** Como en Rive: se acerca el cursor al borde derecho hasta que sale el círculo y se arrastra hasta el destino. */
const approachHandle = async (from) => {
  const box = await node(from).boundingBox();
  await page.mouse.move(box.x + box.width + 40, box.y + box.height / 2);
  await page.mouse.move(box.x + box.width + 9, box.y + box.height / 2, { steps: 4 });
  await tick(60);
};
const connect = async (from, to, capture) => {
  await approachHandle(from);
  const handle = await center(graph.locator('.sm-graph__handle'));
  const target = await center(node(to));
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  await page.mouse.move((handle.x + target.x) / 2, (handle.y + target.y) / 2 + 20, { steps: 5 });
  await page.mouse.move(target.x, target.y, { steps: 6 });
  if (capture) await capture();
  await page.mouse.up();
  await tick();
};
const selectTransition = async (from, to) => {
  await (await edge(from, to)).locator('.sm-edge__indicator').click();
  await tick();
};
const setTransitionTiming = async () => {
  const duration = page.getByLabel('Duration', { exact: true });
  await duration.fill('500');
  await duration.press('Enter');
  await page.getByLabel('Interpolation', { exact: true }).selectOption('easeInOut');
  await tick();
};
const waitActive = async (name, timeout = 2500) => {
  try {
    await page.waitForFunction((n) => [...document.querySelectorAll('.sm-node--active .sm-node__name')].some((el) => el.textContent === n), name, { timeout });
    return true;
  } catch {
    return false;
  }
};
const addListener = async ({ name, event, from }) => {
  await selectLayerNode('button');
  if (from === 'animations') {
    // Como en la documentación actual: icono junto a la State Machine en Animations y "+".
    await sidebarTab('Animations');
    const toggle = page.getByRole('button', { name: 'Listeners de State Machine 1' });
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    await page.locator('.animations__listeners').getByRole('button', { name: '+ Listener' }).click();
  } else {
    await page.locator('.sm-panel__side').getByRole('tab', { name: 'Listeners' }).click();
    await page.locator('.sm-panel__side').getByRole('button', { name: '+ Listener' }).click();
  }
  await tick();
  const nameField = page.getByLabel('Nombre del listener');
  await nameField.fill(name);
  await nameField.press('Enter');
  await page.getByLabel('Evento del listener').selectOption(event);
  await page.getByRole('button', { name: 'Añadir acción' }).click();
  await page.getByRole('menuitem', { name: /^View Model Change/ }).click();
  await tick();
};
const setTheme = async (theme) => {
  await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
  await tick(150);
};
const shot = async (file) => page.screenshot({ path: path.join(OUT, file) });
const bothThemes = async (base) => {
  for (const [theme, suffix] of [
    ['dark', 'oscuro'],
    ['light', 'claro'],
  ]) {
    await setTheme(theme);
    await shot(`${base}-${suffix}.png`);
  }
  await setTheme('dark');
};

const stageZoom = async () => Number((await page.locator('.stage__zoom').textContent()).replace(/[^\d]/g, '')) / 100;
/** Fila del botón que se mide: 14 px (de artboard) sobre el centro, entre las letras (que no suben tanto) y las esquinas redondeadas. */
const CLEAR_ROW = -14;

/**
 * Lee los píxeles del Stage en una fila del botón por debajo del texto: ancho del
 * tramo continuo de color del botón (negro o azul) alrededor del punto y color del centro.
 */
const measureButton = async (point) => {
  const y = point.y + CLEAR_ROW * (await stageZoom());
  return page.evaluate(({ x, y }) => {
    const canvas = document.querySelector('.stage canvas');
    const rect = canvas.getBoundingClientRect();
    const scale = canvas.width / rect.width;
    const cx = Math.round((x - rect.left) * scale);
    const cy = Math.round((y - rect.top) * scale);
    const row = canvas.getContext('2d').getImageData(0, cy, canvas.width, 1).data;
    const at = (i) => [row[i * 4], row[i * 4 + 1], row[i * 4 + 2]];
    // El botón es oscuro (negro) o azul; el artboard que lo rodea es blanco.
    const isButton = ([r, g, b]) => r + g + b < 600 && !(r > 200 && g > 200 && b > 200);
    let left = cx;
    let right = cx;
    while (left > 0 && isButton(at(left - 1))) left--;
    while (right < canvas.width - 1 && isButton(at(right + 1))) right++;
    return { width: (right - left + 1) / scale, center: rect.left + (left + right + 1) / 2 / scale, color: at(cx) };
  }, { x: point.x, y });
};

/** Caja (en px de pantalla) de los píxeles claros del texto dentro del botón negro centrado en el punto. */
const measureLabel = (point, halfWidth, halfHeight) =>
  page.evaluate(({ x, y, halfWidth, halfHeight }) => {
    const canvas = document.querySelector('.stage canvas');
    const rect = canvas.getBoundingClientRect();
    const scale = canvas.width / rect.width;
    const x0 = Math.round((x - halfWidth - rect.left) * scale);
    const y0 = Math.round((y - halfHeight - rect.top) * scale);
    const w = Math.round(halfWidth * 2 * scale);
    const h = Math.round(halfHeight * 2 * scale);
    const data = canvas.getContext('2d').getImageData(x0, y0, w, h).data;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let light = 0;
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const k = (j * w + i) * 4;
        if (data[k] > 200 && data[k + 1] > 200 && data[k + 2] > 200) {
          light++;
          minX = Math.min(minX, i);
          maxX = Math.max(maxX, i);
          minY = Math.min(minY, j);
          maxY = Math.max(maxY, j);
        }
      }
    }
    if (!light) return { light };
    return { light, centerX: x - halfWidth + (minX + maxX) / 2 / scale, centerY: y - halfHeight + (minY + maxY) / 2 / scale, width: (maxX - minX + 1) / scale };
  }, { ...point, halfWidth, halfHeight });
const isBlue = ([r, g, b]) => b > 150 && r < 120;
const isBlack = ([r, g, b]) => r < 40 && g < 40 && b < 40;

await page.goto(URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('.stage canvas');

try {
  // ---------- 00:04 Geometría: rectángulo negro con esquinas redondeadas, centrado ----------
  step('00:04 Rectángulo negro, esquinas redondeadas, centrado en el artboard');
  const stage = await center(page.locator('.stage canvas'));
  await page.keyboard.press('KeyR');
  await drag({ x: stage.x - 60, y: stage.y - 20 }, { x: stage.x + 60, y: stage.y + 20 });
  await setField('Size', 'W', 240);
  await setField('Size', 'H', 80);
  await setField('Corner', 'R', 24);
  await setFill('#000000');
  await page.keyboard.press('Shift+KeyH');
  await page.keyboard.press('Shift+KeyV');
  await tick();
  await renameTreeRow(treeRow('Rectangle'), 'button');
  check('Rectángulo "button" de 240 x 80, esquinas 24 y relleno negro', (await treeRow('button').count()) === 1 && (await fillHex()) === '#000000', await fillHex());
  check('Align Center y Middle lo centran en el artboard (390 x 844)', (await fieldInput('Position', 'X').inputValue()) === '195' && (await fieldInput('Position', 'Y').inputValue()) === '422', `${await fieldInput('Position', 'X').inputValue()}, ${await fieldInput('Position', 'Y').inputValue()}`);

  step('00:04 Texto "Aceptar": T, clic, escribir en el lienzo, blanco a 24 px y centrado');
  await page.keyboard.press('KeyT');
  check('T elige la herramienta Text', (await page.getByRole('button', { name: 'Text', exact: true }).getAttribute('aria-pressed')) === 'true');
  await page.mouse.click(stage.x - 40, stage.y - 10);
  await tick();
  check('Clic con T crea un texto y entra en edición en el lienzo', (await page.locator('.stage__text-input').count()) === 1 && (await treeRow('Text').count()) === 1);
  await page.keyboard.type('Aceptar');
  await page.keyboard.press('Escape');
  await tick();
  check('Esc termina la edición', (await page.locator('.stage__text-input').count()) === 0);
  await setFill('#FFFFFF');
  await setField('Size', 'px', 24);
  await page.keyboard.press('Shift+KeyH');
  await page.keyboard.press('Shift+KeyV');
  // Sin selección, para que los manejadores blancos no cuenten como texto.
  await page.keyboard.press('Escape');
  await tick(200);
  const zoom = await stageZoom();
  const buttonCenterX = (await measureButton(stage)).center;
  const label = await measureLabel(stage, 110 * zoom, 36 * zoom);
  check(
    'El texto, blanco, queda centrado dentro del botón (medido en los píxeles del Stage)',
    label.light > 50 && Math.abs(label.centerX - buttonCenterX) < 1.5 && Math.abs(label.centerY - stage.y) < 3 && label.width < 200 * zoom,
    label.light ? `tinta a ${(label.centerX - buttonCenterX).toFixed(1)} px en x y ${(label.centerY - stage.y).toFixed(1)} px en y del centro del botón; ${(label.width / zoom).toFixed(0)} px de ancho` : 'sin píxeles claros',
  );

  // ---------- 00:33 Grupo dentro de grupo: hover > click > button ----------
  step('00:33 Seleccionar las dos capas, Ctrl+G dos veces y renombrar los grupos a hover (fuera) y click (dentro)');
  await treeRow('button').click();
  await treeRow('Text').click({ modifiers: ['Control'] });
  await page.keyboard.press('Control+KeyG');
  await page.keyboard.press('Control+KeyG');
  await tick();
  const groups = page.locator('.tree__row:not(.tree__row--artboard)', { has: page.locator('.tree__name', { hasText: /^Group$/ }) });
  check('Ctrl+G dos veces crea dos grupos anidados', (await groups.count()) === 2);
  await renameTreeRow(groups.first(), 'hover');
  await renameTreeRow(groups.first(), 'click');
  const rows = await page.locator('.tree__row:not(.tree__row--artboard) .tree__name').allTextContents();
  check('Jerarquía hover > click > (Text, button)', rows.join(' > ') === 'hover > click > Text > button', rows.join(' > '));

  // ---------- 01:18 Tres timelines ----------
  step('01:18 Animate y tres timelines: no hover, hover y click');
  await page.keyboard.press('Tab');
  await sidebarTab('Animations');
  for (const name of ['no hover', 'hover', 'click']) {
    await page.getByRole('button', { name: '+ Timeline' }).first().click();
    const row = page.locator('.list-row[data-kind="animation"]').last();
    await row.dblclick();
    await page.getByLabel('Nuevo nombre').fill(name);
    await page.getByLabel('Nuevo nombre').press('Enter');
  }
  await tick();
  const timelines = await page.locator('.list-row[data-kind="animation"] .list-row__name').allTextContents();
  check('Timelines no hover, hover y click', timelines.join(',') === 'no hover,hover,click', timelines.join(','));

  // ---------- 01:36 Keys de idle y hover ----------
  step('01:36 no hover: escala 100 % y relleno negro; hover: escala 110 % y relleno azul');
  await selectTimeline('no hover');
  await selectLayerNode('hover');
  await page.locator('.inspector .key-btn[aria-label="Key scaleX"]').click();
  await page.locator('.inspector .key-btn[aria-label="Key scaleY"]').click();
  await selectLayerNode('button');
  await page.locator('.inspector .key-btn[aria-label="Key fillColor"]').click();
  await tick();
  check('no hover tiene keys de escala del grupo hover y de color del botón', (await page.locator('.inspector .key-btn[aria-label="Key fillColor"]').getAttribute('data-key-state')) === 'onKey');
  await selectTimeline('hover');
  await selectLayerNode('hover');
  await setField('Scale', 'X', 110);
  await setField('Scale', 'Y', 110);
  await selectLayerNode('button');
  await setFill('#2563EB');
  check('hover: relleno azul con key', (await fillHex()) === '#2563EB' && (await page.locator('.inspector .key-btn[aria-label="Key fillColor"]').getAttribute('data-key-state')) === 'onKey', await fillHex());
  await selectLayerNode('hover');
  check('hover: escala 110 % con key', Number(await fieldInput('Scale', 'X').inputValue()) === 110 && (await page.locator('.inspector .key-btn[aria-label="Key scaleX"]').getAttribute('data-key-state')) === 'onKey', await fieldInput('Scale', 'X').inputValue());

  // ---------- 02:13 Rebote del click ----------
  step('02:13 click: rebote 100 > 90 > 105 > 98 > 101 > 100 en el grupo click, One-Shot y Cubic');
  await selectTimeline('click');
  await selectLayerNode('click');
  await page.locator('.timeline').getByRole('button', { name: 'One-Shot' }).click();
  await page.locator('.inspector .key-btn[aria-label="Key scaleX"]').click();
  await page.locator('.inspector .key-btn[aria-label="Key scaleY"]').click();
  for (const [frame, value] of [
    [6, 0.9],
    [14, 1.05],
    [22, 0.98],
    [30, 1.01],
    [38, 1],
  ]) {
    await setCurrentFrame(frame);
    await setField('Scale', 'X', Math.round(value * 100));
    await setField('Scale', 'Y', Math.round(value * 100));
  }
  const keys = page.locator('.keyframe:not(.keyframe--summary)');
  const keyCount = await keys.count();
  check('click tiene 12 keys (6 de Scale X y 6 de Scale Y)', keyCount === 12, `${keyCount}`);
  // Como un principiante: Shift+clic en todas las keys y luego también en los rombos de la fila resumen.
  const summaries = page.locator('.keyframe--summary');
  await keys.first().click();
  for (let i = 1; i < keyCount; i++) await keys.nth(i).click({ modifiers: ['Shift'] });
  for (let i = 0; i < (await summaries.count()); i++) await summaries.nth(i).click({ modifiers: ['Shift'] });
  const counter = (await page.locator('.interpolation .eyebrow').textContent()).trim();
  check('Shift+clic en todos los rombos (también los del resumen) deja las 12 keys reales seleccionadas', counter.startsWith('12 keys'), counter);
  await page.keyboard.press('F8');
  await tick();
  check('Todas las keys seleccionadas y F8 les pone Cubic', (await page.locator('.keyframe--selected:not(.keyframe--summary)').count()) === 12 && (await page.locator('.interpolation [aria-pressed="true"]').textContent()) === 'Cubic');

  // ---------- 03:25 State Machine, layer hover ----------
  step('03:25 State Machine: layer hover con Entry > no hover y no hover <> hover');
  await sidebarTab('Animations');
  await page.getByRole('button', { name: '+ State Machine' }).click();
  await tick();
  check('Como en Rive, la máquina nueva ya trae no hover (la primera animación) unida a Entry', (await node('no hover').count()) === 1 && (await (await edge('Entry', 'no hover')).count()) === 1);
  await page.locator('.sm-layers [role="tab"][aria-selected="true"]').dblclick();
  await page.getByLabel('Nombre de la layer').fill('hover');
  await page.getByLabel('Nombre de la layer').press('Enter');
  await listRow('animation', 'hover').dragTo(graph, { targetPosition: { x: 520, y: 150 } });
  check('Arrastrar hover desde Animations al Graph sigue creando el estado', (await node('hover').count()) === 1);
  check('Un estado sin salidas y sin seleccionar enseña el asa a media opacidad', (await node('no hover').locator('.sm-node__handle--idle').count()) === 1);
  await approachHandle('no hover');
  const handleBox = await graph.locator('.sm-graph__handle').boundingBox();
  check('Al acercar el cursor al borde aparece un círculo de 14 px o más', handleBox !== null && handleBox.width >= 14, handleBox ? `${handleBox.width} px` : 'sin asa');
  await bothThemes('30-asa-al-acercar-el-cursor');
  let draftSeen = false;
  let dropTargetSeen = false;
  await connect('no hover', 'hover', async () => {
    draftSeen = (await graph.locator('.sm-edge__draft').count()) === 1;
    dropTargetSeen = (await node('hover').getAttribute('class')).includes('sm-node--drop-target');
    await bothThemes('31-flecha-provisional');
  });
  check('Mientras se arrastra se ve la flecha provisional y el destino se resalta', draftSeen && dropTargetSeen);
  await connect('hover', 'no hover');
  check('no hover > hover y hover > no hover (unidireccionales, una de ida y otra de vuelta)', (await (await edge('no hover', 'hover')).count()) === 1 && (await (await edge('hover', 'no hover')).count()) === 1);
  const indicators = await Promise.all([edge('no hover', 'hover'), edge('hover', 'no hover')].map(async (e) => center((await e).locator('.sm-edge__indicator circle'))));
  const gap = Math.hypot(indicators[0].x - indicators[1].x, indicators[0].y - indicators[1].y);
  check('La ida y la vuelta se dibujan separadas', gap >= 20, `${gap.toFixed(1)} px entre los indicadores`);

  // ---------- 03:56 View Model ----------
  step('03:56 Data: ViewModel1 (ya asignado al artboard) con bool y trig');
  await sidebarTab('Data');
  check('El archivo nuevo trae ViewModel1 asignado al artboard', (await page.locator('.data-vm[data-view-model-name="ViewModel1"] .data-vm__instance').count()) === 1);
  for (const [type, name] of [
    ['Boolean', 'bool'],
    ['Trigger', 'trig'],
  ]) {
    await page.getByRole('button', { name: 'Add View Model Property a ViewModel1' }).click();
    await page.getByRole('menuitem', { name: new RegExp(`^${type}`) }).click();
    await page.locator('.data-property').last().locator('.list-row__name').dblclick();
    await page.getByLabel('Nombre de la propiedad').fill(name);
    await page.getByLabel('Nombre de la propiedad').press('Enter');
  }
  await tick();
  const properties = await page.locator('.data-property .list-row__name').allTextContents();
  check('Add View Model Property: bool (Boolean) y trig (Trigger)', properties.join(',') === 'bool,trig', properties.join(','));
  await bothThemes('32-panel-data');

  // ---------- 04:19 Condiciones ----------
  step('04:19 Condiciones bool == true / false, 500 ms y Cubic');
  await selectTransition('no hover', 'hover');
  await page.getByRole('button', { name: '+ Condition' }).click();
  await setTransitionTiming();
  const source = await page.getByLabel('Source', { exact: true }).evaluate((el) => el.options[el.selectedIndex].text);
  check('+ Condition usa la propiedad bool del View Model con == true', source === 'bool' && (await page.getByLabel('Valor', { exact: true }).inputValue()) === 'true', source);
  await selectTransition('hover', 'no hover');
  await page.getByRole('button', { name: '+ Condition' }).click();
  await page.getByLabel('Valor', { exact: true }).selectOption('false');
  await setTransitionTiming();
  check('hover > no hover: bool == false, 500 ms, Ease In Out', (await page.getByLabel('Valor', { exact: true }).inputValue()) === 'false' && (await page.getByLabel('Duration', { exact: true }).inputValue()) === '500');
  // "verify using the data check toggles": la casilla de bool en Data mueve la máquina.
  await sidebarTab('Data');
  await page.mouse.move(5, 500);
  await page.getByRole('button', { name: 'Play SM' }).click();
  check('Play SM arranca en no hover', await waitActive('no hover'));
  await page.getByLabel('bool: valor en vivo').check();
  check('Marcar bool en Data durante Play lleva a hover', await waitActive('hover'));
  await page.getByLabel('bool: valor en vivo').uncheck();
  check('Desmarcarlo vuelve a no hover', await waitActive('no hover'));
  await page.getByRole('button', { name: 'Stop SM' }).click();
  check('Los cambios en vivo no tocan la instancia guardada', (await page.getByLabel('bool: valor de la instancia').isChecked()) === false);

  // ---------- 05:07 Listeners enter / exit ----------
  step('05:07 Listeners enter (Pointer Enter > bool = true) y exit (Pointer Exit > bool = false) sobre button');
  await addListener({ name: 'enter', event: 'pointerEnter', from: 'graph' });
  const enterProperty = await page.getByLabel('Propiedad que cambia').evaluate((el) => el.options[el.selectedIndex].text);
  check('enter: View Model Change pone bool = true', enterProperty === 'bool' && (await page.getByLabel('Cambio', { exact: true }).inputValue()) === 'true', enterProperty);
  check('El target del listener es button (la capa seleccionada)', (await page.getByLabel('Target del listener').evaluate((el) => el.options[el.selectedIndex].text.trim())) === 'button');
  await addListener({ name: 'exit', event: 'pointerExit', from: 'animations' });
  await page.getByLabel('Cambio', { exact: true }).selectOption('false');
  check('exit (creado desde el icono de listeners en Animations): bool = false', (await page.getByLabel('Cambio', { exact: true }).inputValue()) === 'false');

  // ---------- 05:57 Layer click ----------
  step('05:57 Layer click con dos estados click en bucle desde Entry');
  await page.getByRole('button', { name: 'Añadir layer' }).click();
  await page.locator('.sm-layers [role="tab"][aria-selected="true"]').dblclick();
  await page.getByLabel('Nombre de la layer').fill('click');
  await page.getByLabel('Nombre de la layer').press('Enter');
  await tick();
  await bothThemes('29-graph-vacio');
  check('La layer nueva, vacía, enseña la pista "Arrastra una animación aquí o usa +"', (await graph.locator('.sm-graph__hint').textContent()) === 'Arrastra una animación aquí o usa +');
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Añadir estado' }).click();
    await page.getByRole('menuitem', { name: 'click', exact: true }).click();
    await tick();
  }
  check('+ State crea los estados sin cambiar de pestaña', (await graph.locator('.sm-node[data-state-kind="animation"]').count()) === 2);
  const [firstBox, secondBox] = await Promise.all([0, 1].map((i) => graph.locator('.sm-node[data-state-kind="animation"]').nth(i).boundingBox()));
  const stateGap = Math.max(Math.abs(firstBox.x - secondBox.x) - firstBox.width, Math.abs(firstBox.y - secondBox.y) - firstBox.height);
  check('El segundo + State queda separado del primero (sitio para la ida y la vuelta)', stateGap >= 80, `${Math.round(stateGap)} px de hueco`);
  const second = graph.locator('.sm-node[data-state-kind="animation"]').nth(1);
  await second.click();
  await page.getByLabel('Nombre del estado').fill('click 2');
  await page.getByLabel('Nombre del estado').press('Enter');
  await tick();
  check('Dos estados con la animación click (click y click 2)', (await node('click').count()) === 1 && (await node('click 2').count()) === 1);
  await connect('Entry', 'click');
  await connect('click', 'click 2');
  await connect('click 2', 'click');

  // ---------- 06:29 trig en las tres transiciones ----------
  step('06:29 Condición trig en las tres transiciones de la layer click');
  for (const [from, to] of [
    ['Entry', 'click'],
    ['click', 'click 2'],
    ['click 2', 'click'],
  ]) {
    await selectTransition(from, to);
    await page.getByRole('button', { name: '+ Condition' }).click();
    await page.getByLabel('Source', { exact: true }).selectOption({ label: 'trig' });
    await tick();
  }
  check('La última condición es trig, sin operador ("se dispara")', (await page.locator('.sm-condition__trigger').first().textContent()) === 'se dispara');

  // ---------- 07:13 Listener click trig ----------
  step('07:13 Listener click trig: Pointer Down > View Model Change trig (Fire)');
  await addListener({ name: 'click trig', event: 'pointerDown', from: 'graph' });
  await page.getByLabel('Propiedad que cambia').selectOption({ label: 'trig' });
  await tick();
  check('click trig dispara trig', (await page.locator('.sm-action .sm-condition__trigger').textContent()) === 'Fire');
  const listenerNames = await page.locator('.sm-panel__side .list-row__name').allTextContents();
  check('Tres listeners: enter, exit y click trig', listenerNames.join(',') === 'enter,exit,click trig', listenerNames.join(','));

  // ---------- Validación final en Play con el ratón real ----------
  step('Validación: hover con el ratón real, rebote al pulsar y vuelta al salir');
  await sidebarTab('Data');
  await selectLayer('hover');
  await page.mouse.move(5, 500);
  await page.getByRole('button', { name: 'Play SM' }).click();
  await waitActive('no hover');
  await tick(300);
  const buttonPoint = await center(page.locator('.stage canvas'));
  const idle = await measureButton(buttonPoint);
  check('En reposo el botón es negro', isBlack(idle.color), `rgb(${idle.color})`);
  await page.mouse.move(buttonPoint.x, buttonPoint.y, { steps: 8 });
  check('Pointer Enter sobre el botón: la layer hover pasa a hover', await waitActive('hover'));
  check('Data enseña bool = true en vivo', await page.getByLabel('bool: valor en vivo').isChecked());
  await tick(700);
  const hovered = await measureButton(buttonPoint);
  const ratio = hovered.width / idle.width;
  check('Tras los 500 ms el botón es azul y un 10 % más ancho', isBlue(hovered.color) && Math.abs(ratio - 1.1) < 0.02, `rgb(${hovered.color}), ${idle.width.toFixed(1)} -> ${hovered.width.toFixed(1)} px (x${ratio.toFixed(3)})`);
  await bothThemes('33-boton-en-play-hover');
  // Pulsar la pestaña de la layer saca el ratón del botón (Pointer Exit): se vuelve a entrar antes de pulsar.
  await selectLayer('click');
  check('La layer click espera en Entry hasta el trigger', (await graph.locator('.sm-node--active[data-state-kind="entry"]').count()) === 1);
  await page.mouse.move(buttonPoint.x, buttonPoint.y, { steps: 8 });
  await tick(700);
  check('De vuelta sobre el botón, bool vuelve a true y el botón a su tamaño de hover', (await page.getByLabel('bool: valor en vivo').isChecked()) && Math.abs((await measureButton(buttonPoint)).width / hovered.width - 1) < 0.02);
  await page.mouse.down();
  const widths = [];
  for (let i = 0; i < 18; i++) {
    widths.push((await measureButton(buttonPoint)).width);
    await tick(16);
  }
  await page.mouse.up();
  const squash = Math.min(...widths) / hovered.width;
  check('Pointer Down dispara trig: la layer click pasa a click', await waitActive('click', 1500));
  check('El rebote encoge el botón mientras hover sigue al 110 %', squash < 0.96, `mínimo x${squash.toFixed(3)} sobre el ancho de hover`);
  await page.mouse.down();
  await page.mouse.up();
  check('Un segundo clic salta a click 2 (clics rápidos sin perder el rebote)', await waitActive('click 2', 1500));
  await page.mouse.down();
  await page.mouse.up();
  check('Un tercer clic vuelve a click', await waitActive('click', 1500));
  await shot('33-boton-en-play-click.png');
  await selectLayer('hover');
  await page.mouse.move(buttonPoint.x, buttonPoint.y, { steps: 8 });
  await waitActive('hover');
  await page.mouse.move(5, 500, { steps: 8 });
  check('Pointer Exit: la layer hover vuelve a no hover', await waitActive('no hover'));
  await tick(700);
  const back = await measureButton(buttonPoint);
  check('Y el botón vuelve a negro y a su ancho', isBlack(back.color) && Math.abs(back.width / idle.width - 1) < 0.02, `rgb(${back.color}), ${back.width.toFixed(1)} px`);
  await page.getByRole('button', { name: 'Stop SM' }).click();

  // ---------- Guardar ----------
  step('File > Save descarga el .anim.json (UPDATE_EXAMPLES=1 lo copia a examples/boton-rive101.anim.json)');
  await page.getByRole('button', { name: 'File' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Save(?! As)/ }).click();
  const file = await download;
  const savedPath = await file.path();
  // El ejemplo del repositorio solo se reescribe a propósito: UPDATE_EXAMPLES=1.
  if (process.env.UPDATE_EXAMPLES === '1') await copyFile(savedPath, EXAMPLE);
  const saved = JSON.parse(await readFile(savedPath, 'utf8')).document;
  const viewModel = saved.viewModels[0];
  const machine = saved.artboards[0].stateMachines[0];
  const clickGroup = saved.artboards[0].children[0].children[0];
  const savedLabel = clickGroup.children.find((n) => n.geometry?.kind === 'text');
  check(
    'El archivo guarda el texto "Aceptar" en blanco, dentro del grupo click y encima del rectángulo',
    savedLabel?.geometry.text === 'Aceptar' && savedLabel.paints.find((p) => p.kind === 'fill').paint.color.slice(0, 3).every((c) => c === 1) && clickGroup.children[clickGroup.children.length - 1] === savedLabel,
    savedLabel ? JSON.stringify(savedLabel.geometry) : 'sin texto',
  );
  check(
    'El archivo guardado tiene ViewModel1 (bool, trig), las layers hover y click y los listeners enter, exit y click trig',
    viewModel.name === 'ViewModel1' &&
      viewModel.properties.map((p) => p.name).join(',') === 'bool,trig' &&
      machine.layers.map((l) => l.name).join(',') === 'hover,click' &&
      machine.listeners.map((l) => l.name).join(',') === 'enter,exit,click trig' &&
      machine.listeners.every((l) => l.actions.every((a) => 'propertyId' in a)),
  );
} catch (error) {
  await page.screenshot({ path: path.join(OUT, 'tutorial-fallo.png') }).catch(() => {});
  check('El recorrido llega al final sin excepciones', false, String(error.message).split('\n')[0]);
}

check('Sin errores de página', errors.length === 0, errors.join(' | '));
await writeFile(path.join(OUT, 'tutorial-boton.log'), [...results, failed ? `FALLOS: ${failed}` : 'TODO OK'].join('\n'));
await browser.close();
if (failed) {
  console.error(`${failed} comprobaciones fallidas`);
  process.exit(1);
}
