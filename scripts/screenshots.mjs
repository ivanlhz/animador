// Recorrido real en Chrome: dibujar, aplicar un preset, ver el timeline,
// exportar el Lottie y reproducirlo con lottie-web. Guarda capturas en evidence/.
// Uso: pnpm dev (en otra terminal) y después pnpm screenshots
import { chromium } from 'playwright-core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.resolve('evidence');
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].filter(Boolean);

const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) throw new Error('No se encuentra Chrome: define CHROME_PATH');

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
const errors = [];
const failures = [];
/** Aserción del recorrido: si falla, el script termina con código 1. */
const assert = (name, ok, detail = '') => {
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures.push(`${name}${detail ? ` (${detail})` : ''}`);
};
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (message) => message.type() === 'error' && errors.push(`console: ${message.text()}`));

/**
 * Al cambiar de modo aparece o desaparece el Timeline y el Stage cambia de tamaño;
 * el editor recoloca la vista en el siguiente frame. Hay que esperar a que el
 * canvas deje de cambiar y a que se pinte antes de hacer clic por coordenadas.
 */
const waitForStableStage = async () => {
  let previous = null;
  for (let i = 0; i < 50; i++) {
    const current = JSON.stringify(await page.locator('.stage canvas').boundingBox());
    if (current === previous) break;
    previous = current;
    await page.waitForTimeout(50);
  }
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
};

const shot = async (name) => {
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log(`captura ${name}.png`);
};

