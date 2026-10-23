// Spike de F85 "Fills and Strokes como en Rive": carga en el runtime OFICIAL (@rive-app/canvas-advanced, Chrome real) los
// .riv escritos a mano de scripts/riv/raw-fills-strokes.ts, los pinta, mide los píxeles y deja una hoja por escena en
// evidence/f85-<escena>.png (a doble escala y con las etiquetas de cada caso) y las medidas en evidence/f85-spike.json.
// No compara con nuestro motor: solo observa qué hace el runtime. No forma parte de check:riv.
// Uso: node scripts/spike-fills-strokes.mjs
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { measure, reader } from './lib/fills-strokes-measure.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUNTIME_DIR = path.join(ROOT, 'node_modules', '@rive-app', 'canvas-advanced');
const EVIDENCE = path.join(ROOT, 'evidence');
mkdirSync(EVIDENCE, { recursive: true });

const dir = mkdtempSync(path.join(os.tmpdir(), 'animador-f85-'));
execSync(`pnpm exec vite-node scripts/build-riv-fills-strokes-spike.ts "${dir}"`, { cwd: ROOT, stdio: 'inherit' });
const manifest = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'));

const ORIGIN = 'http://riv.local';
const files = {
  ...Object.fromEntries(manifest.map((scene) => [`/scene/${scene.riv}`, { body: readFileSync(path.join(dir, scene.riv)), type: 'application/octet-stream' }])),
  '/': { body: '<!doctype html><canvas id="c"></canvas>', type: 'text/html' },
  '/canvas_advanced.mjs': { body: readFileSync(path.join(RUNTIME_DIR, 'canvas_advanced.mjs')), type: 'text/javascript' },
  '/rive.wasm': { body: readFileSync(path.join(RUNTIME_DIR, 'rive.wasm')), type: 'application/wasm' },
};

/** Se ejecuta en el navegador. Pinta la escena a 1x (para medir) y a 2x con etiquetas (para la hoja). */
async function inPage(scene) {
  const { default: RiveCanvas } = await import('/canvas_advanced.mjs');
  window.__rive ??= await RiveCanvas({ locateFile: () => '/rive.wasm' });
  const rive = window.__rive;
  const file = await rive.load(new Uint8Array(await (await fetch(`/scene/${scene.riv}`)).arrayBuffer()));
  if (!file) return { loaded: false };
  const [width, height] = scene.size;
  const artboard = file.defaultArtboard();
  artboard.advance(0);

  const paint = (scale) => {
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    canvas.getContext('2d', { willReadFrequently: true });
    const renderer = rive.makeRenderer(canvas, false);
    renderer.clear();
    renderer.save();
    renderer.align(rive.Fit.fill, rive.Alignment.topLeft, { minX: 0, minY: 0, maxX: width * scale, maxY: height * scale }, artboard.bounds);
    artboard.draw(renderer);
    renderer.restore();
    renderer.flush();
    rive.resolveAnimationFrame();
    return canvas;
  };

  const one = paint(1);
  const data = one.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;
  let binary = '';
  for (let i = 0; i < data.length; i += 0x8000) binary += String.fromCharCode(...data.subarray(i, i + 0x8000));

  const two = paint(2);
  const sheet = document.createElement('canvas');
  sheet.width = two.width;
  sheet.height = two.height;
  const context = sheet.getContext('2d');
  context.drawImage(two, 0, 0);
  context.fillStyle = '#c00';
  context.font = '13px sans-serif';
  for (const label of scene.labels) context.fillText(label.text, label.x * 2, label.y * 2);
  return { loaded: true, rgba: btoa(binary), sheet: sheet.toDataURL('image/png') };
}

const report = {};
const pageErrors = [];
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => pageErrors.push(`[${m.type()}] ${m.text()}`));
  await page.route(`${ORIGIN}/**`, (route) => {
    const file = files[new URL(route.request().url()).pathname];
    return file ? route.fulfill({ status: 200, contentType: file.type, body: file.body }) : route.fulfill({ status: 404, body: '' });
  });
  await page.goto(`${ORIGIN}/`);

  for (const scene of manifest) {
    const observed = await page.evaluate(inPage, scene);
    console.log(`${observed.loaded ? 'OK ' : 'FALLO'}  ${scene.name}: el runtime ${observed.loaded ? 'carga' : 'NO carga'} el .riv (${scene.bytes} bytes)`);
    if (!observed.loaded) continue;
    writeFileSync(path.join(EVIDENCE, `f85-${scene.name}.png`), Buffer.from(observed.sheet.split(',')[1], 'base64'));
    const px = reader({ rgba: observed.rgba, size: scene.size });
    report[scene.name] = measure(scene.name, px);
  }
} finally {
  await browser.close();
}
report.consoleAndErrors = pageErrors;
writeFileSync(path.join(EVIDENCE, 'f85-spike.json'), JSON.stringify(report, null, 1));
for (const [scene, rows] of Object.entries(report)) {
  console.log(`== ${scene}`);
  for (const row of Array.isArray(rows) ? rows : [rows]) console.log(typeof row === 'string' ? row : JSON.stringify(row));
}
