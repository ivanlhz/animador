// Cuentagotas con lupa del selector de color (F75 y F77), por la interfaz real en Chrome y sin simular nada.
//   Se dibuja una forma de color conocido (S) y otra (T) cuyo color se cambia con el cuentagotas. El ratón real de Playwright
//   se mueve sobre S: la lupa tiene que aparecer, su HEX coincidir y, al hacer clic, aplicarse a T. Esc cancela.
//   Sitios: Fill y Stroke sólidos, paradas de degradado, fondo del artboard, selección múltiple y Animate (key).
//   También: el popover no se cierra durante la selección, la lupa ve el color real bajo los gizmos de la selección,
//   precisión de píxel en el borde de S con DPR 1 y DPR 2 con el Stage ampliado, y ningún color donde no hay artboard.
// El EyeDropper nativo (botón "Screen eyedropper") no se puede accionar desde Playwright: solo se comprueba que el botón existe.
// Uso: vite en un puerto libre (pnpm dev -- --port 5311 --strictPort) y node scripts/check-cuentagotas.mjs.
//   Otro puerto: $env:ANIMADOR_URL='http://127.0.0.1:5311/'. $env:HEADED='1' abre Chrome con ventana.
// Capturas en evidence\ (ignorada) y código 1 si algo falla.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { addPaint, closeOptions, makeLinear, optionsPopover, setRowAlpha } from './lib/paint-ui.mjs';

const APP_URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.resolve('evidence');
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath, headless: !process.env.HEADED });
const errors = [];
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const S_HEX = '#12AB34';

async function openApp(deviceScaleFactor) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(APP_URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.stage canvas');
  return page;
}

/** Utilidades atadas a una página. */
function tools(page) {
  const tick = () => page.waitForTimeout(100);
  const headed = (name) => page.locator('.inspector section', { has: page.locator('h3', { hasText: new RegExp(`^${name}$`) }) });
  // Fill y Stroke son filas de la lista Fills and Strokes con una sola forma y secciones con varias.
  const section = (name) => (name === 'Fill' || name === 'Stroke' ? page.locator(`.inspector .paint-row[data-paint-kind="${name.toLowerCase()}"]`).or(headed(name)) : headed(name));
  const hexOf = async (scope) => {
    await tick();
    return scope.locator('.paint-row__hex, .color-field__hex').first().evaluate((el) => (el instanceof HTMLInputElement ? el.value : el.textContent));
  };
  // El alfa de la muestra: lo que se ve, no lo que dice un campo.
  const alphaOf = async (scope) => {
    const color = await scope.locator('.swatch span').first().evaluate((el) => getComputedStyle(el).backgroundColor);
    const alpha = /rgba\(.*,\s*([\d.]+)\)/.exec(color);
    return String(Math.round((alpha ? Number(alpha[1]) : 1) * 100));
  };
  const dropper = page.locator('.cp button[aria-label="Eyedropper"]');
  const loupe = page.locator('[data-testid="color-loupe"]');
  const loupeHex = page.locator('[data-testid="color-loupe-hex"]');
  const keyCount = () => page.locator('.keyframe:not(.keyframe--summary)').count();
  const canvasBox = () => page.locator('.stage canvas').boundingBox();
  /** Centro del canvas: se mantiene al cambiar el tamaño del Stage (Animate), así que sirve de ancla. */
  const anchor = async () => {
    const box = await canvasBox();
    return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  };
  async function drawRect([x0, y0], [x1, y1]) {
    await page.keyboard.press('KeyR');
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x1, y1, { steps: 6 });
    await page.mouse.up();
  }
  /** Fija un color con el campo HEX del selector que ya está abierto y lo cierra con Esc. */
  async function setHex(swatch, hex) {
    await swatch.click();
    const field = page.locator('.cp__hex');
    await field.fill(hex);
    await field.press('Enter');
    await page.keyboard.press('Escape');
    await tick();
  }
  async function waitForLoupeHex(expected, timeout = 3000) {
    const start = Date.now();
    for (;;) {
      const text = await loupeHex.textContent().catch(() => null);
      if (text === expected) return true;
      if (Date.now() - start > timeout) return false;
      await page.waitForTimeout(50);
    }
  }
  /** Abre la lupa desde el botón del selector que ya está abierto y lleva el ratón a un punto. */
  async function openLoupeAt(point) {
    await dropper.click();
    await loupe.waitFor();
    await page.mouse.move(point.x - 40, point.y - 12);
    await page.mouse.move(point.x, point.y, { steps: 5 });
  }
  /** Abre el selector de `swatch`, la lupa, la lleva a `point`, comprueba el HEX y hace clic. */
  async function pickWith(swatch, point, expected = S_HEX) {
    await swatch.click();
    await openLoupeAt(point);
    const seen = await waitForLoupeHex(expected);
    const popoverOpen = (await page.locator('.cp').count()) === 1;
    await page.mouse.click(point.x, point.y);
    await loupe.waitFor({ state: 'detached' });
    await tick();
    return { seen, popoverOpen };
  }
  const section2 = {
    /** El rectángulo B por su fila de Hierarchy (la segunda, debajo de C): Animate redimensiona el Stage. */
    async selectRowB() {
      await page.locator('.tree__row:not(.tree__row--artboard)').nth(1).click();
      await page.locator('.tree__row--selected:not(.tree__row--artboard)').first().waitFor();
      await page.locator('.inspector:not([data-multi])').waitFor();
    },
  };
  return { tick, section, hexOf, alphaOf, dropper, loupe, loupeHex, keyCount, anchor, drawRect, setHex, waitForLoupeHex, openLoupeAt, pickWith, ...section2 };
}

