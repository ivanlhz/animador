// Fills and Strokes del Inspector (F85 fase D), por la interfaz real en Chrome y sin simular nada.
//   La pluma dibuja un trazado abierto; con el «+» se añaden dos Stroke del mismo color de 48 y 36 de grosor. Trim Path en uno
//   (Stroke de 48), Dash en el otro (Stroke de 36, con dos parejas y los efectos reordenados), ojo, reordenar con el popover y con
//   Alt+flechas, eliminar con Supr, Ctrl+Z y rehacer, y las keys de color, grosor y efecto en Animate (con sus etiquetas del
//   Timeline). Un Fill nuevo: solo Trim, sin Dash ni cap/join. Medida: el estado del documento (el store del dev server) y,
//   donde el render lo pinta (grosor, ojo y Trim End sobre la banda exterior del trazo ancho), píxeles del Stage.
//   Al final, el render por pintura (fase C) en píxeles: Trim propio de cada Stroke, Dash visible (trazos y huecos, y una raya
//   continua sin él) y Apply transform apagado con la forma al 200 % (el trazo conserva su grosor).
// Las esperas son por estado (se sondea el store, el DOM o los píxeles); no hay pausas fijas.
// Uso: vite en un puerto libre (pnpm exec vite --port 5611 --strictPort) y node scripts/check-pinturas.mjs   (pnpm check:pinturas)
//   Otro puerto: $env:ANIMADOR_URL='http://127.0.0.1:5611/'. $env:HEADED='1' abre Chrome con ventana.
// Capturas en evidence\ (ignoradas) y código 1 si algo falla.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { addPaint, closeOptions, fillRow, openOptions, optionsPopover, strokeRow } from './lib/paint-ui.mjs';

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

