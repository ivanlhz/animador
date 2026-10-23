// Comprobación del render por pintura de F85 (fase C) contra lo que midió el spike en el runtime oficial
// (evidence/f85-spike.json, de scripts/spike-fills-strokes.mjs): reconstruye en el modelo las mismas escenas crudas
// (scripts/paints-stage-browser.ts), las pinta con NUESTRO Stage en Chrome y las mide con las mismas funciones que el
// spike (scripts/lib/fills-strokes-measure.mjs). Cubre lo que el exportador aún no escribe (Dash y Apply transform
// apagado) y repite el resto: orden de pintura, Trim por Stroke y recorte con varios Fill.
// Deja una hoja por escena en evidence/f85c-<escena>.png. Sale con código 1 si algo no coincide. No necesita servidor.
// Uso: node scripts/check-pinturas-render.mjs   (VERBOSE=1 imprime también lo medido en el Stage)
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { measure, reader } from './lib/fills-strokes-measure.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EVIDENCE = path.join(ROOT, 'evidence');
mkdirSync(EVIDENCE, { recursive: true });
const spike = JSON.parse(readFileSync(path.join(EVIDENCE, 'f85-spike.json'), 'utf8'));

const SCENES = [
  { name: 'orden-pintura', size: [640, 400] },
  { name: 'dash', size: [720, 50 * 15 + 20] },
  { name: 'dash-fill', size: [480, 200] },
  { name: 'transform-affects-stroke', size: [820, 360] },
  { name: 'clip-fills', size: [640, 500] },
  { name: 'trim-por-stroke', size: [700, 200] },
];

/** Tolerancias respecto al runtime: el antialiasing de Canvas y el de Rive difieren en los bordes. */
const PIXEL_TOLERANCE = 1;
const COLOR_TOLERANCE = 8;
const COUNT_FRACTION = 0.04;

/** Compara lo medido en el Stage con lo del spike; devuelve las diferencias (lista vacía = coincide). */
function differences(ours, theirs, where = '') {
  if (typeof theirs === 'number') {
    if (typeof ours !== 'number') return [`${where}: ${ours} no es un número`];
    const tolerance = Math.max(PIXEL_TOLERANCE, Math.abs(theirs) * COUNT_FRACTION);
    return Math.abs(ours - theirs) <= tolerance ? [] : [`${where}: ${ours} frente a ${theirs} del runtime`];
  }
  if (typeof theirs === 'string') {
    if (/^\d+,\d+,\d+$/.test(theirs) && typeof ours === 'string') {
      const [a, b] = [ours, theirs].map((text) => text.split(',').map(Number));
      return a.every((value, i) => Math.abs(value - b[i]) <= COLOR_TOLERANCE) ? [] : [`${where}: ${ours} frente a ${theirs} del runtime`];
    }
    return ours === theirs ? [] : [`${where}: ${ours} frente a ${theirs} del runtime`];
  }
  if (Array.isArray(theirs)) {
    if (!Array.isArray(ours) || ours.length !== theirs.length) return [`${where}: ${JSON.stringify(ours)} frente a ${JSON.stringify(theirs)} del runtime`];
    return theirs.flatMap((item, i) => differences(ours[i], item, `${where}[${i}]`));
  }
  if (theirs && typeof theirs === 'object') return Object.keys(theirs).flatMap((key) => differences(ours?.[key], theirs[key], `${where}.${key}`));
  return ours === theirs ? [] : [`${where}: ${ours} frente a ${theirs}`];
}

const bundle = await build({
  root: ROOT,
  configFile: false,
  logLevel: 'silent',
  build: { write: false, minify: false, assetsInlineLimit: Infinity, lib: { entry: path.join(ROOT, 'scripts', 'paints-stage-browser.ts'), formats: ['iife'], name: 'paintsStage', fileName: 'paints-stage' } },
});
const code = (Array.isArray(bundle) ? bundle[0] : bundle).output[0].code;

let failed = 0;
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.setContent('<!doctype html><body></body>');
  await page.addScriptTag({ content: code });
  for (const scene of SCENES) {
    const drawn = await page.evaluate(([name, size]) => window.stage.render(name, size), [scene.name, scene.size]);
    writeFileSync(path.join(EVIDENCE, `f85c-${scene.name}.png`), Buffer.from(drawn.png.split(',')[1], 'base64'));
    const measured = measure(scene.name, reader({ rgba: drawn.rgba, size: scene.size }));
    if (process.env.VERBOSE) console.log(JSON.stringify(measured));
    const problems = differences(JSON.parse(JSON.stringify(measured)), spike[scene.name]);
    if (problems.length) failed++;
    console.log(`${problems.length ? 'FALLO' : 'OK '}  ${scene.name}: el Stage ${problems.length ? 'no coincide' : 'coincide'} con las medidas del runtime`);
    for (const problem of problems.slice(0, 12)) console.log(`        ${problem}`);
  }
  if (pageErrors.length) {
    failed++;
    console.log(`FALLO  errores en la página: ${pageErrors.join(' | ')}`);
  }
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} escena(s) no coinciden` : '\nTodo OK');
process.exit(failed ? 1 : 0);