// ====================== DPR 1: todos los sitios ======================
{
  const page = await openApp(1);
  const { tick, section, hexOf, alphaOf, dropper, loupe, loupeHex, keyCount, anchor, drawRect, setHex, waitForLoupeHex, openLoupeAt, pickWith, selectRowB } = tools(page);
  const c = await anchor();
  const S = { x: c.x - 90, y: c.y - 210 };
  const sPoint = async () => {
    const a = await anchor();
    return { x: a.x - 90, y: a.y - 210 };
  };
  const setMode = async (mode) => {
    await page.locator("button[aria-pressed]", { hasText: new RegExp(`^${mode}$`, 'i') }).click();
    await page.waitForFunction(([label]) => [...document.querySelectorAll('button[aria-pressed="true"]')].some((b) => b.textContent.trim().toLowerCase() === label), [mode]);
  };
  const shiftClick = async (point) => {
    await page.keyboard.down('Shift');
    await page.mouse.click(point.x, point.y);
    await page.keyboard.up('Shift');
  };

  // Forma S de color conocido, arriba del artboard.
  await drawRect([c.x - 140, c.y - 250], [c.x - 40, c.y - 170]);
  await setHex(section('Fill').locator('.swatch').first(), S_HEX);
  check('S tiene el color conocido', (await hexOf(section('Fill'))) === S_HEX);

  // 1. Fill sólido de T: aparece la lupa, el HEX coincide, clic aplica, conserva el alfa y un solo Ctrl+Z.
  await drawRect([c.x - 80, c.y - 60], [c.x + 60, c.y + 40]);
  const fill = section('Fill');
  const fillBefore = await hexOf(fill);
  await setRowAlpha(page, fill, 50);
  await fill.locator('.swatch').first().click();
  check('El popover tiene el botón de cuentagotas activo', (await dropper.count()) === 1 && (await dropper.isEnabled()));
  await page.screenshot({ path: path.join(OUT, 'cuentagotas-1-boton.png') });
  await openLoupeAt(S);
  check('Aparece la lupa al abrir el cuentagotas', (await loupe.count()) === 1);
  check('La lupa muestra el HEX del píxel bajo el ratón (S)', await waitForLoupeHex(S_HEX), await loupeHex.textContent());
  const centerCell = await page.evaluate(() => {
    const ctx = document.querySelector('.loupe__pixels').getContext('2d');
    const [r, g, b] = ctx.getImageData(5, 5, 1, 1).data;
    return [r, g, b];
  });
  check('La celda central de la rejilla ampliada es ese mismo color', centerCell.join() === [0x12, 0xab, 0x34].join(), centerCell.join());
  check('La lupa es un círculo de 11 x 11 píxeles ampliados 10 veces', await page.evaluate(() => {
    const canvas = document.querySelector('.loupe__pixels');
    const box = document.querySelector('[data-testid="color-loupe"]');
    return canvas.width === 11 && canvas.height === 11 && Math.round(canvas.getBoundingClientRect().width) === 110 && getComputedStyle(box).borderRadius.includes('50%');
  }));
  check('El popover sigue abierto durante la selección', (await page.locator('.cp').count()) === 1);
  await page.screenshot({ path: path.join(OUT, 'cuentagotas-2-lupa.png') });
  // S y T se llaman las dos Rectangle: la selección se distingue por la posición de su fila en Hierarchy.
  const selectedRow = () => page.evaluate(() => [...document.querySelectorAll('.tree__row')].findIndex((row) => row.classList.contains('tree__row--selected')));
  const rowBefore = await selectedRow();
  await page.mouse.click(S.x, S.y);
  await loupe.waitFor({ state: 'detached' });
  check('Fill: el clic aplica el color de S', (await hexOf(fill)) === S_HEX, await hexOf(fill));
  check('Fill: conserva el alfa actual (50 %)', (await alphaOf(fill)) === '50', await alphaOf(fill));
  check('El clic no seleccionó la forma de debajo (S): sigue seleccionada la misma fila', rowBefore > 0 && (await selectedRow()) === rowBefore, `fila ${rowBefore} -> ${await selectedRow()}`);
  check('El popover sigue abierto tras coger el color', (await page.locator('.cp').count()) === 1);
  await page.screenshot({ path: path.join(OUT, 'cuentagotas-3-fill-aplicado.png') });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+KeyZ');
  await tick();
  check('Fill: un solo Ctrl+Z devuelve el color anterior', (await hexOf(fill)) === fillBefore && (await alphaOf(fill)) === '50', await hexOf(fill));
  await page.keyboard.press('Control+Shift+KeyZ');
  check('Fill: rehacer devuelve el elegido', (await hexOf(fill)) === S_HEX);

  // 2. Esc cancela: no cambia nada, no gasta un paso de deshacer y no cierra el popover.
  await fill.locator('.swatch').first().click();
  await openLoupeAt(S);
  await waitForLoupeHex(S_HEX);
  await page.keyboard.press('Escape');
  await loupe.waitFor({ state: 'detached' });
  check('Esc cierra la lupa sin cambiar el Fill', (await hexOf(fill)) === S_HEX);
  check('Esc con la lupa abierta no cierra el popover', (await page.locator('.cp').count()) === 1);
  await page.keyboard.press('Escape');
  check('Un segundo Esc sí cierra el popover', (await page.locator('.cp').count()) === 0);
  await page.keyboard.press('Control+KeyZ');
  await tick();
  check('Y no dejó un paso de deshacer: Ctrl+Z deshace el anterior', (await hexOf(fill)) === fillBefore, await hexOf(fill));
  await page.keyboard.press('Control+Shift+KeyZ');

  // 3. Color real bajo los gizmos: T está seleccionada y su centro lleva el gizmo de traslación. T tiene alfa 50 %: el píxel
  // visible es #AA5500 sobre el blanco del artboard, #D4AA7F.
  const COMPOSITE = '#D4AA7F';
  await setHex(fill.locator('.swatch').first(), '#AA5500');
  await fill.locator('.swatch').first().click();
  await openLoupeAt({ x: c.x - 10, y: c.y - 10 });
  check('Bajo los gizmos de la selección la lupa ve el color real de la forma', await waitForLoupeHex(COMPOSITE), await loupeHex.textContent());
  // 3b. Fuera del artboard no hay color y un clic no coge nada.
  await page.mouse.move(c.x + 330, c.y);
  await waitForLoupeHex('sin color');
  check('Fuera del artboard la lupa dice "sin color"', (await loupeHex.textContent()) === 'sin color');
  await page.mouse.click(c.x + 330, c.y);
  check('Y un clic ahí no coge nada: la lupa sigue abierta y el Fill igual', (await loupe.count()) === 1 && (await hexOf(fill)) === '#AA5500');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // 4. Stroke sólido.
  await addPaint(page, 'stroke');
  const strokeResult = await pickWith(section('Stroke').locator('.swatch').first(), S);
  check('Stroke: el cuentagotas aplica el color', (await hexOf(section('Stroke'))) === S_HEX && strokeResult.seen && strokeResult.popoverOpen);
  await page.keyboard.press('Escape');

  // 5. Stops de degradado.
  await makeLinear(page, fill);
  const stop2 = optionsPopover(page).locator('.field-row', { hasText: 'Stop 2' });
  await pickWith(stop2.locator('.swatch'), S);
  check('Stop de degradado: el cuentagotas aplica el color', (await stop2.locator('.color-field__hex').textContent()) === S_HEX);
  await page.screenshot({ path: path.join(OUT, 'cuentagotas-4-stop.png') });
  await page.keyboard.press('Escape');
  await closeOptions(page);

  // 6. Fondo del artboard.
  await page.locator('.tree__row--artboard').first().click();
  const background = page.locator('.inspector .field-row', { hasText: 'Background' });
  await pickWith(background.locator('.swatch'), S);
  check('Fondo del artboard: el cuentagotas aplica el color', (await background.locator('.color-field__hex').textContent()) === S_HEX);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+KeyZ');
  await tick();

  // 7. Selección múltiple: dos rectángulos de relleno sólido (clic y Shift+clic).
  const POINT_B = { x: c.x + 150, y: c.y - 10 };
  const POINT_C = { x: c.x - 130, y: c.y + 160 };
  await drawRect([c.x + 100, c.y - 60], [c.x + 200, c.y + 40]);
  await drawRect([c.x - 170, c.y + 120], [c.x - 90, c.y + 200]);
  await page.keyboard.press('KeyV');
  await page.mouse.click(POINT_B.x, POINT_B.y);
  await shiftClick(POINT_C);
  await page.locator('.inspector[data-multi="2"]').waitFor();
  check('Hay 2 formas seleccionadas (Inspector multi)', (await page.locator('.inspector[data-multi="2"]').count()) === 1);
  const multiFill = section('Fill');
  const EMPTY = { x: c.x - 330, y: c.y - 300 };
  const fillOfShape = async (point) => {
    await page.mouse.click(EMPTY.x, EMPTY.y);
    await page.mouse.click(point.x, point.y);
    await page.locator('.tree__row--selected:not(.tree__row--artboard)').first().waitFor();
    await page.locator('.inspector:not([data-multi])').waitFor();
    return hexOf(section('Fill'));
  };
  const beforeB = await fillOfShape(POINT_B);
  const beforeC = await fillOfShape(POINT_C);
  await page.mouse.click(POINT_B.x, POINT_B.y);
  await shiftClick(POINT_C);
  await page.locator('.inspector[data-multi="2"]').waitFor();
  await pickWith(multiFill.locator('.swatch').first(), await sPoint());
  await page.screenshot({ path: path.join(OUT, 'cuentagotas-5-multiple.png') });
  await page.keyboard.press('Escape');
  const afterB = await fillOfShape(POINT_B);
  const afterC = await fillOfShape(POINT_C);
  check('Selección múltiple: el cuentagotas aplica el color a cada forma', afterB === S_HEX && afterC === S_HEX, `${beforeB}->${afterB}, ${beforeC}->${afterC}`);
  await page.mouse.click(POINT_B.x, POINT_B.y);
  await shiftClick(POINT_C);
  await page.locator('.inspector[data-multi="2"]').waitFor();
  await page.keyboard.press('Control+KeyZ');
  const undoneB = await fillOfShape(POINT_B);
  const undoneC = await fillOfShape(POINT_C);
  check('Selección múltiple: un solo Ctrl+Z lo deshace en las dos', undoneB === beforeB && undoneC === beforeC, `${undoneB}, ${undoneC}`);

  // 8. Animate: crea una key como editar el color a mano (el Stage cambia de tamaño: S se localiza desde el centro).
  await page.keyboard.press('Escape');
  await selectRowB();
  await setMode('animate');
  const addTl = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
  if (await addTl.count()) await addTl.click();
  const frameInput = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
  await frameInput.fill('20');
  await frameInput.press('Enter');
  const keysBefore = await keyCount();
  const animate = await pickWith(section('Fill').locator('.swatch').first(), await sPoint());
  const keysAfter = await keyCount();
  check('Animate: la lupa ve S aunque el Stage haya cambiado de tamaño', animate.seen);
  check('Animate: el cuentagotas crea una key de color en el playhead', keysAfter === keysBefore + 1, `keys ${keysBefore}->${keysAfter}`);
  await page.screenshot({ path: path.join(OUT, 'cuentagotas-6-animate.png') });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+KeyZ');
  await tick();
  check('Animate: un Ctrl+Z quita esa key', (await keyCount()) === keysBefore, `keys=${await keyCount()}`);
  await setMode('design');

  // 8b. Artboard translúcido: sobre el Stage la lupa da el color del documento sobre blanco, sin el tablero de cuadros.
  // #3060C0 al 50 % sobre blanco es #97AFDF en cualquier celda del tablero; sin fondo, el blanco. check-electron.mjs mide lo mismo.
  const TRANSLUCENT = '#97AFDF';
  await page.locator('.tree__row--artboard').first().click();
  await page.locator('.inspector .field-row', { hasText: 'Background' }).locator('.swatch').click();
  await page.locator('.cp__hex').fill('#3060C0');
  await page.locator('.cp__hex').press('Enter');
  await page.locator('.cp__fields .number-field input').last().fill('50');
  await page.locator('.cp__fields .number-field input').last().press('Enter');
  await page.keyboard.press('Escape');
  await page.locator('.tree__row:not(.tree__row--artboard)').first().click();
  await page.locator('.inspector:not([data-multi])').waitFor();
  const empty = async (dx) => {
    const a = await anchor();
    return { x: a.x + 60 + dx, y: a.y - 200 };
  };
  const sampleRow = async (expected) => {
    const seen = [];
    for (const dx of [0, 7, 13, 21, 28, 34, 41]) {
      await page.mouse.move((await empty(dx)).x, (await empty(dx)).y);
      await waitForLoupeHex(expected, 800);
      seen.push(await loupeHex.textContent());
    }
    return seen;
  };
  await section('Fill').locator('.swatch').first().click();
  await dropper.click();
  await loupe.waitFor();
  const translucentSeen = await sampleRow(TRANSLUCENT);
  check('Artboard translúcido (#3060C0 al 50 %): la misma lupa en todas las celdas del tablero', translucentSeen.every((hex) => hex === TRANSLUCENT), translucentSeen.join(' '));
  await page.screenshot({ path: path.join(OUT, 'cuentagotas-9-translucido.png') });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('.tree__row--artboard').first().click();
  await page.getByRole('button', { name: 'Quitar el fondo' }).click();
  await page.locator('.tree__row:not(.tree__row--artboard)').first().click();
  await page.locator('.inspector:not([data-multi])').waitFor();
  await section('Fill').locator('.swatch').first().click();
  await dropper.click();
  await loupe.waitFor();
  const removedSeen = await sampleRow('#FFFFFF');
  check('Sin fondo en el artboard: blanco en todas las celdas', removedSeen.every((hex) => hex === '#FFFFFF'), removedSeen.join(' '));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // 9. Botón nativo: solo donde existe EyeDropper (aquí se comprueba que se ofrece y que sin él desaparece; el selector real es del sistema).
  await selectRowB();
  await section('Fill').locator('.swatch').first().click();
  const hasNative = await page.evaluate(() => typeof window.EyeDropper === 'function');
  check('Con EyeDropper en el navegador se ofrece también el botón de pantalla completa', hasNative === ((await page.locator('.cp button[aria-label="Screen eyedropper"]').count()) === 1));
  await page.keyboard.press('Escape');
  await page.evaluate(() => delete window.EyeDropper);
  await section('Fill').locator('.swatch').first().click();
  check('Sin EyeDropper desaparece el botón nativo y la lupa sigue activa', (await page.locator('.cp button[aria-label="Screen eyedropper"]').count()) === 0 && (await dropper.isEnabled()));
  await page.screenshot({ path: path.join(OUT, 'cuentagotas-7-sin-nativo.png') });
  await page.close();
}

