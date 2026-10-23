// Tutorial del gato negro kawaii, construido por la interfaz REAL del editor en Chrome (ratón y teclado de
// Playwright, nada de inyectar el documento): formas con las herramientas, grupos, tres animaciones en layers de
// una State Machine (respiración, cola con ping-pong y parpadeo) y los ojos que siguen al ratón con F73
// (listener Pointer Move sobre el artboard + Align Target en cada pupila + Distance Constraint Closer).
// Después lo prueba en Play SM midiendo los píxeles de las pupilas en las 8 direcciones y el centro, lo guarda con
// File > Save, lo exporta a .riv y lo carga en el runtime oficial de Rive con el puntero en las mismas posiciones.
//
// Genera (carpeta evidence/tutorial-gato/, que no se commitea):
//   NN-paso.png          una captura por paso
//   tutorial-gato.mp4    el proceso entero con el cursor falso y un rótulo por paso
//   gato.anim.json       lo que descarga File > Save (con UPDATE_EXAMPLES=1 también va a examples/gato.anim.json)
//   gato.riv, resumen.json y tutorial-gato.log
// y el clip final (gato terminado en Play SM con el ratón moviéndose) en MP4 y GIF, en esa carpeta y, si pesan
// poco, en docs/media/.
//
// Uso: pnpm dev (en otra terminal) y pnpm tutorial:gato   (ANIMADOR_URL cambia la dirección).
//   TUTORIAL_RAPIDO=1  sin pausas ni vídeo (para depurar).
//   UPDATE_EXAMPLES=1  copia el documento guardado a examples/gato.anim.json.
// Sale con código 1 si falla alguna comprobación.
import { chromium } from 'playwright-core';
import { existsSync, readFileSync } from 'node:fs';
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installFakeCursor } from './lib/fake-cursor.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP_URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.join(ROOT, 'evidence', 'tutorial-gato');
const MEDIA = path.join(ROOT, 'docs', 'media');
const EXAMPLE = path.join(ROOT, 'examples', 'gato.anim.json');
const SAVED = path.join(OUT, 'gato.anim.json');
const RIV = path.join(OUT, 'gato.riv');
const PROCESS_MP4 = path.join(OUT, 'tutorial-gato.mp4');
const CLIP_MP4 = path.join(OUT, 'gato-clip.mp4');
const CLIP_GIF = path.join(OUT, 'gato-clip.gif');
const RUNTIME_DIR = path.join(ROOT, 'node_modules', '@rive-app', 'canvas-advanced');
const VIEWPORT = { width: 1600, height: 1000 };
const RAPIDO = process.env.TUTORIAL_RAPIDO === '1';
const FRAMES_DIR = path.join(os.tmpdir(), 'animador-tutorial-gato');
/** Fotogramas por segundo de los vídeos y límites de peso para llevar el clip a docs/media (los mismos del GIF del README). */
const VIDEO = { processFps: 12, clipFps: 15, maxGifBytes: 3.5 * 1024 * 1024, maxMp4Bytes: 1.5 * 1024 * 1024 };
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0) throw new Error('Hace falta ffmpeg en el PATH para el vídeo y el GIF');

// ---------- el gato: todos los valores del tutorial, en un sitio ----------
const ARTBOARD = { name: 'Gato', size: 400, background: '#FBB82A' };
const INK = '#17141C';
const SHADOW = '#D9961A';
const NOSE = '#F58A1F';
const PUPIL = '#0B0B10';
/** Ojo: el blanco es de 52 x 64 y la pupila de 20 x 28; con 12 px de recorrido la pupila no sale nunca del blanco. */
const EYE = { white: [52, 64], pupil: [20, 28], radius: 12, y: 196, leftX: 160, rightX: 240 };
/** Posiciones del puntero respecto al punto medio entre los ojos, en px de artboard: el centro, las 8 direcciones a 150 px y el centro del ojo izquierdo. */
const GAZES = [
  ['centro', 0, 0],
  ['este', 150, 0],
  ['sureste', 106, 106],
  ['sur', 0, 150],
  ['suroeste', -106, 106],
  ['oeste', -150, 0],
  ['noroeste', -106, -106],
  ['norte', 0, -150],
  ['noreste', 106, -106],
  ['sobre el ojo izquierdo', -(EYE.rightX - EYE.leftX) / 2, 0],
];
const FRAMES = { breath: 120, tail: 90, blink: 240 };

// ---------- resultados ----------
const results = [];
let failed = 0;
const log = (line) => {
  results.push(line);
  console.log(line);
};
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  log(`${ok ? 'OK   ' : 'FALLO'} ${name}${detail ? `  (${detail})` : ''}`);
};
const summary = { steps: [] };
let rivExported = false;
/** Huella del documento sin ids (cambian en cada ejecución): sirve para comprobar que dos ejecuciones dan lo mismo. */
const signatureOf = (document) => {
  const ids = [];
  const collect = (value) => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') {
      if (typeof value.id === 'string') ids.push(value.id);
      Object.values(value).forEach(collect);
    }
  };
  collect(document);
  let text = JSON.stringify(document);
  [...new Set(ids)].forEach((id, i) => (text = text.split(id).join(`#${i}`)));
  return createHash('sha1').update(text).digest('hex').slice(0, 12);
};

await rm(OUT, { recursive: true, force: true });
await rm(FRAMES_DIR, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await mkdir(FRAMES_DIR, { recursive: true });

// ---------- vídeo: capturas con su marca de tiempo y ffmpeg (Playwright no trae su propio ffmpeg en esta máquina) ----------
const ffmpeg = (args) => {
  const run = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`ffmpeg falló: ${run.stderr}`);
};
const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;
/** Bucle de capturas de la página (o de una zona de ella) hasta stop(), que devuelve los fotogramas con su hora. PNG sin ruido para el GIF, JPEG para el vídeo largo. */
const startRecording = async (target, name, { region, type = 'jpeg' } = {}) => {
  const dir = path.join(FRAMES_DIR, name);
  await mkdir(dir, { recursive: true });
  const frames = [];
  const writes = [];
  let running = true;
  const loop = (async () => {
    for (let index = 0; running; index++) {
      const before = Date.now();
      const buffer = await target.screenshot({ type, ...(type === 'jpeg' ? { quality: 82 } : {}), ...(region ? { clip: region } : {}) });
      const file = path.join(dir, `f${String(index).padStart(5, '0')}.${type === 'jpeg' ? 'jpg' : 'png'}`);
      frames.push({ file, time: (before + Date.now()) / 2 });
      writes.push(writeFile(file, buffer));
    }
  })();
  return {
    dir,
    stop: async () => {
      running = false;
      await loop;
      await Promise.all(writes);
      return { dir, frames };
    },
  };
};
/** Codifica los fotogramas a fps constante, con la duración real de cada uno; el último se mantiene `tail` segundos. */
const encodeFrames = async ({ dir, frames }, outPath, { fps, filter, codec, tail = 0.6 }) => {
  const posix = (file) => file.replaceAll('\\', '/');
  const lines = frames.flatMap((frame, i) => [`file '${posix(frame.file)}'`, `duration ${(i + 1 < frames.length ? (frames[i + 1].time - frame.time) / 1000 : tail).toFixed(4)}`]);
  lines.push(`file '${posix(frames[frames.length - 1].file)}'`);
  const list = path.join(dir, 'frames.txt');
  await writeFile(list, lines.join('\n'));
  ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-vf', [`fps=${fps}`, filter].filter(Boolean).join(','), ...codec, outPath]);
};
const H264 = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];

const browser = await chromium.launch({ executablePath, headless: true });
const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, acceptDownloads: true });
await context.addInitScript(installFakeCursor);
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('dialog', (dialog) => dialog.accept());

