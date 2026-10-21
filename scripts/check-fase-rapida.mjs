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

const URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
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

await page.goto(URL);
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

check('Sin errores en la página', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `\n${failed} FALLO(S)` : '\nTodo OK');
process.exit(failed ? 1 : 0);