await page.goto(URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('canvas');
await page.waitForTimeout(300);
await shot('01-design-vacio');

const canvas = page.locator('.stage canvas');
const box = await canvas.boundingBox();
const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

// R + arrastrar: rectángulo
await page.keyboard.press('KeyR');
await page.mouse.move(center.x - 80, center.y - 60);
await page.mouse.down();
await page.mouse.move(center.x + 20, center.y + 10, { steps: 6 });
await page.mouse.move(center.x + 80, center.y + 60, { steps: 6 });
await page.mouse.up();
await page.waitForTimeout(150);
await shot('02-rectangulo-dibujado');
assert('R + arrastrar crea un rectángulo', (await page.locator('.tree__row', { hasText: 'Rectangle' }).count()) === 1);

// Presets > Pop sobre la capa seleccionada
await page.getByRole('button', { name: 'Presets' }).click();
await page.locator('.menu__item', { hasText: 'Pop' }).click();
await page.waitForTimeout(700);
await shot('03-preset-pop-timeline');
const popKeys = await page.locator('.keyframe:not(.keyframe--summary)').count();
assert('El preset Pop crea keys en el Timeline', popKeys > 0, `keys=${popKeys}`);

// Seleccionar una key para ver el Interpolation panel
await page.keyboard.press('Space');
await page.locator('.keyframe:not(.keyframe--summary)').first().click();
await page.waitForTimeout(150);
await shot('04-interpolation-panel');

// Exportar Lottie desde File
await page.getByRole('button', { name: 'File' }).click();
const downloadPromise = page.waitForEvent('download');
await page.locator('.menu__item', { hasText: 'Export for Runtime' }).click();
const download = await downloadPromise;
const exportedPath = path.join(OUT, 'exportado-pop.json');
await download.saveAs(exportedPath);
console.log(`descargado ${download.suggestedFilename()} -> ${exportedPath}`);
const exported = JSON.parse(await readFile(exportedPath, 'utf8'));
assert('El Lottie descargado es bodymovin con capas', Array.isArray(exported.layers) && exported.layers.length > 0 && exported.op > 0, `op=${exported.op}`);

// Test Lottie: lottie-web reproduce el JSON exportado
await page.getByRole('button', { name: 'Test Lottie' }).first().click();
const status = page.getByTestId('lottie-comparison-status');
// lottie-web se carga bajo demanda: con Vite en frío la primera vez tarda en transformarse.
await status.waitFor({ timeout: 60000 });
await page.waitForTimeout(600);
const lottiePaths = await page.locator('[data-testid="lottie-player"] svg path').count();
const statusText = await status.textContent();
assert('Test Lottie: el motor y lottie-web coinciden', statusText.startsWith('Coinciden'), statusText);
assert('lottie-web pinta el Lottie exportado', lottiePaths > 0, `paths=${lottiePaths}`);
await shot('05-test-lottie');
await page.getByRole('button', { name: 'Cerrar', exact: true }).click();

// Estrella + Draw Stroke en una animación nueva
await page.getByRole('button', { name: 'Design' }).click();
await page.keyboard.press('Escape');
await waitForStableStage();
await page.getByRole('button', { name: 'Star' }).click();
await page.mouse.move(center.x + 110, center.y - 160);
await page.mouse.down();
await page.mouse.move(center.x + 170, center.y - 130, { steps: 8 });
await page.mouse.up();
await page.getByRole('button', { name: 'Presets' }).click();
await page.locator('.menu__item', { hasText: 'Draw Stroke' }).click();
await page.waitForTimeout(500);
await page.keyboard.press('Space');
await page.keyboard.press('Control+Shift+Comma');
for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+Period');
await page.waitForTimeout(150);
await shot('06-draw-stroke-a-mitad');

// Pluma: tres vértices, uno curvo, y Enter
await page.getByRole('button', { name: 'Design' }).click();
await waitForStableStage();
await page.keyboard.press('KeyP');
await page.mouse.click(center.x - 140, center.y - 220);
await page.mouse.move(center.x - 60, center.y - 260);
await page.mouse.down();
await page.mouse.move(center.x - 20, center.y - 230, { steps: 5 });
await page.mouse.up();
await page.mouse.click(center.x + 40, center.y - 200);
await page.keyboard.press('Enter');
await page.waitForTimeout(150);
await shot('07-pluma');
// El primer vértice tiene que estar donde se hizo clic: al pulsarlo con Select se selecciona el Path.
await page.mouse.click(box.x + 20, box.y + 20);
await page.mouse.click(center.x - 140, center.y - 220);
const penSelection = await page.locator('.inspector p').first().textContent();
assert('La pluma deja el primer vértice donde se hizo clic', penSelection === 'Path', `seleccionado: ${penSelection}`);

// Importar SVG con el selector de archivos
const svgFile = path.resolve('examples', 'icono-corazon.svg');
if (existsSync(svgFile)) {
  await page.getByRole('button', { name: 'File' }).click();
  const chooserPromise = page.waitForEvent('filechooser');
  await page.locator('.menu__item', { hasText: 'Import SVG' }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles(svgFile);
  await page.waitForTimeout(300);
  await shot('08-svg-importado');
}

// Preview en marco de móvil
await page.keyboard.press('Control+Digit4');
await page.waitForSelector('.bottom-panel .list-row');
await page.locator('.list-row', { hasText: 'Pop' }).click();
await page.getByRole('button', { name: 'Preview' }).click();
await page.waitForTimeout(400);
await shot('09-preview-movil');
await page.getByRole('button', { name: 'Cerrar', exact: true }).click();

// Deshacer / rehacer
await page.getByRole('tab', { name: 'Hierarchy' }).click();
const before = await page.locator('.tree__row').count();
await page.keyboard.press('Control+KeyZ');
const afterUndo = await page.locator('.tree__row').count();
await page.keyboard.press('Control+Shift+KeyZ');
const afterRedo = await page.locator('.tree__row').count();
assert('Deshacer quita la última importación y rehacer la devuelve', afterUndo < before && afterRedo === before, `${before} -> ${afterUndo} -> ${afterRedo}`);

// Autoguardado: recargar y comprobar que sigue el documento
await page.waitForTimeout(1200);
await page.reload();
await page.waitForSelector('canvas');
const restored = await page.locator('.tree__row').count();
assert('El autoguardado restaura el documento al recargar', restored === before, `${restored} filas`);
await shot('10-tras-recargar');

// Ejemplos: abrir cada .anim.json y comprobarlo en Test Lottie
const exampleStatuses = [];
for (const [file, animationName] of [['exito', 'Success'], ['cargando', 'Spin'], ['me-gusta', 'Like'], ['texto-animado', 'Entrada']]) {
  await page.getByRole('button', { name: 'File' }).click();
  const chooserPromise = page.waitForEvent('filechooser');
  await page.locator('.menu__item', { hasText: 'Open' }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles(path.resolve('examples', `${file}.anim.json`));
  await page.waitForTimeout(300);
  await page.keyboard.press('Control+Digit4');
await page.waitForSelector('.bottom-panel .list-row');
  await page.locator('.list-row', { hasText: animationName }).click();
  await page.getByRole('button', { name: 'Test Lottie' }).first().click();
  const exampleStatus = page.getByTestId('lottie-comparison-status');
  await exampleStatus.waitFor({ timeout: 10000 });
  await page.waitForTimeout(900);
  const text = await exampleStatus.textContent();
  exampleStatuses.push(`${file}/${animationName}: ${text}`);
  assert(`Ejemplo ${file}/${animationName} coincide en Test Lottie`, text.startsWith('Coinciden'), text);
  await shot(`11-ejemplo-${file}`);
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
}

assert('Sin errores de página ni de consola', errors.length === 0, errors.join(' | '));
await writeFile(
  path.join(OUT, 'recorrido.log'),
  [`Test Lottie: ${statusText}`, `paths lottie-web: ${lottiePaths}`, `hierarchy ${before}/${afterUndo}/${afterRedo}`, `recargado ${restored}`, ...exampleStatuses, ...errors, failures.length ? `FALLOS: ${failures.join(' | ')}` : 'TODO OK'].join('\n'),
);
await browser.close();
if (failures.length) {
  console.error(`${failures.length} comprobaciones fallidas`);
  process.exit(1);
}