// ---------- ratón y teclado legibles (el cursor falso se ve en el vídeo) ----------
const pause = (ms = 300) => (RAPIDO ? page.waitForTimeout(30) : page.waitForTimeout(ms));
const tick = (ms = 120) => page.waitForTimeout(RAPIDO ? Math.min(ms, 60) : ms);
let pointer = { x: VIEWPORT.width - 60, y: VIEWPORT.height - 60 };
/** Mueve el ratón en línea recta con el tiempo repartido (unos 14 ms por paso), para que en el vídeo no salte. */
const glide = async (x, y) => {
  const from = pointer;
  const frames = RAPIDO ? 1 : Math.max(2, Math.min(36, Math.round(Math.hypot(x - from.x, y - from.y) / 24)));
  for (let i = 1; i <= frames; i++) {
    const t = frames === 1 ? 1 : (1 - Math.cos((i / frames) * Math.PI)) / 2;
    await page.mouse.move(from.x + (x - from.x) * t, from.y + (y - from.y) * t);
    if (!RAPIDO) await page.waitForTimeout(14);
  }
  pointer = { x, y };
};
const centerOf = async (locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Elemento sin caja visible');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const hover = async (locator) => {
  const point = await centerOf(locator);
  await glide(point.x, point.y);
  return point;
};
/** Mueve el cursor hasta el elemento y pulsa. */
const click = async (locator, { modifiers = [], count = 1 } = {}) => {
  await locator.scrollIntoViewIfNeeded();
  await hover(locator);
  await pause(120);
  for (const key of modifiers) await page.keyboard.down(key);
  if (count === 2) {
    const point = await centerOf(locator);
    await page.mouse.dblclick(point.x, point.y, { delay: 60 });
  } else {
    await page.mouse.down();
    await pause(70);
    await page.mouse.up();
  }
  for (const key of modifiers.reverse()) await page.keyboard.up(key);
  await tick(160);
};
const dragPath = async (points) => {
  await glide(points[0].x, points[0].y);
  await pause(120);
  await page.mouse.down();
  await pause(80);
  for (const point of points.slice(1)) await glide(point.x, point.y);
  await pause(100);
  await page.mouse.up();
  await tick(220);
};
const press = async (key, after = 220) => {
  await page.keyboard.press(key);
  await tick(after);
};

// ---------- utilidades de la interfaz (las mismas del tutorial del botón) ----------
const sidebarTab = (name) => (name === 'Animations' ? page.getByRole('button', { name: 'Animate', exact: true }).click() : page.locator('.sidebar').getByRole('tab', { name, exact: true }).click());
const fieldInput = (row, prefix) => {
  const rowLocator = page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: new RegExp(`^${row}$`) }) });
  return prefix ? rowLocator.locator('.number-field', { has: page.locator(`span:text-is("${prefix}")`) }).locator('input') : rowLocator.locator('input').first();
};
const setField = async (row, prefix, value) => {
  const input = fieldInput(row, prefix);
  await hover(input);
  await input.fill(String(value));
  await input.press('Enter');
  await tick(80);
};
const readField = (row, prefix) => fieldInput(row, prefix).inputValue();
/** Fila de la lista Fills and Strokes: la primera (la de más arriba) del tipo, «Fill» o «Stroke». */
const paintRowOf = (kind) => page.locator(`.inspector .paint-row[data-paint-kind="${kind.toLowerCase()}"]`).first();
const setColor = async (section, hex) => {
  await click(paintRowOf(section).locator('.swatch'));
  await page.locator('.cp__hex').fill(hex);
  await page.locator('.cp__hex').press('Enter');
  await page.keyboard.press('Escape');
  await tick();
};
const treeRow = (name) => page.locator('.tree__row:not(.tree__row--artboard)', { has: page.locator('.tree__name', { hasText: new RegExp(`^${name}$`) }) });
const treeNames = async () => page.locator('.tree__row:not(.tree__row--artboard) .tree__name').allTextContents();
const renameTreeRow = async (row, name) => {
  await click(row, { count: 2 });
  const input = page.locator('.tree__name input');
  await input.fill(name);
  await input.press('Enter');
  await tick();
};
const selectRow = async (name, modifiers = []) => {
  await sidebarTab('Hierarchy');
  await click(treeRow(name), { modifiers });
};
const selectText = async (locator, text) => {
  const value = await locator.evaluate((el, wanted) => [...el.options].find((o) => o.text.trim() === wanted)?.value, text);
  if (value === undefined) throw new Error(`No hay opción "${text}"`);
  await locator.selectOption(value);
  await tick();
};
const selectedText = (locator) => locator.evaluate((el) => el.options[el.selectedIndex].text.trim());
const listRow = (kind, name) => page.locator(`.list-row[data-kind="${kind}"]`, { has: page.locator('.list-row__name', { hasText: new RegExp(`^${name}$`) }) });
const setCurrentFrame = async (frame) => {
  const current = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
  await current.fill(String(frame));
  await current.press('Enter');
  await tick(80);
};
const renameListRow = async (kind, from, to) => {
  await click(listRow(kind, from), { count: 2 });
  const input = page.getByLabel('Nuevo nombre');
  await input.fill(to);
  await input.press('Enter');
  await tick();
};
const animationMeta = async (name) => (await listRow('animation', name).locator('.list-row__meta').textContent()).trim();
const addTimeline = async (name) => {
  await sidebarTab('Animations');
  await click(page.getByRole('button', { name: '+ Timeline' }).first());
  const row = page.locator('.list-row[data-kind="animation"]').last();
  await click(row, { count: 2 });
  const input = page.getByLabel('Nuevo nombre');
  await input.fill(name);
  await input.press('Enter');
  await tick();
};
const setTimeline = async (control, value) => {
  const input = page.locator('.timeline__control', { hasText: control }).locator('input');
  await click(input);
  await input.fill(String(value));
  await input.press('Enter');
  await tick();
};
const keyframes = () => page.locator('.keyframe:not(.keyframe--summary)');
/** Shift+clic en todas las keys y F8 (Cubic Ease In Out). */
const easeAllKeys = async () => {
  const keys = keyframes();
  const count = await keys.count();
  await click(keys.first());
  for (let i = 1; i < count; i++) await click(keys.nth(i), { modifiers: ['Shift'] });
  await press('F8');
  return count;
};
// ---------- State Machine: el Graph ----------
const graph = page.locator('.sm-graph');
const node = (name) => graph.locator('.sm-node', { has: page.locator('.sm-node__name', { hasText: new RegExp(`^${name}$`) }) });
const stateId = (name) => node(name).getAttribute('data-state-id');
const edge = async (from, to) => graph.locator(`.sm-edge[data-from="${await stateId(from)}"][data-to="${await stateId(to)}"]`);
const renameLayer = async (name) => {
  await click(page.locator('.sm-layers [role="tab"][aria-selected="true"]'), { count: 2 });
  await page.getByLabel('Nombre de la layer').fill(name);
  await page.getByLabel('Nombre de la layer').press('Enter');
  await tick();
};
/** Como en Rive: se acerca el cursor al borde derecho del estado hasta que sale el círculo y se arrastra al destino. */
const connect = async (from, to) => {
  const box = await node(from).boundingBox();
  await glide(box.x + box.width + 40, box.y + box.height / 2);
  await glide(box.x + box.width + 9, box.y + box.height / 2);
  await tick(80);
  const handle = await centerOf(graph.locator('.sm-graph__handle'));
  const target = await centerOf(node(to));
  await glide(handle.x, handle.y);
  await page.mouse.down();
  await glide((handle.x + target.x) / 2, (handle.y + target.y) / 2 + 20);
  await glide(target.x, target.y);
  await page.mouse.up();
  await tick();
};
const keyButton = (property) => page.locator(`.inspector .key-btn[aria-label="Key ${property}"]`);
const stageZoom = async () => Number((await page.locator('.stage__zoom').textContent()).replace(/[^\d]/g, '')) / 100;
/** Punto de pantalla de una coordenada del artboard (centrado en el Stage tras Encuadrar). */
const artToScreen = async (x, y) => {
  const center = await centerOf(page.locator('.stage canvas'));
  const zoom = await stageZoom();
  return { x: center.x + (x - ARTBOARD.size / 2) * zoom, y: center.y + (y - ARTBOARD.size / 2) * zoom };
};
/**
 * Mide en los píxeles del Stage los dos ojos del gato (en px de pantalla): el blanco (píxeles casi blancos) da su centro y
 * sus semiejes, y la pupila es el centroide de los píxeles oscuros dentro del blanco. Sin selección ni overlays encima. Sirve para el
 * canvas del Stage y para el del runtime de Rive (se pasa como texto a la página).
 */
