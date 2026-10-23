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

// Medidas sobre los píxeles de 1x.
const near = (a, b, tolerance = 40) => a.every((value, i) => Math.abs(value - b[i]) <= tolerance);
const NAMES = { white: [255, 255, 255], black: [0, 0, 0], red: [224, 32, 32], blue: [32, 64, 224], green: [32, 160, 64], yellow: [224, 208, 32], orange: [224, 128, 32], purple: [128, 32, 192], teal: [32, 176, 176] };
const nameOf = (rgb) => Object.entries(NAMES).find(([, value]) => near(rgb, value, 45))?.[0] ?? `rgb(${rgb})`;

function reader({ rgba, size: [width, height] }) {
  const data = Buffer.from(rgba, 'base64');
  const at = (x, y) => {
    const i = (Math.round(y) * width + Math.round(x)) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const isInk = (x, y) => {
    const [r, g, b] = at(x, y);
    return r < 110 && g < 110 && b < 110;
  };
  /** Tramos [inicio, fin) de píxeles que cumplen la condición a lo largo de una fila (axis 'x') o una columna ('y'). */
  const runs = (axis, fixed, from, to, test = isInk) => {
    const found = [];
    let start = null;
    for (let t = from; t <= to; t++) {
      const on = axis === 'x' ? test(t, fixed) : test(fixed, t);
      if (on && start === null) start = t;
      if (!on && start !== null) (found.push([start, t]), (start = null));
    }
    if (start !== null) found.push([start, to + 1]);
    return found;
  };
  const count = (test, x0 = 0, y0 = 0, x1 = width, y1 = height) => {
    let n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (test(...at(x, y))) n++;
    return n;
  };
  return { at, isInk, runs, count, width, height };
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

function measure(name, px) {
  switch (name) {
    case 'orden-pintura':
      return measurePaintOrder(px);
    case 'dash':
      return measureDash(px);
    case 'dash-fill':
      return measureDashFill(px);
    case 'transform-affects-stroke':
      return measureTransform(px);
    case 'clip-fills':
      return measureClip(px);
    case 'trim-por-stroke':
      return measureTrim(px);
    default:
      return {};
  }
}

function measurePaintOrder(px) {
  const centers = [[80, 100], [240, 100], [400, 100], [560, 100], [80, 300], [240, 300], [400, 300], [560, 300]];
  // Rectángulo de 40x30: borde izquierdo en cx-20. Se muestrea el centro, 8 px dentro del borde, 8 px y 20 px fuera.
  return centers.map(([cx, cy], index) => ({
    case: index,
    centro: nameOf(px.at(cx, cy)),
    dentro8: nameOf(px.at(cx - 12, cy)),
    fuera8: nameOf(px.at(cx - 28, cy)),
    fuera20: nameOf(px.at(cx - 40, cy)),
    fuera28: nameOf(px.at(cx - 48, cy)),
  }));
}

function measureDash(px) {
  const cases = [
    ...Array.from({ length: 10 }, () => ({ y: [0] })),
    { y: [-10, 10] }, { y: [-10, 10] }, { y: [0] }, { y: [0] }, { y: [-10, 10] },
  ];
  return cases.map((spec, index) => {
    const centerY = 20 + 50 * index + 25;
    const lines = spec.y.map((dy) => px.runs('x', centerY + dy, 0, 400).map(([a, b]) => [a - 40, b - 40]));
    return { case: index, tramosRelativosAX0: lines };
  });
}

function measureDashFill(px) {
  const dark = (r, g, b) => r < 110 && g < 110 && b < 110;
  const inks = [80, 240, 400].map((cx) => px.count(dark, cx - 60, 30, cx + 60, 170));
  return { pixelesOscurosFillControl: inks[0], pixelesOscurosFillConDash: inks[1], pixelesOscurosFillMasStrokeDash: inks[2], centro: [80, 240, 400].map((cx) => nameOf(px.at(cx, 100))) };
}

function measureTransform(px) {
  const centers = [[110, 100], [310, 100], [510, 100], [710, 100], [110, 270], [310, 270], [510, 270], [710, 270]];
  const scales = [[3, 3], [3, 3], [3, 1], [3, 1], [3, 3], [3, 3], [3, 1], [3, 1]];
  const colored = (x, y) => {
    const [r, g, b] = px.at(x, y);
    return r < 235 || g < 235 || b < 235;
  };
  return centers.map(([cx, cy], index) => {
    const [sx, sy] = scales[index];
    const leftEdge = cx - 20 * sx;
    const topEdge = cy - 15 * sy;
    const left = px.runs('x', cy, leftEdge - 40, leftEdge + 40, colored).map(([a, b]) => ({ de: a - leftEdge, a: b - leftEdge, grosor: b - a }));
    const top = px.runs('y', cx, topEdge - 40, topEdge + 40, colored).map(([a, b]) => ({ de: a - topEdge, a: b - topEdge, grosor: b - a }));
    // Colores a lo largo del borde superior (de izquierda a derecha, 5 muestras) para ver dónde está el degradado.
    const gradientRgb = [-0.9, -0.45, 0, 0.45, 0.9].map((t) => px.at(cx + t * 20 * sx, topEdge).join(','));
    return { case: index, bordeIzquierdo: left, bordeSuperior: top, degradadoRgbBordeSuperior: index >= 4 ? gradientRgb : undefined };
  });
}

function measureClip(px) {
  const centers = [[80, 100], [240, 100], [400, 100], [560, 100], [80, 260], [240, 260], [400, 260], [560, 260], [80, 420], [240, 420], [400, 420], [560, 420]];
  const teal = (r, g, b) => near([r, g, b], NAMES.teal, 45);
  return centers.map(([cx, cy], index) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let n = 0;
    // Píxeles por cuadrante respecto al centro de la fuente: arriba-izquierda, arriba-derecha, abajo-izquierda, abajo-derecha.
    const quadrants = [0, 0, 0, 0];
    for (let y = cy - 60; y < cy + 60; y++)
      for (let x = cx - 70; x < cx + 70; x++)
        if (teal(...px.at(x, y))) {
          n++;
          quadrants[(y >= cy ? 2 : 0) + (x >= cx ? 1 : 0)]++;
          minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
    return { case: index, pixelesTeal: n, cuadrantesTLTRBLBR: quadrants, caja: n ? [minX - cx, minY - cy, maxX - cx, maxY - cy] : null, esperadoSiRectanguloCompleto: 7000 };
  });
}

function measureTrim(px) {
  const centers = [[90, 90], [260, 90], [430, 90], [600, 90]];
  const red = (r, g, b) => near([r, g, b], NAMES.red, 45);
  const blue = (r, g, b) => near([r, g, b], NAMES.blue, 45);
  return centers.map(([cx, cy], index) => ({
    case: index,
    pixelesRojos: px.count(red, cx - 70, cy - 60, cx + 70, cy + 60),
    pixelesAzules: px.count(blue, cx - 70, cy - 60, cx + 70, cy + 60),
  }));
}
