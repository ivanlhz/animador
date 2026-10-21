// Doble clic en un grupo del Stage (F68): entra en el grupo y selecciona lo que hay bajo el puntero.
//   1. Grupo con tres hijos solapados: el doble clic real elige el hijo correcto en cada posición.
//   2. Grupos anidados: cada doble clic baja un nivel; un clic entre hermanos, el vacío y Esc suben.
//   3. Modo Animate: el doble clic baja igual que en Design.
// Uso: pnpm dev (en otra terminal) y después node scripts/check-doble-clic-grupo.mjs
// Con otro puerto: $env:ANIMADOR_URL='http://127.0.0.1:5281/'. Captura en evidence\ (ignorada) y código 1 si algo falla.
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

await page.goto(APP_URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('.stage canvas');
const box = await page.locator('.stage canvas').boundingBox();
let c = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
const at = (dx, dy) => [c.x + dx, c.y + dy];

const selected = async () => (await page.locator('.tree__row--selected:not(.tree__row--artboard) .tree__name').allTextContents()).map((t) => t.trim());
const row = (name) => page.locator('.tree__row', { has: page.locator('.tree__name', { hasText: new RegExp(`^${name}$`) }) });

/** Dibuja un rectángulo con R y un arrastre real, y lo renombra desde Hierarchy. */
async function draw(name, [x0, y0], [x1, y1]) {
  await page.keyboard.press('r');
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 3 });
  await page.mouse.move(x1, y1, { steps: 3 });
  await page.mouse.up();
  await page.locator('.tree__row--selected:not(.tree__row--artboard)').dblclick();
  await page.locator('.tree__name input').fill(name);
  await page.locator('.tree__name input').press('Enter');
}
async function groupRows(names, groupName) {
  await row(names[0]).click();
  for (const name of names.slice(1)) await row(name).click({ modifiers: ['Control'] });
  await page.keyboard.press('Control+g');
  await page.locator('.tree__row--selected:not(.tree__row--artboard)').dblclick();
  await page.locator('.tree__name input').fill(groupName);
  await page.locator('.tree__name input').press('Enter');
}

// Tres rectángulos de 160 px que se solapan: B encima de A, C encima de B (en pantalla, respecto al centro).
await draw('A', at(-200, -120), at(-40, 40));
await draw('B', at(-100, -60), at(60, 100));
await draw('C', at(0, -100), at(160, 60));
await draw('D', at(220, 80), at(320, 180));
await groupRows(['A', 'B', 'C'], 'G1');
check('Se creó G1 con tres hijos', (await selected()).join() === 'G1', (await selected()).join());

const empty = at(-300, 200);
const clickEmpty = async () => {
  await page.mouse.click(...empty);
};
const dbl = async (point) => {
  await page.mouse.dblclick(...point);
  return (await selected()).join();
};

// ---- 1. Un grupo con tres hijos solapados ----
const spots = [
  ['solo A', at(-170, -90), 'A'],
  ['A y B solapados (gana B, que está encima)', at(-70, 0), 'B'],
  ['solo B', at(-20, 80), 'B'],
  ['B y C solapados (gana C)', at(30, -30), 'C'],
  ['solo C', at(120, -80), 'C'],
];
for (const [label, point, expected] of spots) {
  await clickEmpty();
  await page.mouse.click(...point);
  const first = (await selected()).join();
  const got = await dbl(point);
  check(`1: un clic selecciona el grupo y el doble clic en "${label}" entra en ${expected}`, first === 'G1' && got === expected, `clic: ${first}, doble clic: ${got}`);
}
await clickEmpty();
check('1: un clic en el vacío deselecciona', (await selected()).length === 0);

// ---- 2. Grupos anidados: G2 = G1 + D ----
await groupRows(['G1', 'D'], 'G2');
check('Se creó G2 con G1 y D', (await selected()).join() === 'G2' && (await row('G1').count()) === 1);
await clickEmpty();
const pointA = at(-170, -90);
check('2: primer doble clic sobre A baja al grupo G1', (await dbl(pointA)) === 'G1');
check('2: segundo doble clic sobre A baja a A', (await dbl(pointA)) === 'A');
const pointC = at(120, -80);
await page.mouse.click(...pointC);
check('2: un clic en otro hermano del nivel (C) lo selecciona', (await selected()).join() === 'C');
await page.screenshot({ path: path.join(OUT, '62-doble-clic-grupo.png') });
await page.keyboard.press('Escape');
check('2: Esc sube de C a G1', (await selected()).join() === 'G1');
await page.keyboard.press('Escape');
check('2: Esc sube de G1 a G2', (await selected()).join() === 'G2');
await page.keyboard.press('Escape');
check('2: Esc en el primer nivel selecciona el artboard (sin capas seleccionadas)', (await selected()).length === 0 && (await page.locator('.tree__row--artboard.tree__row--selected').count()) === 1);
await clickEmpty();
await page.mouse.click(...pointC);
check('2: tras salir, un clic vuelve a seleccionar el grupo de primer nivel', (await selected()).join() === 'G2');
const pointD = at(270, 130);
await clickEmpty();
check('2: doble clic sobre D (hijo directo de G2) baja a D', (await dbl(pointD)) === 'D');
await clickEmpty();
await page.mouse.click(...pointC);
check('2: el marquee trabaja al nivel de la selección: con C dentro de G1 elige hermanos de C', await (async () => {
  await page.mouse.dblclick(...pointC); // G1
  await page.mouse.dblclick(...pointC); // C
  await page.mouse.move(...at(-260, -140));
  await page.mouse.down();
  await page.mouse.move(...at(-60, 120), { steps: 5 });
  await page.mouse.up();
  const names = (await selected()).sort().join();
  return names === 'A,B';
})(), (await selected()).join());

// ---- 3. Modo Animate ----
await clickEmpty();
await page.getByRole('button', { name: /^animate$/i }).click();
check('3: el modo cambió a Animate', (await page.getByRole('button', { name: /^animate$/i }).getAttribute('aria-pressed')) === 'true');
// Con el panel Timeline el lienzo es más bajo y el artboard se recentra: los puntos se recalculan desde el centro nuevo.
const animBox = await page.locator('.stage canvas').boundingBox();
c = { x: Math.round(animBox.x + animBox.width / 2), y: Math.round(animBox.y + animBox.height / 2) };
await page.mouse.click(...at(-300, 200));
const animC = at(120, -80);
check('3: en Animate, primer doble clic sobre C baja a G1', (await dbl(animC)) === 'G1');
const second = await dbl(animC);
check('3: en Animate, segundo doble clic sobre C baja a C', second === 'C', second);
await page.screenshot({ path: path.join(OUT, '63-doble-clic-grupo-animate.png') });
await page.getByRole('button', { name: /^design$/i }).click();

check('Sin errores en la página', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `\n${failed} FALLO(S)` : '\nTodo OK');
process.exit(failed ? 1 : 0);