const EYES_FROM_CANVAS = (canvas, zoomValue) => {
  const rect = canvas.isConnected ? canvas.getBoundingClientRect() : { left: 0, top: 0, width: canvas.width };
  const k = canvas.width / rect.width;
  const { width, height } = canvas;
  const data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;
  const s0 = zoomValue * k;
  const midX = width / 2;
  const midY = height / 2;
  const measureEye = (from, to) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let y = Math.floor(midY - 70 * s0); y < midY + 70 * s0; y++) {
      for (let x = Math.floor(from); x < to; x++) {
        const i = (y * width + x) * 4;
        if (data[i] > 235 && data[i + 1] > 235 && data[i + 2] > 235) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (!Number.isFinite(minX)) return null;
    const cx = (minX + maxX + 1) / 2;
    const cy = (minY + maxY + 1) / 2;
    const a = (maxX - minX + 1) / 2;
    const b = (maxY - minY + 1) / 2;
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (((x + 0.5 - cx) / (a - 1.5)) ** 2 + ((y + 0.5 - cy) / (b - 1.5)) ** 2 >= 1) continue;
        const i = (y * width + x) * 4;
        if (data[i] + data[i + 1] + data[i + 2] < 270) {
          sx += x + 0.5;
          sy += y + 0.5;
          n++;
        }
      }
    }
    const css = (value, axis) => (value / k) + (axis === 'x' ? rect.left : rect.top);
    return { cx: css(cx, 'x'), cy: css(cy, 'y'), a: a / k, b: b / k, pupil: n ? { x: css(sx / n, 'x'), y: css(sy / n, 'y'), area: n / (k * k) } : null };
  };
  return [measureEye(midX - 90 * s0, midX), measureEye(midX, midX + 90 * s0)];
};
const measureEyes = async () => page.evaluate(`(${EYES_FROM_CANVAS})(document.querySelector('.stage canvas'), ${await stageZoom()})`);

const frameArtboard = async () => {
  await page.keyboard.press('Escape');
  await page.mouse.move(VIEWPORT.width - 5, VIEWPORT.height / 2);
  await press('KeyF', 350);
};

// ---------- rótulos, capturas y pasos ----------
let stepNumber = 0;
let stepTitle = '';
const caption = (text) =>
  page.evaluate((value) => {
    let el = document.getElementById('tutorial-caption');
    if (!el) {
      el = document.createElement('div');
      el.id = 'tutorial-caption';
      el.style.cssText =
        'position:fixed;left:50%;top:68px;transform:translateX(-50%);z-index:2147483646;pointer-events:none;max-width:70%;padding:9px 18px;border-radius:10px;background:rgba(17,24,39,.92);color:#fff;font:600 17px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.4);text-align:center';
      document.documentElement.appendChild(el);
    }
    el.textContent = value;
  }, text);
const slug = (text) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const shot = async (suffix = '') => {
  const name = `${String(stepNumber).padStart(2, '0')}-${slug(stepTitle)}${suffix ? `-${suffix}` : ''}.png`;
  await page.screenshot({ path: path.join(OUT, name) });
  return name;
};
const step = async (title, body) => {
  stepNumber++;
  stepTitle = title;
  log(`--- Paso ${stepNumber}. ${title}`);
  await caption(`Paso ${stepNumber}. ${title}`);
  await pause(500);
  const started = Date.now();
  await body();
  await pause(350);
  const file = await shot();
  summary.steps.push({ n: stepNumber, title, screenshot: file, seconds: Math.round((Date.now() - started) / 100) / 10 });
};

// ---------- formas ----------
/** Dibuja arrastrando con una herramienta (tecla o botón de la barra) y fija nombre, tamaño, posición y relleno. */
const drawShape = async ({ tool, name, from, to, size, position, rotation, fill, corner, defaultName }) => {
  if (tool.key) await press(tool.key, 160);
  else await click(page.getByRole('button', { name: tool.button, exact: true }));
  const a = await artToScreen(...from);
  const b = await artToScreen(...to);
  await dragPath([a, b]);
  if (size) {
    await setField('Size', 'W', size[0]);
    await setField('Size', 'H', size[1]);
  }
  if (corner !== undefined) await setField('Corner', 'R', corner);
  if (position) {
    await setField('Position', 'X', position[0]);
    await setField('Position', 'Y', position[1]);
  }
  if (rotation) await setField('Rotation', '°', rotation);
  if (fill) await setColor('Fill', fill);
  await renameTreeRow(treeRow(defaultName), name);
};
const getTransform = async () => ({ x: Number(await readField('Position', 'X')), y: Number(await readField('Position', 'Y')) });

