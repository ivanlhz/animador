// Fase rápida (F57 a F59...): lo probado por la interfaz en Chrome real.
//   A. Fondo transparente: el ojo del Inspector del artboard, el tablero de cuadros del Stage y el color recuperado.
//   B. Elastic en el editor de interpolación (F10) y su curva.
//   C. Presets nuevos aplicados desde el botón Presets.
// Uso: pnpm dev (en otra terminal) y después node scripts/check-fase-rapida.mjs
// Con otro puerto: $env:ANIMADOR_URL='http://127.0.0.1:5281/'. Capturas en evidence\ y código 1 si algo falla.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const APP_URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.resolve('evidence');
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};

/** Pixel RGBA del canvas del Stage en coordenadas de pantalla. */
const stagePixel = (x, y) =>
  page.evaluate(
    ([px, py]) => {
      const canvas = document.querySelector('.stage canvas');
      const rect = canvas.getBoundingClientRect();
      const scale = canvas.width / rect.width;
      return [...canvas.getContext('2d').getImageData(Math.round((px - rect.left) * scale), Math.round((py - rect.top) * scale), 1, 1).data];
    },
    [x, y],
  );

await page.goto(APP_URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('.stage canvas');
const box = await page.locator('.stage canvas').boundingBox();
const c = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };

// ---- A. Fondo transparente ----
const eye = page.locator('.inspector button[aria-label="Quitar el fondo"], .inspector button[aria-label="Poner el fondo"]');
check('A: el Inspector del artboard tiene el ojo del fondo', (await eye.count()) === 1);
const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 2);
const plain = [await stagePixel(c.x, c.y), await stagePixel(c.x + 8, c.y)];
check('A: con fondo opaco no hay tablero (dos celdas contiguas iguales)', same(plain[0], plain[1]), JSON.stringify(plain));
await eye.click();
const cells = [await stagePixel(c.x, c.y), await stagePixel(c.x + 8, c.y), await stagePixel(c.x + 16, c.y)];
const lights = cells.filter((p) => p[0] > 250).length;
const greys = cells.filter((p) => same(p, [201, 204, 209, 255])).length;
check('A: sin fondo el Stage pinta el tablero de cuadros (blanco y gris alternos)', !same(cells[0], cells[1]) && same(cells[0], cells[2]) && lights + greys === 3, JSON.stringify(cells));
await page.screenshot({ path: path.join(OUT, '57-fondo-transparente-tablero.png') });
check('A: el ojo cambia a "Poner el fondo" y el Inspector dice "Sin fondo"', (await page.locator('.inspector button[aria-label="Poner el fondo"]').count()) === 1 && (await page.locator('.inspector').textContent()).includes('Sin fondo'));
await eye.click();
const back = [await stagePixel(c.x, c.y), await stagePixel(c.x + 8, c.y)];
check('A: al ponerlo vuelve el color (blanco opaco, sin tablero)', same(back[0], [255, 255, 255, 255]) && same(back[1], [255, 255, 255, 255]), JSON.stringify(back));
const alpha = page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: /^Background$/ }) }).locator('.number-field input');
await alpha.fill('40');
await alpha.press('Enter');
const half = [await stagePixel(c.x, c.y), await stagePixel(c.x + 8, c.y)];
check('A: con alfa 40 % se ve el tablero a través del fondo', !same(half[0], half[1]), JSON.stringify(half));
await page.screenshot({ path: path.join(OUT, '57-fondo-semitransparente-tablero.png') });