try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(APP_URL);
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        localStorage.clear();
        const open = indexedDB.open('animador', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('autosave');
        open.onerror = () => resolve();
        open.onsuccess = () => {
          const clear = open.result.transaction('autosave', 'readwrite').objectStore('autosave').clear();
          clear.onsuccess = () => resolve();
          clear.onerror = () => resolve();
        };
      }),
  );
  await page.reload();
  await page.waitForSelector('.stage canvas');
  await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map((entry) => entry.name).reverse().find((name) => /\/src\/store\/useEditor\.ts/.test(name));
    window.__editor = (await import(url)).editorStore;
  });

  // ---------- ayudas ----------
  const read = (fn, arg) => page.evaluate(fn, arg);
  /** Sondea hasta que `get` cumple `ok` (5 s) y devuelve la última lectura. */
  async function until(get, ok = Boolean, timeout = 5000) {
    const start = Date.now();
    let value = await get();
    while (!ok(value) && Date.now() - start < timeout) {
      await page.waitForTimeout(40);
      value = await get();
    }
    return { ok: ok(value), value };
  }
  const near = (a, b, tolerance = 6) => a.length === b.length && a.every((c, i) => Math.abs(c - b[i]) <= tolerance);
  const RED = [225, 29, 72];
  const WHITE = [255, 255, 255];

  /** La forma de la pluma, leída del store: pinturas con sus efectos, y las pistas de su animación. */
  const doc = () =>
    read(() => {
      const editor = window.__editor;
      const shape = editor.artboard.children.find((node) => node.type === 'shape' && node.geometry.kind === 'path');
      const animation = editor.animation;
      return {
        paints: shape.paints.map((paint) => ({ id: paint.id, kind: paint.kind, name: paint.name, enabled: paint.enabled, width: paint.width, color: paint.paint.color, cap: paint.cap, join: paint.join, transform: paint.transformAffectsStroke, effects: paint.effects })),
        tracks: animation ? animation.tracks.filter((track) => track.nodeId === shape.id).map((track) => ({ property: track.property, values: track.keyframes.map((key) => [key.frame, key.value]) })) : [],
        past: editor.getState().history.past.length,
        mode: editor.getState().mode,
        frame: editor.getState().playheadFrame,
        zoom: editor.getState().viewport.zoom,
      };
    });
  const names = async () => (await doc()).paints.map((paint) => paint.name);
  const paintNamed = async (name) => (await doc()).paints.find((paint) => paint.name === name);
  const effectKinds = async (name) => (await paintNamed(name)).effects.map((effect) => effect.kind);
  const past = async () => (await doc()).past;
  const screenNames = () => page.$$eval('.inspector .paint-row', (rows) => rows.map((row) => row.getAttribute('aria-label')));
  const idOf = async (name) => (await doc()).paints.find((paint) => paint.name === name).id;
  const rowOf = (name) => page.locator(`.inspector .paint-row[aria-label="${name}"]`);
  const undo = () => page.keyboard.press('Control+KeyZ');
  const redo = () => page.keyboard.press('Control+Shift+KeyZ');
  const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const waitList = async (get, expected) => (await until(get, (value) => sameList(value, expected))).ok;
  const shot = async (name) => {
    await page.locator('.inspector .paint-list').scrollIntoViewIfNeeded().catch(() => {});
    await page.screenshot({ path: path.join(OUT, `f85-pinturas-${name}.png`) });
  };

  const box = await page.locator('.stage canvas').boundingBox();
  const c = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  const LINE_Y = c.y - 100;

  /** Color del Stage en un punto de la pantalla. */
  const pixel = (x, y) =>
    read(
      ([px, py]) => {
        const canvas = document.querySelector('.stage canvas');
        const rect = canvas.getBoundingClientRect();
        const data = canvas.getContext('2d').getImageData(Math.round((px - rect.left) * (canvas.width / rect.width)), Math.round((py - rect.top) * (canvas.height / rect.height)), 1, 1).data;
        return [data[0], data[1], data[2]];
      },
      [x, y],
    );
  /** La banda exterior del trazo de 48 (entre los bordes del de 36 y del de 48) a un cuarto o a tres cuartos de la línea. */
  const band = async (fraction) => {
    const { zoom } = await doc();
    // El Stage cambia de alto al pasar a Animate (aparece el Timeline): el ancla es el centro del canvas de ese momento.
    const now = await page.locator('.stage canvas').boundingBox();
    const center = { x: Math.round(now.x + now.width / 2), y: Math.round(now.y + now.height / 2) };
    return [center.x - 150 + 300 * fraction, Math.round(center.y - 100 + 21 * zoom)];
  };
  const bandIs = async (fraction, expected) => {
    const [x, y] = await band(fraction);
    const result = await until(() => pixel(x, y), (value) => near(value, expected));
    return { ok: result.ok, detail: `(${x},${y}) = ${result.value} esperado ${expected}` };
  };
  const setWidth = async (name, value) => {
    const input = rowOf(name).locator('.paint-row__width input');
    await input.fill(String(value));
    await input.press('Enter');
  };
  const setHex = async (name, hex) => {
    const input = rowOf(name).locator('.paint-row__hex');
    await input.fill(hex);
    await input.press('Enter');
  };
  const effectCard = (index) => optionsPopover(page).locator('.effect-card').nth(index);
  const effectInput = (card, label) => card.getByRole('spinbutton', { name: label });
  const addEffect = (kind) => optionsPopover(page).locator('.paint-effects__head').getByRole('button', { name: kind, exact: false }).click();
  const setMode = async (mode) => {
    await page.keyboard.press('Tab');
    await until(() => read(() => window.__editor.getState().mode), (value) => value === mode);
  };

  // ====================== 1. La pluma dibuja un trazado ======================
  await page.keyboard.press('p');
  await until(() => read(() => window.__editor.getState().tool), (tool) => tool === 'pen');
  await page.mouse.click(c.x - 150, LINE_Y);
  await page.mouse.click(c.x + 150, LINE_Y);
  await page.keyboard.press('Enter');
  const drawn = await until(() => read(() => window.__editor.artboard.children.some((node) => node.type === 'shape' && node.geometry.kind === 'path')));
  await page.keyboard.press('KeyV');
  await strokeRow(page).waitFor();
  const first = await doc();
  check('La pluma deja un trazado abierto con un solo Stroke', drawn.ok && first.paints.length === 1 && first.paints[0].kind === 'stroke', JSON.stringify(first.paints.map((paint) => [paint.kind, paint.name])));
  const titles = await page.$$eval('.inspector h3', (nodes) => nodes.map((node) => node.textContent.trim()));
  check('El Inspector enseña Fills and Strokes y ya no las secciones Fill, Stroke ni Trim Path', titles.includes('Fills and Strokes') && !titles.some((title) => /^(Fill|Stroke|Trim Path)$/.test(title)), titles.join(' | '));
  await shot('1-pluma');

  // ====================== 2. Dos Stroke del mismo color: 48 y 36 ======================
  const before2 = await past();
  await addPaint(page, 'stroke');
  await setWidth('Stroke 2', 48);
  await setHex('Stroke 2', '#E11D48');
  await addPaint(page, 'stroke');
  await setWidth('Stroke 3', 36);
  await setHex('Stroke 3', '#E11D48');
  const two = await until(doc, (state) => state.paints.length === 3 && state.paints[1].width === 48 && state.paints[2].width === 36 && state.paints.slice(1).every((paint) => near(paint.color.slice(0, 3).map((v) => Math.round(v * 255)), RED, 1)));
  check('Dos Stroke nuevos de 48 y 36 del mismo color, detrás el de la pluma', two.ok, JSON.stringify(two.value.paints.map((paint) => [paint.name, paint.width])));
  check('La lista muestra arriba el que se pinta delante: Stroke 3, Stroke 2, Stroke', await waitList(screenNames, ['Stroke 3', 'Stroke 2', 'Stroke']), (await screenNames()).join(', '));
  check('Cada gesto es un paso de deshacer: dos altas, dos grosores y dos HEX = 6 pasos', (await past()) - before2 === 6, String((await past()) - before2));
  const first2 = await bandIs(0.25, RED);
  check('El Stage pinta el de 48: la banda exterior es roja', first2.ok, first2.detail);
  await shot('2-dos-strokes');

  // ====================== 3. Trim en el de 48 ======================
  await openOptions(page, rowOf('Stroke 2'));
  const popoverBox = await optionsPopover(page).boundingBox();
  check('El popover se llama Stroke Options y cabe en la ventana', (await optionsPopover(page).getAttribute('aria-label')) === 'Stroke Options' && popoverBox.x >= 0 && popoverBox.y >= 0 && popoverBox.x + popoverBox.width <= 1600 && popoverBox.y + popoverBox.height <= 1000, JSON.stringify(popoverBox));
  const addButtons = await optionsPopover(page).locator('.paint-effects__head button').allTextContents();
  check('Un Stroke ofrece Trim y Dash', addButtons.map((text) => text.trim()).join() === 'Trim,Dash', addButtons.join());
  const capJoin = ['Cap Butt', 'Cap Round', 'Cap Square', 'Join Round', 'Join Bevel', 'Join Miter'];
  const iconCounts = await Promise.all(capJoin.map((name) => optionsPopover(page).getByRole('button', { name, exact: true }).count()));
  check('El popover tiene Name, Apply transform, tres iconos de cap y tres de join', iconCounts.every((n) => n === 1) && (await optionsPopover(page).getByRole('switch', { name: 'Apply transform' }).count()) === 1 && (await optionsPopover(page).getByRole('textbox', { name: 'Name' }).count()) === 1);
  await optionsPopover(page).getByRole('button', { name: 'Cap Square', exact: true }).click();
  await optionsPopover(page).getByRole('button', { name: 'Join Miter', exact: true }).click();
  await optionsPopover(page).getByRole('switch', { name: 'Apply transform' }).uncheck();
  const caps = await until(doc, (state) => state.paints[1].cap === 'square' && state.paints[1].join === 'miter' && state.paints[1].transform === false);
  check('Cap, join y Apply transform se escriben en la pintura', caps.ok, JSON.stringify(caps.value.paints[1]));
  await optionsPopover(page).getByRole('switch', { name: 'Apply transform' }).check();
  const beforeTrim = await past();
  await addEffect('Trim');
  const card = effectCard(0);
  await card.waitFor();
  check('Añadir el Trim Path es un paso de deshacer y queda un solo efecto', (await past()) - beforeTrim === 1 && sameList(await effectKinds('Stroke 2'), ['trim']));
  await effectInput(card, 'Trim End').fill('50');
  await effectInput(card, 'Trim End').press('Enter');
  await card.getByRole('button', { name: 'Synced' }).click();
  await card.getByRole('button', { name: 'Sequential' }).click();
  const trim = await until(doc, (state) => state.paints[1].effects[0]?.end === 0.5 && state.paints[1].effects[0]?.mode === 'sequential');
  check('Trim: End 50 % (0,5 en el modelo) y modo Sequential en el Stroke de 48', trim.ok, JSON.stringify(trim.value.paints[1].effects));
  check('Solo ese Stroke tiene Trim', sameList(await effectKinds('Stroke 3'), []) && sameList(await effectKinds('Stroke'), []));
  await shot('3-trim');
  await closeOptions(page);
  const trimLeft = await bandIs(0.25, RED);
  const trimRight = await bandIs(0.75, WHITE);
  check('En el Stage, con Trim End 50 % la banda del trazo ancho queda a la izquierda y se va a la derecha', trimLeft.ok && trimRight.ok, `${trimLeft.detail}; ${trimRight.detail}`);

  // ====================== 4. Dash en el de 36, con efectos apilados ======================
  await openOptions(page, rowOf('Stroke 3'));
  await addEffect('Dash');
  await addEffect('Trim');
  check('Dash y Trim se apilan en el orden en que se añaden', await waitList(() => effectKinds('Stroke 3'), ['dash', 'trim']));
  await optionsPopover(page).getByRole('button', { name: 'Subir efecto 2' }).click();
  check('Subir el Trim cambia el orden de los efectos', await waitList(() => effectKinds('Stroke 3'), ['trim', 'dash']));
  await optionsPopover(page).getByRole('button', { name: 'Quitar efecto 1' }).click();
  check('Quitar el Trim deja solo el Dash', await waitList(() => effectKinds('Stroke 3'), ['dash']));
  const dash = effectCard(0);
  await effectInput(dash, 'Dash 1').fill('12');
  await effectInput(dash, 'Dash 1').press('Enter');
  await effectInput(dash, 'Gap 1').fill('6');
  await effectInput(dash, 'Gap 1').press('Enter');
  await dash.getByRole('button', { name: /Tramo/ }).click();
  await effectInput(dash, 'Dash 2').fill('3');
  await effectInput(dash, 'Dash 2').press('Enter');
  await dash.getByRole('button', { name: 'Dash 2: px' }).click();
  await effectInput(dash, 'Dash 2').fill('25');
  await effectInput(dash, 'Dash 2').press('Enter');
  await dash.getByRole('button', { name: 'Dash offset: px' }).click();
  await effectInput(dash, 'Dash offset').fill('10');
  await effectInput(dash, 'Dash offset').press('Enter');
  const dashed = await until(doc, (state) => {
    const effect = state.paints[2].effects[0];
    return effect?.dashes.length === 4 && effect.dashes[0].length === 12 && effect.dashes[1].length === 6 && effect.dashes[2].isPercentage && Math.abs(effect.dashes[2].length - 0.25) < 1e-9 && effect.offsetIsPercentage && Math.abs(effect.offset - 0.1) < 1e-9;
  });
  check('Dash con dos parejas: 12 px y hueco 6, y 25 % (0,25 en el modelo) con offset 10 % (0,1)', dashed.ok, JSON.stringify(dashed.value.paints[2].effects));
  await shot('4-dash');
  await dash.getByRole('button', { name: 'Quitar tramo 2' }).click();
  check('Quitar una pareja deja el patrón de una sola pareja', (await until(doc, (state) => state.paints[2].effects[0].dashes.length === 2)).ok);
  check('Solo el Stroke de 36 tiene Dash y el de 48 sigue con su Trim', sameList(await effectKinds('Stroke 3'), ['dash']) && sameList(await effectKinds('Stroke 2'), ['trim']));
  await page.keyboard.press('Escape');
  check('Esc cierra el popover', (await until(() => optionsPopover(page).count(), (n) => n === 0)).ok);

  // ====================== 5. Ojo ======================
  const beforeEye = await past();
  await rowOf('Stroke 2').getByRole('button', { name: 'Visible Stroke 2' }).click();
  check('El ojo apaga el Stroke de 48 en un paso de deshacer', (await until(doc, (state) => !state.paints[1].enabled)).ok && (await past()) - beforeEye === 1);
  const eyeOff = await bandIs(0.25, WHITE);
  check('Con el ojo apagado la banda exterior desaparece (queda el de 36)', eyeOff.ok, eyeOff.detail);
  await rowOf('Stroke 2').getByRole('button', { name: 'Visible Stroke 2' }).click();
  const eyeOn = await bandIs(0.25, RED);
  check('Y al encenderlo vuelve', (await doc()).paints[1].enabled && eyeOn.ok, eyeOn.detail);

  // ====================== 6. Reordenar ======================
  await openOptions(page, rowOf('Stroke 2'));
  await optionsPopover(page).getByRole('button', { name: 'Subir', exact: true }).last().click();
  check('Subir pone el de 48 por delante: Stroke 2, Stroke 3, Stroke (y en el modelo va el último)', (await waitList(screenNames, ['Stroke 2', 'Stroke 3', 'Stroke'])) && sameList(await names(), ['Stroke', 'Stroke 3', 'Stroke 2']), (await screenNames()).join(', '));
  await closeOptions(page);
  await undo();
  check('Ctrl+Z devuelve el orden anterior', await waitList(screenNames, ['Stroke 3', 'Stroke 2', 'Stroke']));
  await redo();
  check('Rehacer lo vuelve a subir', await waitList(screenNames, ['Stroke 2', 'Stroke 3', 'Stroke']));
  await rowOf('Stroke 2').focus();
  await page.keyboard.press('Alt+ArrowDown');
  check('Alt+flecha abajo con la fila enfocada la baja', await waitList(screenNames, ['Stroke 3', 'Stroke 2', 'Stroke']));
  await rowOf('Stroke 2').focus();
  await page.keyboard.press('Alt+ArrowUp');
  await page.keyboard.press('Alt+ArrowUp').catch(() => {});
  check('Alt+flecha arriba la sube y no pasa del extremo', await waitList(screenNames, ['Stroke 2', 'Stroke 3', 'Stroke']));
  await undo();
  await undo();
  await undo();
  await waitList(screenNames, ['Stroke 3', 'Stroke 2', 'Stroke']);

  // ====================== 7. Eliminar con Supr ======================
  const stageSelected = await read(() => window.__editor.getState().selection.length);
  await rowOf('Stroke 3').focus();
  await page.keyboard.press('Delete');
  check('Supr con la fila enfocada elimina el Stroke de 36 y no la capa', (await waitList(names, ['Stroke', 'Stroke 2'])) && (await read(() => window.__editor.artboard.children.length)) === 1 && stageSelected === 1, (await names()).join(', '));
  const afterDelete = await bandIs(0.25, RED);
  check('El de 48 sigue pintado', afterDelete.ok, afterDelete.detail);
  await undo();
  check('Ctrl+Z devuelve el Stroke eliminado con su Dash', (await waitList(names, ['Stroke', 'Stroke 2', 'Stroke 3'])) && sameList(await effectKinds('Stroke 3'), ['dash']));
  await redo();
  check('Rehacer lo vuelve a eliminar', await waitList(names, ['Stroke', 'Stroke 2']));
  await undo();
  await waitList(names, ['Stroke', 'Stroke 2', 'Stroke 3']);

  // ====================== 8. Animate: keys en color, grosor y efecto ======================
  await setMode('animate');
  const addTimeline = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
  if (await addTimeline.count()) await addTimeline.click();
  await until(() => read(() => window.__editor.animation !== null));
  const frameInput = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
  const goTo = async (frame) => {
    await frameInput.fill(String(frame));
    await frameInput.press('Enter');
    await until(() => read(() => window.__editor.getState().playheadFrame), (value) => value === frame);
  };
  const timelineLabels = () => page.$$eval('.timeline__row-label--property', (nodes) => nodes.map((node) => node.textContent.trim()));
  await goTo(0);
  await rowOf('Stroke 2').getByRole('button', { name: 'Key Stroke 2 width' }).click();
  await rowOf('Stroke 2').getByRole('button', { name: 'Key Stroke 2 color' }).click();
  await goTo(20);
  await setWidth('Stroke 2', 20);
  const keyed = await until(doc, (state) => state.tracks.some((track) => track.property.endsWith(':width') && track.values.length === 2));
  const widthTrack = keyed.value.tracks.find((track) => track.property.endsWith(':width'));
  check('El grosor tiene su propia pista: key 48 en el frame 0 y key 20 en el 20', sameList(widthTrack?.values, [[0, 48], [20, 20]]) && widthTrack.property === `paint:${await idOf('Stroke 2')}:width`, JSON.stringify(widthTrack));
  check('Y el valor de diseño no cambia (sigue en 48)', (await paintNamed('Stroke 2')).width === 48);
  const animatedOff = await bandIs(0.25, WHITE);
  check('En el frame 20 el trazo de 20 deja de verse bajo el de 36', animatedOff.ok, animatedOff.detail);
  await goTo(0);
  const animatedOn = await bandIs(0.25, RED);
  check('En el frame 0 vuelve el de 48', animatedOn.ok, animatedOn.detail);
  const colorProperty = `paint:${await idOf('Stroke 2')}:color`;
  check('El color también tiene su pista (key en el frame 0)', (await doc()).tracks.some((track) => track.property === colorProperty && track.values.length === 1));
  await rowOf('Stroke 2').getByRole('button', { name: 'Key Stroke 2 width' }).click();
  check('Pulsar el rombo sobre una key la quita', (await until(doc, (state) => state.tracks.find((track) => track.property.endsWith(':width'))?.values.length === 1)).ok);
  await undo();
  await until(doc, (state) => state.tracks.find((track) => track.property.endsWith(':width'))?.values.length === 2);

  await openOptions(page, rowOf('Stroke 2'));
  await addEffect('Trim');
  const secondTrim = effectCard(1);
  await secondTrim.waitFor();
  await goTo(10);
  await effectInput(secondTrim, 'Trim End').fill('40');
  await effectInput(secondTrim, 'Trim End').press('Enter');
  await effectCard(0).getByRole('button', { name: 'Key Trim Start' }).click();
  await closeOptions(page);
  const trimTracks = await until(doc, (state) => state.tracks.filter((track) => /:trim(End|Start)$/.test(track.property)).length === 2);
  const ids = (await paintNamed('Stroke 2')).effects.map((effect) => effect.id);
  const trimProps = trimTracks.value.tracks.map((track) => track.property);
  check('Cada Trim tiene sus propias pistas: Start del primero y End del segundo', trimProps.includes(`paint:${await idOf('Stroke 2')}:${ids[0]}:trimStart`) && trimProps.includes(`paint:${await idOf('Stroke 2')}:${ids[1]}:trimEnd`), trimProps.join(', '));
  const labels = await until(timelineLabels, (list) => list.includes('Stroke 2 · Trim 2 End') && list.includes('Stroke 2 · Trim 1 Start'));
  check('El Timeline distingue los dos Trim del mismo Stroke ("Stroke 2 · Trim 2 End")', labels.ok, labels.value.join(' | '));
  check('Y nombra el grosor y el color ("Stroke 2 · Width", "Stroke 2 · Color")', labels.value.includes('Stroke 2 · Width') && labels.value.includes('Stroke 2 · Color'), labels.value.join(' | '));
  await shot('5-animate');
  await rowOf('Stroke 2').focus();
  await page.keyboard.press('Delete');
  const pruned = await until(doc, (state) => state.paints.length === 2 && state.tracks.length === 0);
  check('Eliminar un Stroke en Animate quita todas sus pistas del Timeline', pruned.ok && (await timelineLabels()).length === 0, JSON.stringify(pruned.value.tracks));
  await undo();
  const restored = await until(doc, (state) => state.paints.length === 3 && state.tracks.length === 4);
  check('Y Ctrl+Z las devuelve con el Stroke', restored.ok, `${restored.value.paints.length} pinturas, ${restored.value.tracks.length} pistas`);
  await setMode('design');

  // ====================== 9. Un Fill: Trim sí, Dash y cap/join no ======================
  await page.mouse.click(c.x - 300, c.y + 200);
  await page.keyboard.press('KeyR');
  await page.mouse.move(c.x - 100, c.y + 60);
  await page.mouse.down();
  await page.mouse.move(c.x + 60, c.y + 160, { steps: 6 });
  await page.mouse.up();
  await fillRow(page).waitFor();
  check('Una forma nueva solo tiene un Fill sólido', (await page.locator('.inspector .paint-row').count()) === 1 && (await page.locator('.inspector .paint-row[data-paint-kind="stroke"]').count()) === 0);
  check('El Fill no tiene grosor en su fila', (await fillRow(page).locator('.paint-row__width').count()) === 0);
  await openOptions(page, fillRow(page));
  const fillAdds = await optionsPopover(page).locator('.paint-effects__head button').allTextContents();
  check('Fill Options ofrece Name y Trim, sin Dash ni cap, join ni Apply transform', (await optionsPopover(page).getAttribute('aria-label')) === 'Fill Options' && fillAdds.map((text) => text.trim()).join() === 'Trim' && (await optionsPopover(page).getByRole('button', { name: 'Cap Round', exact: true }).count()) === 0 && (await optionsPopover(page).getByRole('switch').count()) === 0, fillAdds.join());
  await shot('6-fill-options');
  await addEffect('Trim');
  check('El Fill admite Trim Path', (await until(() => read(() => window.__editor.artboard.children.at(-1).paints[0].effects.map((effect) => effect.kind)), (kinds) => kinds.join() === 'trim')).ok);
  await closeOptions(page);

  // ====================== 10. Tamaños: filas de 48 px, 15 px y nada desborda ======================
  await page.locator('.tree__row:not(.tree__row--artboard)').nth(1).click();
  await strokeRow(page).waitFor();
  const layout = await read(() => {
    const inspector = document.querySelector('.inspector');
    const rows = [...document.querySelectorAll('.inspector .paint-row')];
    const panel = inspector.getBoundingClientRect();
    return {
      heights: rows.map((row) => Math.round(row.getBoundingClientRect().height)),
      fonts: rows.flatMap((row) => [...row.querySelectorAll('.paint-row__hex, .paint-row__caption, .paint-row__width input')].map((el) => getComputedStyle(el).fontSize)),
      overflow: rows.some((row) => row.scrollWidth > row.clientWidth || [...row.children].some((child) => child.getBoundingClientRect().right > panel.right + 0.5)) || inspector.scrollWidth > inspector.clientWidth,
      panelWidth: Math.round(panel.width),
    };
  });
  check('Filas de 48 px como mínimo, letra de 14 a 15 px y sin desbordar el panel', layout.heights.every((h) => h >= 48) && layout.fonts.every((f) => ['14px', '15px'].includes(f)) && !layout.overflow, JSON.stringify(layout));
  await shot('7-lista');

  // ====================== 11. Píxeles del render por pintura (fase C): Trim propio, Dash y Apply transform ======================
  const isRed = (px) => Math.abs(px[0] - RED[0]) < 30 && Math.abs(px[1] - RED[1]) < 45 && Math.abs(px[2] - RED[2]) < 45;
  /** Rojo (true) o no (false) en cada píxel de la recta de (x0, y0) a (x1, y1), horizontal o vertical. */
  const scan = (x0, y0, x1, y1) =>
    read(
      ([ax, ay, bx, by]) => {
        const canvas = document.querySelector('.stage canvas');
        const rect = canvas.getBoundingClientRect();
        const ctx = canvas.getContext('2d');
        const kx = canvas.width / rect.width;
        const ky = canvas.height / rect.height;
        const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1);
        const out = [];
        for (let i = 0; i <= steps; i++) {
          const x = Math.round(ax + ((bx - ax) * i) / steps);
          const y = Math.round(ay + ((by - ay) * i) / steps);
          out.push(Array.from(ctx.getImageData(Math.round((x - rect.left) * kx), Math.round((y - rect.top) * ky), 1, 1).data.slice(0, 3)));
        }
        return out;
      },
      [x0, y0, x1, y1],
    );
  const redScan = async (...line) => (await scan(...line)).map(isRed);
  const runs = (mask) => mask.reduce((n, on, i) => n + (on && !mask[i - 1] ? 1 : 0), 0);
  const zoomNow = async () => (await doc()).zoom;
  const drawPen = async (y) => {
    await page.keyboard.press('p');
    await until(() => read(() => window.__editor.getState().tool), (tool) => tool === 'pen');
    await page.mouse.click(c.x - 150, y);
    await page.mouse.click(c.x + 150, y);
    await page.keyboard.press('Enter');
    await page.keyboard.press('KeyV');
    await strokeRow(page).waitFor();
  };
  /** Mide sin selección (el gizmo y las líneas de selección tapan píxeles del trazo) y vuelve a seleccionar la última capa. */
  const deselected = async (get, ok) => {
    await page.keyboard.press('Escape');
    await until(() => read(() => window.__editor.getState().selection.length), (n) => n === 0);
    const result = await until(get, ok);
    await page.locator('.tree__row:not(.tree__row--artboard)').first().click();
    await strokeRow(page).waitFor();
    return result;
  };
  const Y2 = c.y + 200;
  const Y3 = c.y + 290;

  // Un trazado con dos Stroke rojos: X (30, Trim End 50 %) y D (20, topes planos, Dash 10 y hueco 10), sobre el de la pluma.
  await drawPen(Y2);
  await addPaint(page, 'stroke');
  await setWidth('Stroke 2', 30);
  await setHex('Stroke 2', '#E11D48');
  await openOptions(page, rowOf('Stroke 2'));
  await addEffect('Trim');
  await effectInput(effectCard(0), 'Trim End').fill('50');
  await effectInput(effectCard(0), 'Trim End').press('Enter');
  await closeOptions(page);
  await addPaint(page, 'stroke');
  await setWidth('Stroke 3', 20);
  await setHex('Stroke 3', '#E11D48');
  await openOptions(page, rowOf('Stroke 3'));
  await optionsPopover(page).getByRole('button', { name: 'Cap Butt', exact: true }).click();
  await addEffect('Dash');
  await effectInput(effectCard(0), 'Dash 1').fill('10');
  await effectInput(effectCard(0), 'Dash 1').press('Enter');
  await effectInput(effectCard(0), 'Gap 1').fill('10');
  await effectInput(effectCard(0), 'Gap 1').press('Enter');
  await closeOptions(page);
  const z = await zoomNow();
  const xAt = (fraction) => Math.round(c.x - 150 + 300 * fraction);
  // El Trim es de X y no de D: a un cuarto la banda de X (a 12 unidades) es roja, a tres cuartos no, y D sigue pintado a tres cuartos.
  const bandY = Math.round(Y2 - 12 * z);
  const dashY = Math.round(Y2 + 6 * z);
  const trimOwn = await until(async () => [(await redScan(xAt(0.25), bandY, xAt(0.25), bandY))[0], (await redScan(xAt(0.75), bandY, xAt(0.75), bandY))[0], runs(await redScan(xAt(0.6), dashY, xAt(0.95), dashY))], (v) => v[0] === true && v[1] === false && v[2] >= 3);
  check('Trim por pintura: el de X recorta solo a X; D, sin Trim, sigue pintado donde X ya no está', trimOwn.ok, JSON.stringify(trimOwn.value));
  const dashMask = await redScan(xAt(0.6), dashY, xAt(0.95), dashY);
  const onShare = dashMask.filter(Boolean).length / dashMask.length;
  check('Dash visible: trazos y huecos alternados a lo largo del trazado (50 % pintado, periodo de 20 unidades)', runs(dashMask) >= 3 && onShare > 0.35 && onShare < 0.65, `${runs(dashMask)} trazos, ${(onShare * 100).toFixed(0)} % pintado`);
  await shot('8-dash-pixeles');
  await openOptions(page, rowOf('Stroke 3'));
  await optionsPopover(page).getByRole('button', { name: 'Quitar efecto 1' }).click();
  await closeOptions(page);
  const solid = await deselected(async () => {
    const mask = await redScan(xAt(0.6), dashY, xAt(0.95), dashY);
    return mask.filter(Boolean).length / mask.length;
  }, (share) => share > 0.9);
  check('Sin el Dash el mismo tramo es una raya continua', solid.ok, `${(solid.value * 100).toFixed(0)} % pintado`);
  await undo();
  const dashedAgain = await until(async () => runs(await redScan(xAt(0.6), dashY, xAt(0.95), dashY)), (n) => n >= 3);
  check('Ctrl+Z devuelve el Dash', dashedAgain.ok, `${dashedAgain.value} trazos`);

  // Apply transform: un trazado de 20 de grosor escalado al 200 %.
  await drawPen(Y3);
  await setWidth('Stroke', 20);
  await setHex('Stroke', '#E11D48');
  const thickness = async () => (await redScan(c.x - 100, Y3 - 60, c.x - 100, Y3 + 60)).filter(Boolean).length;
  const near2 = (value, expected) => Math.abs(value - expected) <= 3;
  const plain = await deselected(thickness, (n) => near2(n, 20 * z));
  check('Sin escalar el trazo mide 20 unidades en el Stage', plain.ok, `${plain.value} px, esperado ${(20 * z).toFixed(1)}`);
  const scaleField = (axis) => page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: /^Scale$/ }) }).locator('.number-field', { has: page.locator(`span:text-is("${axis}")`) }).locator('input');
  for (const axis of ['X', 'Y']) {
    await scaleField(axis).fill('200');
    await scaleField(axis).press('Enter');
  }
  const scaled = await deselected(thickness, (n) => near2(n, 40 * z));
  check('Con Apply transform (lo normal) el trazo se escala con la forma: 40 unidades', scaled.ok, `${scaled.value} px, esperado ${(40 * z).toFixed(1)}`);
  await openOptions(page, rowOf('Stroke'));
  await optionsPopover(page).getByRole('switch', { name: 'Apply transform' }).uncheck();
  await closeOptions(page);
  const unscaled = await deselected(thickness, (n) => near2(n, 20 * z));
  check('Con Apply transform apagado la forma sigue al 200 % y el trazo conserva sus 20 unidades', unscaled.ok, `${unscaled.value} px, esperado ${(20 * z).toFixed(1)}`);
  await shot('9-apply-transform');

  check('Sin errores de página', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
}
console.log(`\n${total - failed} OK, ${failed} FALLO`);
process.exit(failed ? 1 : 0);