await page.goto(APP_URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('.stage canvas');
await tick(400);
const processRecording = RAPIDO ? null : await startRecording(page, 'proceso');

try {
  // ============ Paso 1: el artboard ============
  await step('Artboard cuadrado de 400 px con el fondo amarillo', async () => {
    const name = page.locator('.inspector input.select').first();
    await click(name);
    await name.fill(ARTBOARD.name);
    await name.press('Enter');
    await setField('Size', 'W', ARTBOARD.size);
    await setField('Size', 'H', ARTBOARD.size);
    await click(page.locator('.inspector .color-field .swatch').first());
    await page.locator('.cp__hex').fill(ARTBOARD.background);
    await page.locator('.cp__hex').press('Enter');
    await page.keyboard.press('Escape');
    await frameArtboard();
    check('El artboard es el Gato de 400 x 400', (await page.locator('.tree__row--artboard .tree__name').textContent()).trim() === 'Gato' && (await readField('Size', 'W')) === '400' && (await readField('Size', 'H')) === '400');
    check('El fondo es amarillo anaranjado', (await page.locator('.inspector .color-field__hex').first().textContent()).trim() === ARTBOARD.background);
  });

  // ============ Paso 2: la sombra ============
  await step('La sombra del suelo: una elipse', async () => {
    await drawShape({ tool: { key: 'KeyO' }, defaultName: 'Ellipse', name: 'Sombra', from: [120, 330], to: [280, 360], size: [170, 24], position: [200, 354], fill: SHADOW });
    check('Elipse "Sombra" de 170 x 24 bajo el gato', (await treeRow('Sombra').count()) === 1 && (await readField('Size', 'W')) === '170' && (await readField('Position', 'Y')) === '354');
  });

  // ============ Paso 3: la cola con la Pluma ============
  await step('La cola: una curva con la Pluma (P), solo trazo', async () => {
    await press('KeyP');
    const base = [248, 348];
    for (const [vertex, handle] of [
      [base, [278, 352]],
      [[296, 316], [296, 292]],
      [[300, 276], [316, 270]],
    ]) {
      const a = await artToScreen(...vertex);
      const b = await artToScreen(...handle);
      await dragPath([a, b]);
    }
    await press('Enter');
    check('Enter termina la Pluma y deja un Path seleccionado', (await treeRow('Path').count()) === 1);
    await setColor('Stroke', INK);
    await setField('Thickness', null, 16);
    await renameTreeRow(treeRow('Path'), 'Cola');
    const at = await getTransform();
    // El pivote de la cola es su base, para que al girar se despegue del cuerpo: Origin relativo al centro del path.
    await setField('Origin', 'X', Math.round((base[0] - at.x) * 10) / 10);
    await setField('Origin', 'Y', Math.round((base[1] - at.y) * 10) / 10);
    const after = await getTransform();
    check('La cola gira sobre su base: el origen mueve la posición a la base y no la forma', Math.abs(after.x - base[0]) < 0.6 && Math.abs(after.y - base[1]) < 0.6, `posición ${after.x}, ${after.y}`);
  });

  // ============ Paso 4: el cuerpo ============
  await step('El cuerpo: un rectángulo de esquinas muy redondas', async () => {
    await drawShape({ tool: { key: 'KeyR' }, defaultName: 'Rectangle', name: 'Cuerpo', from: [160, 250], to: [240, 340], size: [100, 120], corner: 42, position: [200, 300], fill: INK });
    // Origen en la base: al respirar el cuerpo crece hacia arriba y no se hunde en el suelo.
    await setField('Origin', 'Y', 60);
    check('Cuerpo de 100 x 120 con el origen en la base', (await readField('Origin', 'Y')) === '60' && (await readField('Position', 'Y')) === '360', `posición Y ${await readField('Position', 'Y')}`);
  });

  // ============ Paso 5: las orejas ============
  await step('Las orejas: dos triángulos con la herramienta Polygon', async () => {
    await drawShape({ tool: { button: 'Polygon' }, defaultName: 'Polygon', name: 'Oreja izq', from: [100, 90], to: [150, 140], position: [146, 120], rotation: -14, fill: INK });
    await setField('Points', null, 3);
    await setField('Radius', null, 42);
    await setField('Corner', 'R', 6);
    await press('Control+KeyD');
    await renameTreeRow(treeRow('Oreja izq copy'), 'Oreja der');
    await setField('Position', 'X', 254);
    await setField('Rotation', '°', 14);
    check('Dos orejas, una a cada lado, giradas hacia fuera', (await treeRow('Oreja izq').count()) === 1 && (await treeRow('Oreja der').count()) === 1 && (await readField('Rotation', '°')) === '14');
  });

  // ============ Paso 6: la cabeza ============
  await step('La cabeza: una elipse grande delante de las orejas', async () => {
    await drawShape({ tool: { key: 'KeyO' }, defaultName: 'Ellipse', name: 'Cara', from: [100, 120], to: [300, 290], size: [232, 196], position: [200, 206], fill: INK });
    check('Cara de 232 x 196', (await readField('Size', 'W')) === '232');
  });

  // ============ Paso 7: un ojo ============
  await step('Un ojo: el blanco, la pupila y un grupo', async () => {
    await drawShape({ tool: { key: 'KeyO' }, defaultName: 'Ellipse', name: 'Blanco izq', from: [130, 160], to: [190, 230], size: EYE.white, position: [EYE.leftX, EYE.y], fill: '#FFFFFF' });
    await drawShape({ tool: { key: 'KeyO' }, defaultName: 'Ellipse', name: 'Pupila izq', from: [150, 180], to: [170, 210], size: EYE.pupil, position: [EYE.leftX, EYE.y], fill: PUPIL });
    await selectRow('Blanco izq', ['Control']);
    await press('Control+KeyG');
    await renameTreeRow(treeRow('Group'), 'Ojo izq');
    check('Ojo izq agrupa el blanco y la pupila, y se coloca en su centro', (await readField('Position', 'X')) === String(EYE.leftX) && (await readField('Position', 'Y')) === String(EYE.y), `${await readField('Position', 'X')}, ${await readField('Position', 'Y')}`);
  });

  // ============ Paso 8: la restricción de la pupila ============
  await step('Distance Constraint: la pupila no se aleja más de 12 px del centro del ojo', async () => {
    await selectRow('Pupila izq');
    await click(page.getByRole('button', { name: '+ Distance' }));
    await selectText(page.getByLabel('Target de la restricción'), 'Blanco izq');
    const distance = page.getByLabel('Distancia de la restricción');
    await click(distance);
    await distance.fill(String(EYE.radius));
    await distance.press('Enter');
    await tick();
    check('Pupila izq: Distance con target Blanco izq, 12 px y Closer', (await selectedText(page.getByLabel('Target de la restricción'))) === 'Blanco izq' && (await distance.inputValue()) === String(EYE.radius) && (await page.getByRole('button', { name: 'Closer', pressed: true }).count()) === 1);
  });

  // ============ Paso 9: el otro ojo ============
  await step('El otro ojo: Ctrl+D duplica el grupo con su restricción y se mueve a la derecha', async () => {
    await selectRow('Ojo izq');
    await press('Control+KeyD');
    const copy = treeRow('Ojo izq copy');
    await renameTreeRow(copy, 'Ojo der');
    await setField('Position', 'X', EYE.rightX);
    // Los hijos de la copia conservan los nombres del original: se renombran los de arriba (los de la copia).
    await renameTreeRow(treeRow('Pupila izq').first(), 'Pupila der');
    await renameTreeRow(treeRow('Blanco izq').first(), 'Blanco der');
    await selectRow('Pupila der');
    const target = await selectedText(page.getByLabel('Target de la restricción'));
    check('La restricción de la copia apunta al blanco de la copia (no al del ojo izquierdo)', target === 'Blanco der', target);
    await selectRow('Pupila izq');
    check('Y la del original sigue en su blanco', (await selectedText(page.getByLabel('Target de la restricción'))) === 'Blanco izq');
    await selectRow('Ojo der');
    check('Ojo der en x = 240', (await readField('Position', 'X')) === String(EYE.rightX));
  });

  // ============ Paso 10: los párpados ============
  await step('Los párpados: dos elipses del color de la cabeza, en un grupo con Scale Y a 0', async () => {
    await drawShape({ tool: { key: 'KeyO' }, defaultName: 'Ellipse', name: 'Párpado izq', from: [130, 160], to: [190, 230], size: [58, 70], position: [EYE.leftX, EYE.y], fill: INK });
    await press('Control+KeyD');
    await renameTreeRow(treeRow('Párpado izq copy'), 'Párpado der');
    await setField('Position', 'X', EYE.rightX);
    await selectRow('Párpado izq');
    await selectRow('Párpado der', ['Control']);
    await press('Control+KeyG');
    await renameTreeRow(treeRow('Group'), 'Párpados');
    // Abiertos: el grupo no se ve (escala 0). Al parpadear crece hasta tapar el ojo y vuelve a 0.
    await setField('Scale', 'Y', 0);
    check('Párpados agrupa los dos párpados y está plegado (Scale Y = 0 %)', (await readField('Scale', 'Y')) === '0' && (await readField('Position', 'X')) === '200', `escala Y ${await readField('Scale', 'Y')} %, X ${await readField('Position', 'X')}`);
  });

  // ============ Paso 11: la nariz ============
  await step('La nariz: una elipse pequeña naranja', async () => {
    await drawShape({ tool: { key: 'KeyO' }, defaultName: 'Ellipse', name: 'Nariz', from: [190, 215], to: [210, 230], size: [16, 11], position: [200, 226], fill: NOSE });
    check('Nariz naranja de 16 x 11', (await readField('Size', 'W')) === '16');
  });

  // ============ Paso 12: los bigotes ============
  await step('Los bigotes: un rectángulo fino, duplicado y girado; el otro lado es el grupo reflejado', async () => {
    await drawShape({ tool: { key: 'KeyR' }, defaultName: 'Rectangle', name: 'Bigote 1', from: [60, 220], to: [110, 226], size: [50, 3], corner: 1.5, position: [84, 224], rotation: 12, fill: INK });
    for (const [n, y, rotation] of [
      [2, 235, 0],
      [3, 246, -12],
    ]) {
      await press('Control+KeyD');
      await renameTreeRow(treeRow(`Bigote ${n - 1} copy`), `Bigote ${n}`);
      await setField('Position', 'Y', y);
      await setField('Rotation', '°', rotation);
    }
    await selectRow('Bigote 3');
    await selectRow('Bigote 1', ['Shift']);
    await press('Control+KeyG');
    await renameTreeRow(treeRow('Group'), 'Bigotes izq');
    const left = await getTransform();
    await press('Control+KeyD');
    await renameTreeRow(treeRow('Bigotes izq copy'), 'Bigotes der');
    await setField('Position', 'X', Math.round((ARTBOARD.size - left.x) * 100) / 100);
    await setField('Scale', 'X', -100);
    check('Bigotes der: el grupo reflejado (Scale X = -100 %) al otro lado de la cara', (await readField('Scale', 'X')) === '-100' && Math.abs(Number(await readField('Position', 'X')) + left.x - ARTBOARD.size) < 0.1, `izq ${left.x}, der ${await readField('Position', 'X')}`);
  });

  // ============ Paso 13: el grupo Cabeza ============
  await step('Todo lo de la cabeza en un grupo "Cabeza" (el cuerpo y la cola quedan fuera)', async () => {
    await selectRow('Oreja izq');
    await selectRow('Bigotes der', ['Shift']);
    await press('Control+KeyG');
    await renameTreeRow(treeRow('Group'), 'Cabeza');
    const names = await treeNames();
    check(
      'Jerarquía: Cabeza (orejas, cara, ojos, párpados, nariz y bigotes), Cuerpo, Cola y Sombra',
      names.join(',') ===
        'Cabeza,Bigotes der,Bigote 3,Bigote 2,Bigote 1,Bigotes izq,Bigote 3,Bigote 2,Bigote 1,Nariz,Párpados,Párpado der,Párpado izq,Ojo der,Pupila der,Blanco der,Ojo izq,Pupila izq,Blanco izq,Cara,Oreja der,Oreja izq,Cuerpo,Cola,Sombra',
      names.join(','),
    );
  });

  // ============ Paso 14: respiración, primera parte (preset Float) ============
  await step('Tab para Animate y el preset Float en la cabeza: la animación Respirar', async () => {
    await press('Tab', 400);
    await frameArtboard();
    await selectRow('Cabeza');
    await click(page.getByRole('button', { name: 'Presets', exact: true }));
    await click(page.locator('.menu__item', { hasText: /^Float/ }));
    await sidebarTab('Animations');
    await renameListRow('animation', 'Float - Cabeza', 'Respirar');
    check('El preset crea Respirar: 2 s, 60 fps, en bucle, con 3 keys de Y en Cabeza', (await animationMeta('Respirar')) === '2.00 s · 60 fps · Loop' && (await keyframes().count()) === 3);
  });

  // ============ Paso 15: respiración, segunda parte (el cuerpo) ============
  await step('Respirar también estira el cuerpo: Scale Y 100 % > 104 % > 100 % y Cubic', async () => {
    await selectRow('Cuerpo');
    await setCurrentFrame(0);
    await click(keyButton('scaleY'));
    await setCurrentFrame(FRAMES.breath / 2);
    await setField('Scale', 'Y', 104);
    await setCurrentFrame(FRAMES.breath);
    await setField('Scale', 'Y', 100);
    check('El cuerpo tiene 3 keys de Scale Y (frames 0, 60 y 120)', (await keyframes().count()) === 6);
    const count = await easeAllKeys();
    check('Todas las keys de la respiración (3 de la cabeza y 3 del cuerpo) son Cubic', count === 6 && (await page.locator('.interpolation [aria-pressed="true"]').textContent()) === 'Cubic', `${count} keys`);
    await setCurrentFrame(0);
  });

  // ============ Paso 16: la cola ============
  await step('La cola: Timeline nueva, Ping-Pong y la cola se mece de -10° a 12°', async () => {
    await addTimeline('Cola');
    await setTimeline('Duration', FRAMES.tail);
    await click(page.locator('.timeline').getByRole('button', { name: 'Ping-Pong' }));
    await selectRow('Cola');
    await setCurrentFrame(0);
    await setField('Rotation', '°', -10);
    await setCurrentFrame(FRAMES.tail);
    await setField('Rotation', '°', 12);
    check('Cola: 1.50 s, 60 fps, Ping-Pong y 2 keys de Rotation', (await animationMeta('Cola')) === '1.50 s · 60 fps · Ping-Pong' && (await keyframes().count()) === 2, await animationMeta('Cola'));
    await easeAllKeys();
    check('Las dos keys son Cubic', (await page.locator('.interpolation [aria-pressed="true"]').textContent()) === 'Cubic');
    await setCurrentFrame(0);
  });

  // ============ Paso 17: el parpadeo ============
  await step('El parpadeo: cada 4 s los párpados se cierran y se abren', async () => {
    await addTimeline('Parpadeo');
    await setTimeline('Duration', FRAMES.blink);
    await selectRow('Párpados');
    await setCurrentFrame(0);
    await click(keyButton('scaleY'));
    await setCurrentFrame(200);
    await click(keyButton('scaleY'));
    await setCurrentFrame(208);
    await setField('Scale', 'Y', 100);
    await setCurrentFrame(216);
    await setField('Scale', 'Y', 0);
    check('Parpadeo: 4 s en bucle con 4 keys de Scale Y en Párpados (0 %, 0 %, 100 %, 0 %)', (await animationMeta('Parpadeo')) === '4.00 s · 60 fps · Loop' && (await keyframes().count()) === 4, await animationMeta('Parpadeo'));
    await setCurrentFrame(208);
    await page.keyboard.press('Escape');
    await shot('ojos-cerrados');
    await setCurrentFrame(0);
  });

  // ============ Paso 18: la State Machine con una layer por animación ============
  await step('State Machine con tres layers a la vez: Respirar, Cola y Parpadeo', async () => {
    await page.keyboard.press('Escape');
    await sidebarTab('Animations');
    await click(page.getByRole('button', { name: '+ State Machine' }));
    await renameListRow('stateMachine', 'State Machine 1', 'Gato');
    check('La máquina nueva trae la primera animación (Respirar) unida a Entry', (await node('Respirar').count()) === 1 && (await (await edge('Entry', 'Respirar')).count()) === 1);
    await renameLayer('Respirar');
    for (const name of ['Cola', 'Parpadeo']) {
      await click(page.getByRole('button', { name: 'Añadir layer' }));
      await renameLayer(name);
      await click(page.getByRole('button', { name: 'Añadir estado' }));
      await click(page.getByRole('menuitem', { name, exact: true }));
      await connect('Entry', name);
      check(`Layer ${name}: Entry > ${name}`, (await (await edge('Entry', name)).count()) === 1);
    }
    const layers = await page.locator('.sm-layers [role="tab"]').allTextContents();
    check('Tres layers: Respirar, Cola y Parpadeo', layers.map((l) => l.trim()).join(',') === 'Respirar,Cola,Parpadeo', layers.join(','));
  });

  // ============ Paso 19: el listener Pointer Move ============
  await step('Listener Pointer Move con el artboard de target y una acción Align Target por pupila', async () => {
    await page.mouse.move(VIEWPORT.width - 5, VIEWPORT.height / 2);
    await click(page.locator('.sm-panel__side').getByRole('tab', { name: 'Listeners' }));
    await click(page.locator('.sm-panel__side').getByRole('button', { name: '+ Listener' }));
    const name = page.getByLabel('Nombre del listener');
    await click(name);
    await name.fill('Seguir al ratón');
    await name.press('Enter');
    await page.getByLabel('Evento del listener').selectOption('pointerMove');
    await selectText(page.getByLabel('Target del listener'), 'Gato (artboard)');
    for (const pupil of ['Pupila izq', 'Pupila der']) {
      await click(page.getByRole('button', { name: 'Añadir acción' }));
      await click(page.getByRole('menuitem', { name: /^Align Target/ }));
      await selectText(page.getByLabel('Target de Align Target').last(), pupil);
    }
    const event = await selectedText(page.getByLabel('Evento del listener'));
    const target = await selectedText(page.getByLabel('Target del listener'));
    const aligned = await page.getByLabel('Target de Align Target').evaluateAll((els) => els.map((el) => el.options[el.selectedIndex].text.trim()));
    check('Listener: Pointer Move sobre el artboard con Align Target en Pupila izq y Pupila der', event === 'Pointer Move' && target === 'Gato (artboard)' && aligned.join(',') === 'Pupila izq,Pupila der', `${event}, ${target}, ${aligned}`);
  });

  // ============ Paso 20: Play SM y las nueve miradas ============
  await step('Play SM: los ojos siguen al ratón en las 8 direcciones y en el centro', async () => {
    await page.mouse.move(VIEWPORT.width - 5, VIEWPORT.height / 2);
    await click(page.getByRole('button', { name: 'Play SM' }));
    await tick(500);
    check('Play SM arranca las tres layers: Respirar, Cola y Parpadeo en marcha', (await graph.locator('.sm-node--active').count()) >= 1);
    // Reposo, sin puntero sobre el Stage: las pupilas en el centro de su ojo.
    const rest = await measureEyes();
    const s = (rest[1].cx - rest[0].cx) / (EYE.rightX - EYE.leftX);
    check('En reposo cada pupila está en el centro de su ojo', rest.every((eye) => eye.pupil && Math.hypot(eye.pupil.x - eye.cx, eye.pupil.y - eye.cy) < 1.2 * s), rest.map((eye) => `${((eye.pupil.x - eye.cx) / s).toFixed(2)}, ${((eye.pupil.y - eye.cy) / s).toFixed(2)}`).join(' | '));
    const mid = { x: (rest[0].cx + rest[1].cx) / 2, y: (rest[0].cy + rest[1].cy) / 2 };
    const pupilArea = Math.PI * (EYE.pupil[0] / 2) * (EYE.pupil[1] / 2);
    const gazes = [];
    const lookAt = async (label, x, y) => {
      await glide(x, y);
      await page.mouse.move(x + 1, y);
      await page.mouse.move(x, y);
      await tick(50);
      let eyes = await measureEyes();
      // Durante un parpadeo el párpado tapa el ojo y cambia el área oscura: se espera a que termine para medir.
      for (let i = 0; i < 40 && eyes.some((eye) => !eye?.pupil || Math.abs(eye.pupil.area / (s * s) / pupilArea - 1) > 0.1); i++) {
        await page.mouse.move(x + 1, y);
        await page.mouse.move(x, y);
        await tick(120);
        eyes = await measureEyes();
      }
      // Sin pupila medible (fuera del blanco o tapada) la mirada falla con su FALLO y el tutorial sigue.
      if (eyes.some((eye) => !eye?.pupil)) return null;
      const rows = eyes.map((eye) => {
        const dx = x - eye.cx;
        const dy = y - eye.cy;
        const distance = Math.hypot(dx, dy);
        const limit = EYE.radius * s;
        const k = distance > limit ? limit / distance : 1;
        const wanted = [dx * k, dy * k];
        const got = [eye.pupil.x - eye.cx, eye.pupil.y - eye.cy];
        const turn = Math.abs(Math.atan2(got[0] * dy - got[1] * dx, got[0] * dx + got[1] * dy)) * (180 / Math.PI);
        return { got: got.map((v) => v / s), wanted: wanted.map((v) => v / s), error: Math.hypot(got[0] - wanted[0], got[1] - wanted[1]) / s, reach: Math.hypot(...got) / s,
          under: Math.hypot(eye.pupil.x - x, eye.pupil.y - y) / s, area: eye.pupil.area / (s * s) / pupilArea, turn, far: distance > limit + 20 * s };
      });
      gazes.push({ label, pointer: [Math.round((x - mid.x) / s), Math.round((y - mid.y) / s)], rows });
      return rows;
    };
    // La cabeza respira mientras se mide (hasta unos 12 px/s): entre el evento del puntero y la captura el ojo se mueve y el
    // puntero no, de ahí la tolerancia de 2,5 px de pantalla (el radio de la pupila son 13 px).
    for (const [label, dx, dy] of GAZES) {
      const rows = await lookAt(label, mid.x + dx * s, mid.y + dy * s);
      if (!rows) {
        check(`Mirada ${label}: las dos pupilas van hacia el puntero y no salen del ojo`, false, 'no se encuentra una pupila entera dentro del blanco del ojo');
        continue;
      }
      await pause(500);
      await shot(`mirada-${slug(label)}`);
      const worst = Math.max(...rows.map((r) => r.error));
      const reach = Math.max(...rows.map((r) => r.reach));
      check(
        `Mirada ${label}: las dos pupilas van hacia el puntero y no salen del ojo`,
        worst < 2.5 && reach < EYE.radius + 1.5 && rows.every((r) => r.area > 0.85 && r.area < 1.15 && (!r.far || r.turn < 4)),
        `error máx. ${worst.toFixed(2)} px, desplazamiento ${rows.map((r) => `${r.got[0].toFixed(1)}, ${r.got[1].toFixed(1)}`).join(' | ')}`,
      );
    }
    const onEye = gazes.at(-1)?.label === GAZES.at(-1)[0] ? gazes.at(-1).rows[0] : null;
    check('Con el puntero dentro del radio del ojo izquierdo, su pupila queda justo bajo el puntero', onEye !== null && onEye.under < 2.5, onEye ? `${onEye.under.toFixed(2)} px del puntero` : 'sin medida');
    summary.gazes = gazes;
    await glide(VIEWPORT.width - 5, VIEWPORT.height / 2);
    await click(page.getByRole('button', { name: 'Stop SM' }));
    await tick(200);
    const stopped = await measureEyes();
    check('Stop SM devuelve las pupilas al centro (el diseño no se tocó)', stopped.every((eye) => eye.pupil && Math.hypot(eye.pupil.x - eye.cx, eye.pupil.y - eye.cy) < 1.2 * s));
  });
  // ============ Paso 21: guardar ============
  await step('File > Save guarda el documento en un .anim.json', async () => {
    await click(page.getByRole('button', { name: 'File', exact: true }));
    const download = page.waitForEvent('download');
    await click(page.getByRole('button', { name: /^Save(?! As)/ }));
    await (await download).saveAs(SAVED);
    if (process.env.UPDATE_EXAMPLES === '1') await copyFile(SAVED, EXAMPLE);
    const document = JSON.parse(await readFile(SAVED, 'utf8')).document;
    const artboard = document.artboards[0];
    const machine = artboard.stateMachines[0];
    const nodes = new Map();
    const walk = (list) => list.forEach((node) => (nodes.set(node.name, node), node.children && walk(node.children)));
    walk(artboard.children);
    const pupils = ['Pupila izq', 'Pupila der'].map((name) => nodes.get(name));
    const whites = ['Blanco izq', 'Blanco der'].map((name) => nodes.get(name));
    const listener = machine.listeners[0];
    check('El archivo guardado es el artboard Gato de 400 x 400', artboard.name === 'Gato' && artboard.width === 400 && artboard.height === 400);
    check(
      'Tres animaciones: Respirar (120, loop), Cola (90, pingPong) y Parpadeo (240, loop)',
      artboard.animations.map((a) => `${a.name}:${a.durationFrames}:${a.loop}`).join(',') === 'Respirar:120:loop,Cola:90:pingPong,Parpadeo:240:loop',
      artboard.animations.map((a) => `${a.name}:${a.durationFrames}:${a.loop}`).join(','),
    );
    check('La State Machine tiene las layers Respirar, Cola y Parpadeo', machine.layers.map((l) => l.name).join(',') === 'Respirar,Cola,Parpadeo');
    check(
      'El listener es Pointer Move sobre el artboard, con Align Target en cada pupila',
      machine.listeners.length === 1 && listener.event === 'pointerMove' && listener.targetId === artboard.id && listener.actions.map((a) => `${a.type}:${a.targetId}`).join(',') === pupils.map((p) => `alignTarget:${p.id}`).join(','),
    );
    check(
      'Cada pupila lleva un Distance Closer de 12 px hacia el blanco de su ojo',
      pupils.every((pupil, i) => pupil.constraints?.length === 1 && pupil.constraints[0].kind === 'distance' && pupil.constraints[0].mode === 'closer' && pupil.constraints[0].distance === EYE.radius && pupil.constraints[0].targetId === whites[i].id),
    );
    check('Ninguna animación toca las pupilas (solo el listener las mueve)', artboard.animations.every((a) => a.tracks.every((track) => !pupils.some((p) => p.id === track.nodeId))));
    summary.signature = signatureOf(document);
    log(`Firma del documento (sin ids): ${summary.signature}`);
  });

  // ============ Paso 22: exportar a .riv ============
  await step('File > Export .riv descarga el archivo para el runtime de Rive', async () => {
    await click(page.getByRole('button', { name: 'File', exact: true }));
    const download = page.waitForEvent('download');
    await click(page.getByRole('button', { name: /^Export \.riv/ }));
    await (await download).saveAs(RIV);
    await tick(300);
    check('El exportador no avisa de nada (listener, Align Target y restricciones de Distance entran en el .riv)', (await page.locator('.toast').count()) === 1 && (await page.locator('.toast--error').count()) === 0, (await page.locator('.toast').allTextContents()).join(' | '));
    check('Se descarga gato.riv', (await stat(RIV)).size > 1000, `${(await stat(RIV)).size} bytes`);
    rivExported = true;
  });
} catch (error) {
  await page.screenshot({ path: path.join(OUT, 'tutorial-fallo.png') }).catch(() => {});
  check('El recorrido llega al final sin excepciones', false, String(error.stack ?? error.message).split('\n').slice(0, 4).join(' | '));
}

check('Sin errores de página', errors.length === 0, errors.join(' | '));
const processFrames = await processRecording?.stop();
await context.close();

// ---------- vídeo del proceso ----------
if (processFrames) {
  try {
    await encodeFrames(processFrames, PROCESS_MP4, { fps: VIDEO.processFps, codec: H264 });
    const { size } = await stat(PROCESS_MP4);
    summary.media = { ...summary.media, 'tutorial-gato.mp4': size };
    check('Vídeo del proceso con el cursor falso y un rótulo por paso', size > 100_000, `${processFrames.frames.length} fotogramas, ${megabytes(size)}`);
  } catch (error) {
    check('Vídeo del proceso', false, error.message);
  }
}

// ---------- el .riv en el runtime oficial de Rive ----------
/** Se ejecuta en el navegador con el runtime y el .riv: animaciones sin puntero y miradas con el puntero en cada posición. */
async function inRuntime({ bytes, measureSource, gazes, names }) {
  const { default: RiveCanvas } = await import('/canvas_advanced.mjs');
  const rive = await RiveCanvas({ locateFile: () => '/rive.wasm' });
  const file = await rive.load(new Uint8Array(bytes));
  if (!file) return { loaded: false };
  const worldOf = (artboard, name) => {
    const m = artboard.node(name).worldTransform();
    const result = [m.xx, m.xy, m.yx, m.yy, m.tx, m.ty];
    m.delete?.();
    return result;
  };

  // Sin puntero: respiración, cola en ping-pong y parpadeo.
  const first = file.artboardByName('Gato');
  const counts = { animations: first.animationCount(), machines: first.stateMachineCount() };
  const playing = new rive.StateMachineInstance(first.stateMachineByIndex(0), first);
  playing.advanceAndApply(0);
  let time = 0;
  const sampleAt = (seconds) => {
    while (time < seconds - 1e-6) {
      playing.advanceAndApply(1 / 60);
      time += 1 / 60;
    }
    const tail = worldOf(first, 'Cola');
    return { seconds, headY: worldOf(first, 'Cabeza')[5], bodyScaleY: worldOf(first, 'Cuerpo')[3], tailDegrees: (Math.atan2(tail[1], tail[0]) * 180) / Math.PI, eyelidsScaleY: worldOf(first, 'Párpados')[3] };
  };
  const samples = [0, 1, 1.5, 2, 3, 208 / 60, 3.8].map(sampleAt);

  // Con el puntero: Pointer Move > Align Target + Distance.
  const artboard = file.artboardByName('Gato');
  const machine = new rive.StateMachineInstance(artboard.stateMachineByIndex(0), artboard);
  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 400;
  canvas.getContext('2d', { willReadFrequently: true });
  const renderer = rive.makeRenderer(canvas, false);
  const paint = () => {
    renderer.clear();
    renderer.save();
    renderer.align(rive.Fit.none, rive.Alignment.topLeft, { minX: 0, minY: 0, maxX: 400, maxY: 400 }, artboard.bounds);
    artboard.draw(renderer);
    renderer.restore();
    renderer.flush();
    rive.resolveAnimationFrame();
  };
  const measure = new Function(`return (${measureSource})`)();
  machine.advanceAndApply(0);
  const point = (name) => worldOf(artboard, name).slice(4);
  const mid = [(point(names.whites[0])[0] + point(names.whites[1])[0]) / 2, (point(names.whites[0])[1] + point(names.whites[1])[1]) / 2];
  const rows = gazes.map(([label, dx, dy]) => {
    const pointer = [mid[0] + dx, mid[1] + dy];
    machine.pointerMove(pointer[0], pointer[1], 0);
    machine.advanceAndApply(0);
    paint();
    return { label, pointer, pupils: names.pupils.map(point), whites: names.whites.map(point), pixels: measure(canvas, 1) };
  });
  return { loaded: true, counts, samples, rows };
}

if (rivExported) {
  const runtimeVersion = JSON.parse(readFileSync(path.join(RUNTIME_DIR, 'package.json'), 'utf8')).version;
  const runtimePage = await browser.newPage();
  const runtimeErrors = [];
  runtimePage.on('pageerror', (e) => runtimeErrors.push(e.message));
  runtimePage.on('console', (m) => m.type() === 'error' && runtimeErrors.push(m.text()));
  const origin = 'http://riv.local';
  const served = {
    '/': { body: '<!doctype html><canvas id="c"></canvas>', type: 'text/html' },
    '/canvas_advanced.mjs': { body: readFileSync(path.join(RUNTIME_DIR, 'canvas_advanced.mjs')), type: 'text/javascript' },
    '/rive.wasm': { body: readFileSync(path.join(RUNTIME_DIR, 'rive.wasm')), type: 'application/wasm' },
  };
  try {
    await runtimePage.route(`${origin}/**`, (route) => {
      const file = served[new URL(route.request().url()).pathname];
      return file ? route.fulfill({ status: 200, contentType: file.type, body: file.body }) : route.fulfill({ status: 404, body: '' });
    });
    await runtimePage.goto(`${origin}/`);
    const observed = await runtimePage.evaluate(inRuntime, {
      bytes: [...(await readFile(RIV))],
      measureSource: String(EYES_FROM_CANVAS),
      gazes: GAZES,
      names: { pupils: ['Pupila izq', 'Pupila der'], whites: ['Blanco izq', 'Blanco der'] },
    });
    log(`--- Runtime: @rive-app/canvas-advanced ${runtimeVersion}`);
    check('El runtime de Rive carga el .riv del gato', observed.loaded);
    if (observed.loaded) {
      check('Una State Machine y tres animaciones en el .riv', observed.counts.machines === 1 && observed.counts.animations === 3, JSON.stringify(observed.counts));
      const [t0, t1, t15, t2, t3, tBlink, tOpen] = observed.samples;
      const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
      check('Runtime, respiración: la cabeza sube 8 px a 1 s y vuelve a 2 s; el cuerpo se estira un 4 %', near(t1.headY, t0.headY - 8, 0.3) && near(t2.headY, t0.headY, 0.3) && near(t1.bodyScaleY, 1.04, 0.005), `cabeza ${t0.headY.toFixed(2)} > ${t1.headY.toFixed(2)} > ${t2.headY.toFixed(2)}, cuerpo x${t1.bodyScaleY.toFixed(3)}`);
      check('Runtime, cola: -10 grados, 12 a los 1,5 s y otra vez -10 a los 3 s (ping-pong)', near(t0.tailDegrees, -10, 0.3) && near(t15.tailDegrees, 12, 0.3) && near(t3.tailDegrees, -10, 0.3), `${t0.tailDegrees.toFixed(2)}, ${t15.tailDegrees.toFixed(2)}, ${t3.tailDegrees.toFixed(2)} grados`);
      check('Runtime, parpadeo: párpados plegados, cerrados del todo a los 3,47 s y plegados otra vez a los 3,8 s', near(t0.eyelidsScaleY, 0, 0.01) && near(tBlink.eyelidsScaleY, 1, 0.01) && near(tOpen.eyelidsScaleY, 0, 0.01), `${t0.eyelidsScaleY.toFixed(3)}, ${tBlink.eyelidsScaleY.toFixed(3)}, ${tOpen.eyelidsScaleY.toFixed(3)}`);
      let worstWorld = 0;
      let worstPixels = 0;
      let worstReach = 0;
      for (const row of observed.rows) {
        row.pupils.forEach((pupil, i) => {
          const center = row.whites[i];
          const dx = row.pointer[0] - center[0];
          const dy = row.pointer[1] - center[1];
          const distance = Math.hypot(dx, dy);
          const k = distance > EYE.radius ? EYE.radius / distance : 1;
          worstWorld = Math.max(worstWorld, Math.hypot(pupil[0] - (center[0] + dx * k), pupil[1] - (center[1] + dy * k)));
          worstReach = Math.max(worstReach, Math.hypot(pupil[0] - center[0], pupil[1] - center[1]) - EYE.radius);
          const eye = row.pixels[i];
          worstPixels = Math.max(worstPixels, eye?.pupil ? Math.hypot(eye.pupil.x - eye.cx - dx * k, eye.pupil.y - eye.cy - dy * k) : 99);
        });
      }
      check(`Runtime: con el puntero en ${observed.rows.length} posiciones (8 direcciones, centro y sobre el ojo) cada pupila queda donde manda Align Target + Distance`, worstWorld < 0.05, `error máx. ${worstWorld.toExponential(2)} px en la matriz de mundo`);
      check('Runtime: la pupila nunca sale del radio de 12 px de su ojo', worstReach < 0.05, `exceso máx. ${worstReach.toFixed(4)} px`);
      check('Runtime: los píxeles dibujados por Rive tienen la pupila donde dice la matriz', worstPixels < 1, `error máx. ${worstPixels.toFixed(2)} px (resolución de la medición)`);
      summary.runtime = { version: runtimeVersion, worstWorldError: worstWorld, worstPixelError: worstPixels };
    }
    check('Runtime sin errores en la consola', runtimeErrors.length === 0, runtimeErrors.join(' | '));
  } catch (error) {
    check('El .riv se comprueba en el runtime de Rive', false, String(error.stack ?? error.message).split('\n').slice(0, 3).join(' | '));
  }
  await runtimePage.close();
}

// ---------- clip final: el gato terminado en Play SM con el ratón moviéndose ----------
if (rivExported && !RAPIDO) {
  try {
    const clipContext = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
    await clipContext.addInitScript(installFakeCursor);
    const clipPage = await clipContext.newPage();
    const clipErrors = [];
    clipPage.on('pageerror', (e) => clipErrors.push(e.message));
    await clipPage.goto(APP_URL);
    await clipPage.evaluate(() => localStorage.clear());
    await clipPage.reload();
    await clipPage.waitForSelector('.stage canvas');
    await clipPage.getByRole('button', { name: 'File', exact: true }).click();
    const chooser = clipPage.waitForEvent('filechooser');
    await clipPage.getByRole('button', { name: /^Open/ }).click();
    await (await chooser).setFiles(SAVED);
    await clipPage.getByText('abierto').first().waitFor();
    await clipPage.getByRole('button', { name: 'Cerrar aviso' }).click().catch(() => {});
    await clipPage.getByRole('button', { name: 'Animate', exact: true }).click();
    await clipPage.locator('.list-row[data-kind="stateMachine"]').first().click();
    await clipPage.locator('.sm-graph').waitFor();
    await clipPage.mouse.move(VIEWPORT.width - 5, VIEWPORT.height / 2);
    await clipPage.keyboard.press('Escape');
    await clipPage.keyboard.press('KeyF');
    await clipPage.waitForTimeout(500);
    const canvasBox = await clipPage.locator('.stage canvas').boundingBox();
    const zoom = Number((await clipPage.locator('.stage__zoom').textContent()).replace(/[^\d]/g, '')) / 100;
    const side = Math.round(ARTBOARD.size * zoom);
    const region = { x: Math.round(canvasBox.x + canvasBox.width / 2 - side / 2), y: Math.round(canvasBox.y + canvasBox.height / 2 - side / 2), width: side - (side % 2), height: side - (side % 2) };
    const toScreen = ([x, y]) => ({ x: region.x + (x / ARTBOARD.size) * side, y: region.y + (y / ARTBOARD.size) * side });
    await clipPage.getByRole('button', { name: 'Play SM' }).click();
    // Se graba solo la zona del artboard: el gato y el cursor falso, sin el editor alrededor.
    const clipRecording = await startRecording(clipPage, 'clip', { region, type: 'png' });
    const recordingStart = Date.now();
    await clipPage.waitForTimeout(300);
    let current = { x: VIEWPORT.width - 5, y: VIEWPORT.height / 2 };
    const sweep = async (target, ms) => {
      const from = current;
      const started = Date.now();
      for (let t = 0; t < 1; ) {
        t = Math.min(1, (Date.now() - started) / ms);
        const eased = (1 - Math.cos(t * Math.PI)) / 2;
        await clipPage.mouse.move(from.x + (target.x - from.x) * eased, from.y + (target.y - from.y) * eased);
        await clipPage.waitForTimeout(16);
      }
      current = target;
    };
    // Entra por la derecha, rodea la cara, pasa sobre cada ojo y vuelve a salir.
    for (const [point, ms] of [
      [[392, 190], 700],
      [[330, 50], 650],
      [[200, 30], 600],
      [[70, 70], 650],
      [[24, 196], 600],
      [[110, 320], 700],
      [[200, 370], 600],
      [[310, 330], 600],
      [[372, 230], 600],
      [[250, 196], 650],
      [[160, 196], 500],
      [[120, 110], 600],
    ]) {
      await sweep(toScreen(point), ms);
    }
    const seconds = (Date.now() - recordingStart) / 1000;
    const clipFrames = await clipRecording.stop();
    await clipContext.close();
    check('Sin errores de página en la grabación del clip', clipErrors.length === 0, clipErrors.join(' | '));
    await encodeFrames(clipFrames, CLIP_MP4, { fps: VIDEO.clipFps, codec: H264 });
    await encodeFrames(clipFrames, CLIP_GIF, { fps: VIDEO.clipFps, filter: 'split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', codec: ['-loop', '0'], tail: 0.9 });
    const sizes = { mp4: (await stat(CLIP_MP4)).size, gif: (await stat(CLIP_GIF)).size };
    check('Clip final del gato en Play SM, en MP4 y GIF', clipFrames.frames.length > seconds * 8, `${seconds.toFixed(1)} s, ${clipFrames.frames.length} fotogramas de ${region.width} x ${region.height} px; MP4 ${megabytes(sizes.mp4)}, GIF ${megabytes(sizes.gif)}`);
    summary.media = { ...summary.media, 'gato-clip.mp4': sizes.mp4, 'gato-clip.gif': sizes.gif };
    if (sizes.gif <= VIDEO.maxGifBytes && sizes.mp4 <= VIDEO.maxMp4Bytes) {
      await mkdir(MEDIA, { recursive: true });
      await copyFile(CLIP_MP4, path.join(MEDIA, 'tutorial-gato.mp4'));
      await copyFile(CLIP_GIF, path.join(MEDIA, 'tutorial-gato.gif'));
      log(`Clip copiado a docs/media/tutorial-gato.mp4 y .gif (pesan poco: ${megabytes(sizes.mp4)} y ${megabytes(sizes.gif)})`);
    } else {
      log(`El clip pesa demasiado para docs/media (GIF ${megabytes(sizes.gif)}, MP4 ${megabytes(sizes.mp4)}): se queda en evidence/tutorial-gato/`);
    }
  } catch (error) {
    check('Clip final', false, String(error.stack ?? error.message).split('\n').slice(0, 3).join(' | '));
  }
}

await browser.close();
await rm(FRAMES_DIR, { recursive: true, force: true });
summary.checks = results.filter((line) => /^(OK   |FALLO)/.test(line)).map((line) => line.slice(0, 5).trim());
await writeFile(path.join(OUT, 'resumen.json'), JSON.stringify(summary, null, 2));
await writeFile(path.join(OUT, 'tutorial-gato.log'), [...results, failed ? `FALLOS: ${failed}` : 'TODO OK'].join('\n'));
console.log(failed ? `\n${failed} comprobaciones fallidas` : '\nTodo OK');
process.exit(failed ? 1 : 0);