// ---- B. Elastic en el editor de interpolación ----
await page.reload();
await page.waitForSelector('.stage canvas');
await page.keyboard.press('KeyR');
await page.mouse.move(c.x - 60, c.y - 60);
await page.mouse.down();
await page.mouse.move(c.x, c.y, { steps: 4 });
await page.mouse.up();
await page.keyboard.press('Tab');
const addTimeline = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
if (await addTimeline.count()) await addTimeline.click();
const current = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
const setX = async (frame, value) => {
  await current.fill(String(frame));
  await current.press('Enter');
  const input = page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: /^Position$/ }) }).locator('.number-field', { has: page.locator('span:text-is("X")') }).locator('input');
  await input.fill(String(value));
  await input.press('Enter');
};
await setX(0, 0);
await setX(30, 200);
await page.locator('.keyframe:not(.keyframe--summary)').first().click();
await page.keyboard.press('F10');
const pressed = await page.locator('.interpolation [aria-pressed="true"]').allTextContents();
check('B: F10 pone Elastic en la key seleccionada', pressed.includes('Elastic') && !pressed.includes('Cubic'), pressed.join(','));
check('B: el panel enseña la curva Elastic', (await page.locator('.interpolation svg[aria-label="Curva Elastic"] polyline').count()) === 1);
const points = await page.locator('.interpolation svg[aria-label="Curva Elastic"] polyline').getAttribute('points');
const ys = points.split(' ').map((p) => Number(p.split(',')[1]));
const steps = ys.slice(1).map((y, i) => y - ys[i]).filter((d) => Math.abs(d) > 1e-6);
const turns = steps.slice(1).filter((d, i) => d * steps[i] < 0).length;
check('B: la curva oscila (varios cambios de sentido) como un Elastic', turns >= 3, `${turns} cambios de sentido`);
const amplitudeInput = page.locator('.interpolation label[title^="Amplitude"] input');
await amplitudeInput.fill('1.6');
await amplitudeInput.press('Enter');
await page.locator('.interpolation').getByRole('button', { name: 'Ease In Out' }).click();
const keyTitle = await page.locator('.keyframe--selected:not(.keyframe--summary)').first().getAttribute('title');
check('B: la key lleva Elastic en su título y el modo Ease In Out está activo', keyTitle.includes('Elastic') && (await page.locator('.interpolation [aria-pressed="true"]').allTextContents()).includes('Ease In Out'), keyTitle);
await page.locator('.interpolation').scrollIntoViewIfNeeded();
await page.screenshot({ path: path.join(OUT, '58-elastic-editor-interpolacion.png') });

// ---- C. Presets nuevos desde el botón Presets ----
await page.reload();
await page.waitForSelector('.stage canvas');
await page.keyboard.press('KeyO');
await page.mouse.move(c.x - 50, c.y - 50);
await page.mouse.down();
await page.mouse.move(c.x + 50, c.y + 50, { steps: 4 });
await page.mouse.up();
await page.getByRole('button', { name: 'Presets', exact: true }).click();
const labels = await page.locator('.menu__list .menu__item').evaluateAll((items) => items.map((item) => item.firstChild.textContent.trim()));
const wanted = ['Slide In Left', 'Slide In Right', 'Slide In Top', 'Slide In Bottom', 'Zoom In', 'Bounce In', 'Drop In', 'Fade Out', 'Slide Out', 'Pop Out', 'Zoom Out', 'Wiggle', 'Heartbeat', 'Float', 'Tada', 'Jello'];
check('C: el menú Presets ofrece los 16 presets nuevos', wanted.every((label) => labels.includes(label)), `${labels.length} presets`);
const menuBox = await page.locator('.menu__list').boundingBox();
check('C: el menú cabe en la ventana (con scroll)', menuBox.y + menuBox.height <= 1000, `${Math.round(menuBox.y + menuBox.height)} px`);
await page.screenshot({ path: path.join(OUT, '59-presets-menu.png') });
for (const label of ['Bounce In', 'Heartbeat', 'Fade Out']) {
  if (!(await page.locator('.menu__list').count())) await page.getByRole('button', { name: 'Presets', exact: true }).click();
  await page.locator('.menu__list .menu__item', { hasText: label }).first().click();
  await page.waitForTimeout(100);
  const keys = await page.locator('.keyframe:not(.keyframe--summary)').count();
  check(`C: ${label} crea una animación con keys por la interfaz`, keys >= 2, `${keys} keys`);
}
const body = await page.locator('body').textContent();
check('C: las tres animaciones de preset existen en Animations', ['Bounce In', 'Heartbeat', 'Fade Out'].every((l) => body.includes(`${l} - `)));