// ====================== DPR 2 con el Stage ampliado: precisión de píxel ======================
{
  const page = await openApp(2);
  const { tick, section, hexOf, dropper, loupe, loupeHex, anchor, drawRect, setHex, waitForLoupeHex, openLoupeAt } = tools(page);
  const a = await anchor();
  await page.keyboard.down('Control');
  await page.mouse.move(a.x, a.y);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -200);
  await page.keyboard.up('Control');
  await tick();
  const zoomText = await page.locator('.stage').innerText();
  const edge = { x: a.x - 40, y: a.y - 150 };
  await drawRect([a.x - 140, a.y - 200], [edge.x, edge.y]);
  await setHex(section('Fill').locator('.swatch').first(), S_HEX);
  await drawRect([a.x + 20, a.y + 20], [a.x + 120, a.y + 90]);
  await section('Fill').locator('.swatch').first().click();
  await dropper.click();
  await loupe.waitFor();
  await page.mouse.move(edge.x - 40, edge.y - 20);
  await page.mouse.move(edge.x - 3, edge.y - 40, { steps: 4 });
  check('DPR 2 y Stage ampliado: 3 px dentro del borde de S da el color de S', await waitForLoupeHex(S_HEX), `${await loupeHex.textContent()} (zoom: ${/\d+ ?%/.exec(zoomText)?.[0] ?? '?'})`);
  await page.mouse.move(edge.x + 3, edge.y - 40, { steps: 4 });
  check('DPR 2 y Stage ampliado: 3 px fuera del borde da el blanco del artboard', await waitForLoupeHex('#FFFFFF'), await loupeHex.textContent());
  await page.mouse.move(edge.x - 3, edge.y - 40, { steps: 4 });
  await waitForLoupeHex(S_HEX);
  await page.screenshot({ path: path.join(OUT, 'cuentagotas-8-dpr2.png') });
  await page.mouse.click(edge.x - 3, edge.y - 40);
  await loupe.waitFor({ state: 'detached' });
  check('DPR 2: el clic aplica el color de S', (await hexOf(section('Fill'))) === S_HEX);
  await page.close();
}

check('Sin errores de página', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `\n${failed} comprobaciones fallaron` : '\nTodo OK');
process.exit(failed ? 1 : 0);