// ---- D. Catálogo de fuentes: selector agrupado y carga perezosa ----
const catalogRequests = [];
page.on('request', (request) => {
  if (/\/fonts\/catalog\/[^?]+\.woff$/.test(request.url())) catalogRequests.push(new URL(request.url()).pathname.split('/').pop());
});
await page.reload();
await page.waitForSelector('.stage canvas');
check('D: el arranque no descarga ninguna fuente del catálogo', catalogRequests.length === 0, `${catalogRequests.length} peticiones`);
await page.keyboard.press('KeyT');
await page.mouse.click(c.x - 80, c.y - 40);
await page.keyboard.type('Hola Plimbi');
await page.keyboard.press('Escape');
const picker = page.locator('button[aria-label="Font"]');
await picker.waitFor();
check('D: el Inspector de texto tiene el selector de fuentes con Inter', (await picker.textContent()) === 'Inter');
check('D: con el selector cerrado seguimos sin peticiones al catálogo', catalogRequests.length === 0, `${catalogRequests.length}`);
await picker.click();
await page.locator('[role="listbox"]').waitFor();
await page.waitForFunction(() => document.fonts.check('16px "Pacifico"') && document.fonts.check('16px "Press Start 2P"'), null, { timeout: 15000 });
// Las 21 peticiones salen a la vez al abrir; esperar solo a dos fuentes dejaba la cuenta a medias en una máquina cargada.
await page.waitForFunction(() => document.fonts.size >= 21, null, { timeout: 15000 }).catch(() => {});
for (let i = 0; i < 50 && catalogRequests.length < 21; i++) await page.waitForTimeout(100);
const groupLabels = await page.locator('[role="listbox"] [role="group"]').evaluateAll((groups) => groups.map((g) => g.getAttribute('aria-label')));
check('D: el catálogo está agrupado por estilo', groupLabels.join(',') === 'Sans,Serif,Display,Redondeadas,Mono,Pixel', groupLabels.join(','));
const optionCount = await page.locator('[role="option"]').count();
check('D: ofrece Inter, Space Grotesk y las 21 del catálogo', optionCount === 23, `${optionCount} opciones`);
const previewOk = await page.locator('[role="option"]').evaluateAll((options) => options.every((o) => o.style.fontFamily.includes(o.textContent)));
check('D: cada nombre se pinta en su propia fuente', previewOk);
check('D: al abrir solo se bajan los Regular para la vista previa (una petición por familia, ninguna Bold)', catalogRequests.length === 21 && catalogRequests.every((f) => f.includes('-400-')), `${catalogRequests.length} peticiones`);
await page.screenshot({ path: path.join(OUT, '60-selector-fuentes-catalogo.png') });
const before = await page.evaluate(() => {
  const canvas = document.querySelector('.stage canvas');
  return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.reduce((sum, v, i) => (i % 4 === 3 ? sum : sum + v), 0);
});
await page.locator('[role="option"]', { hasText: /^Pacifico$/ }).click();
await page.waitForFunction(() => document.querySelector('button[aria-label="Font"]')?.textContent === 'Pacifico');
await page.waitForTimeout(300);
const after = await page.evaluate(() => {
  const canvas = document.querySelector('.stage canvas');
  return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.reduce((sum, v, i) => (i % 4 === 3 ? sum : sum + v), 0);
});
check('D: elegir Pacifico repinta el texto en el Stage con otra fuente', before !== after, `${before} -> ${after}`);
await page.screenshot({ path: path.join(OUT, '61-texto-pacifico.png') });
const weights = await page.locator('select[aria-label="Weight"] option').allTextContents();
check('D: Weight solo ofrece Regular para una fuente de un solo peso', weights.length === 1 && weights[0].startsWith('400'), weights.join(','));

check('Sin errores en la página', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `\n${failed} FALLO(S)` : '\nTodo OK');
process.exit(failed ? 1 : 0);
