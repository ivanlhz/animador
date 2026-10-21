// Genera los medios del README (docs/media/): dos capturas hero en PNG y seis GIF
// grabados con interacciones reales en Chrome (ratón y teclado de Playwright).
// Playwright no pinta el cursor: se inyecta una flecha falsa que sigue los eventos
// del documento. Los fotogramas se capturan con page.screenshot en un bucle, con
// su marca de tiempo, y se remuestrean a fps constante al codificar.
//
// Uso: pnpm dev (en otra terminal) y después
//   node scripts\record-readme-media.mjs [demo ...]
// Sin argumentos genera todas. Demos: hero, drawAndInspect, timelineKeyframes,
// presets, stateMachine, textTool, previewAndExport.
//   ANIMADOR_URL  dirección del servidor (por defecto http://localhost:5280/).
//   CHROME_PATH   Chrome si no está en la ruta habitual.
//
// Codificador de GIF:
//   - Si hay ffmpeg en el PATH se usa ffmpeg (palettegen + paletteuse).
//   - Si no, GIF_TOOLS_DIR=<carpeta con node_modules de gifenc y pngjs>
//     (npm install --prefix <carpeta> gifenc pngjs) y se codifica en JS puro.
//   FORCE_GIFENC=1 obliga a usar gifenc aunque haya ffmpeg.
//
// Los fotogramas temporales van a la carpeta temporal del sistema; la salida final
// solo se escribe en docs/media/. Código de salida 1 si una demo falla o si un
// fichero supera el tamaño máximo.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile, stat } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const VIEWPORT = { width: 1440, height: 900 };
const OUT_DIR = path.resolve('docs', 'media');
const TMP_DIR = path.join(os.tmpdir(), 'animador-readme-media');
const EXAMPLES = path.resolve('examples');
const GIF = { fps: 12, width: 1120, colors: 256, tailHoldMs: 900, maxBytes: 3.5 * 1024 * 1024 };
const PNG_MAX_BYTES = 600 * 1024;
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
if (!executablePath) throw new Error('No se encuentra Chrome: define CHROME_PATH');

// ---------- cursor falso ----------

/** Se ejecuta en la página: flecha SVG que sigue al ratón, se encoge y suelta un aro al pulsar. */
const installFakeCursor = () => {
  const mount = () => {
    if (document.getElementById('fake-cursor')) return;
    const root = document.createElement('div');
    root.id = 'fake-cursor';
    root.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483647;display:none;';
    root.innerHTML =
      '<div data-ring style="position:absolute;left:-19px;top:-19px;width:38px;height:38px;border-radius:50%;border:3px solid rgba(59,130,246,.9);background:rgba(59,130,246,.25);opacity:0;transform:scale(.4);transition:opacity 120ms,transform 120ms"></div>' +
      '<svg data-arrow width="26" height="26" viewBox="0 0 26 26" style="position:absolute;left:-2px;top:-2px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.6));transform-origin:3px 3px;transition:transform 90ms">' +
      '<path d="M3 2 L3 20 L7.6 15.8 L10.8 23 L14 21.6 L10.8 14.6 L17 14.6 Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(root);
    const ring = root.querySelector('[data-ring]');
    const arrow = root.querySelector('[data-arrow]');
    const place = (event) => {
      root.style.display = 'block';
      root.style.transform = `translate(${event.clientX}px,${event.clientY}px)`;
    };
    const press = (down) => {
      ring.style.opacity = down ? '1' : '0';
      ring.style.transform = down ? 'scale(1)' : 'scale(.4)';
      arrow.style.transform = down ? 'scale(.85)' : 'scale(1)';
    };
    document.addEventListener('mousemove', place, true);
    document.addEventListener('mousedown', (event) => (place(event), press(true)), true);
    document.addEventListener('mouseup', () => press(false), true);
  };
  if (document.documentElement) mount();
  else document.addEventListener('DOMContentLoaded', mount);
  window.addEventListener('DOMContentLoaded', mount);
};

// ---------- sesión de navegador ----------

/** Deja el navegador como nuevo: localStorage y las copias de autoguardado de IndexedDB. */
const clearStorage = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        localStorage.clear();
        const open = indexedDB.open('animador', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('autosave');
        open.onerror = () => resolve();
        open.onsuccess = () => {
          const clear = open.result.transaction('autosave', 'readwrite').objectStore('autosave').clear();
          clear.onsuccess = clear.onerror = () => resolve();
        };
      }),
  );

/** Un navegador y un contexto nuevos por grabación: perfil limpio, sin copias recuperables. */
const openSession = async ({ cursor = true } = {}) => {
  const browser = await chromium.launch({ executablePath, headless: true });
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, acceptDownloads: true });
  if (cursor) await context.addInitScript(installFakeCursor);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => message.type() === 'error' && errors.push(`console: ${message.text()}`));
  await page.goto(URL);
  await clearStorage(page);
  await page.reload();
  await page.waitForSelector('.stage canvas');
  await page.waitForTimeout(500);
  return { browser, page, errors, pointer: { x: VIEWPORT.width - 40, y: VIEWPORT.height - 40 } };
};

/** Espera a que el canvas del Stage deje de cambiar de tamaño (al cambiar de modo se recoloca la vista). */
const waitForStableStage = async (page) => {
  let previous = null;
  for (let i = 0; i < 50; i++) {
    const current = JSON.stringify(await page.locator('.stage canvas').boundingBox());
    if (current === previous) break;
    previous = current;
    await page.waitForTimeout(50);
  }
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
};

/** Ayudantes de ratón y teclado lentos y legibles, con el cursor falso visible. */
const makeActor = (session) => {
  const { page, pointer } = session;
  const pause = (ms = 400) => page.waitForTimeout(ms);
  const glide = async (x, y, steps = 16) => {
    await page.mouse.move(x, y, { steps });
    pointer.x = x;
    pointer.y = y;
  };
  const center = async (locator) => {
    const box = await locator.boundingBox();
    if (!box) throw new Error('Elemento sin caja visible');
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const hover = async (locator, steps = 16) => {
    const point = await center(locator);
    await glide(point.x, point.y, steps);
    return point;
  };
  const click = async (locator, { steps = 16, settle = 200, after = 280 } = {}) => {
    await hover(locator, steps);
    await pause(settle);
    await page.mouse.down();
    await pause(110);
    await page.mouse.up();
    await pause(after);
  };
  /** Arrastra por una lista de puntos, con pausa al pulsar y al soltar. */
  const dragPath = async (points, { steps = 8, settle = 180 } = {}) => {
    await glide(points[0].x, points[0].y);
    await pause(settle);
    await page.mouse.down();
    await pause(120);
    for (const point of points.slice(1)) await glide(point.x, point.y, steps);
    await pause(150);
    await page.mouse.up();
    await pause(450);
  };
  const press = async (key, after = 450) => {
    await page.keyboard.press(key);
    await pause(after);
  };
  const type = async (text, delay = 90) => {
    await page.keyboard.type(text, { delay });
    await pause(300);
  };
  const stageCenter = async () => center(page.locator('.stage canvas'));
  return { pause, glide, center, hover, click, dragPath, press, type, stageCenter };
};

/** Abre un ejemplo con File > Open y el selector de archivos, como lo haría una persona. */
const openExample = async (session, actor, file, { visible = true } = {}) => {
  const { page } = session;
  const chooser = page.waitForEvent('filechooser');
  if (visible) {
    await actor.click(page.getByRole('button', { name: 'File' }));
    await actor.hover(page.locator('.menu__item', { hasText: 'Open' }).first());
    await actor.pause(350);
    await page.locator('.menu__item', { hasText: 'Open' }).first().click();
  } else {
    await page.getByRole('button', { name: 'File' }).click();
    await page.locator('.menu__item', { hasText: 'Open' }).first().click();
  }
  await (await chooser).setFiles(path.join(EXAMPLES, file));
  await page.getByText('abierto').first().waitFor();
  await waitForStableStage(page);
};

const inspectorSection = (page, title) => page.locator('.inspector section', { has: page.locator('h3', { hasText: new RegExp(`^${title}$`) }) });
const listRow = (page, kind, name) => page.locator(`.list-row[data-kind="${kind}"]`, { has: page.locator('.list-row__name', { hasText: new RegExp(`^${name}$`) }) });

// ---------- grabación de fotogramas y codificación ----------

/** Bucle de capturas con marca de tiempo; stop() devuelve los fotogramas. */
const startRecording = async (page, name) => {
  const dir = path.join(TMP_DIR, name);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const frames = [];
  const writes = [];
  let running = true;
  const loop = (async () => {
    for (let index = 0; running; index++) {
      const before = Date.now();
      const buffer = await page.screenshot({ type: 'png', caret: 'initial' });
      const file = path.join(dir, `f${String(index).padStart(5, '0')}.png`);
      frames.push({ file, time: (before + Date.now()) / 2 });
      writes.push(writeFile(file, buffer));
      await page.waitForTimeout(15);
    }
  })();
  return {
    dir,
    stop: async () => {
      running = false;
      await loop;
      await Promise.all(writes);
      return frames;
    },
  };
};

const hasFfmpeg = () => !process.env.FORCE_GIFENC && spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;

/** Duración de cada fotograma hasta el siguiente; el último se mantiene un momento antes del bucle. */
const frameDurations = (frames) => frames.map((frame, i) => (i + 1 < frames.length ? (frames[i + 1].time - frame.time) / 1000 : GIF.tailHoldMs / 1000));

const encodeWithFfmpeg = async (frames, dir, outPath) => {
  const durations = frameDurations(frames);
  const lines = frames.flatMap((frame, i) => [`file '${frame.file.replaceAll('\\', '/')}'`, `duration ${durations[i].toFixed(4)}`]);
  lines.push(`file '${frames[frames.length - 1].file.replaceAll('\\', '/')}'`);
  const list = path.join(dir, 'frames.txt');
  await writeFile(list, lines.join('\n'));
  const filter = `fps=${GIF.fps},scale=${GIF.width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${GIF.colors}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`;
  const run = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-vf', filter, '-loop', '0', outPath], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`ffmpeg falló: ${run.stderr}`);
};

/** Codificador de respaldo en JS puro: gifenc + pngjs desde GIF_TOOLS_DIR. */
const encodeWithGifenc = async (frames, outPath) => {
  const toolsDir = process.env.GIF_TOOLS_DIR;
  if (!toolsDir) throw new Error('No hay ffmpeg en el PATH: define GIF_TOOLS_DIR (carpeta con node_modules de gifenc y pngjs)');
  const require = createRequire(path.join(toolsDir, 'noop.js'));
  const { PNG } = require('pngjs');
  const gifenc = await import(pathToFileURL(require.resolve('gifenc')).href);
  const { GIFEncoder, quantize, applyPalette } = gifenc.default ?? gifenc;
  const first = PNG.sync.read(await readFile(frames[0].file));
  const outWidth = GIF.width;
  const outHeight = Math.round((first.height * outWidth) / first.width);
  /** Reducción bilineal a la anchura del GIF. */
  const resize = (png) => {
    const out = new Uint8ClampedArray(outWidth * outHeight * 4);
    const ratioX = png.width / outWidth;
    const ratioY = png.height / outHeight;
    for (let y = 0; y < outHeight; y++) {
      const sy = Math.min(png.height - 1.001, (y + 0.5) * ratioY - 0.5);
      const y0 = Math.max(0, Math.floor(sy));
      const fy = Math.max(0, sy - y0);
      for (let x = 0; x < outWidth; x++) {
        const sx = Math.min(png.width - 1.001, (x + 0.5) * ratioX - 0.5);
        const x0 = Math.max(0, Math.floor(sx));
        const fx = Math.max(0, sx - x0);
        for (let c = 0; c < 4; c++) {
          const at = (xx, yy) => png.data[(yy * png.width + xx) * 4 + c];
          const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
          const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
          out[(y * outWidth + x) * 4 + c] = top * (1 - fy) + bottom * fy;
        }
      }
    }
    return out;
  };
  // Paleta global a partir de fotogramas repartidos: sin paleta por fotograma el GIF pesa el triple.
  const samples = [];
  for (let i = 0; i < 8; i++) samples.push(resize(PNG.sync.read(await readFile(frames[Math.floor((i * (frames.length - 1)) / 7)].file))));
  const merged = new Uint8ClampedArray(samples.reduce((total, sample) => total + sample.length, 0));
  samples.reduce((offset, sample) => (merged.set(sample, offset), offset + sample.length), 0);
  // El último índice se reserva como transparente: los píxeles que no cambian entre fotogramas no se repiten.
  const palette = quantize(merged, GIF.colors - 1);
  palette.push([0, 0, 0]);
  const transparentIndex = palette.length - 1;
  let previous = null;
  const start = frames[0].time;
  const end = frames[frames.length - 1].time + GIF.tailHoldMs;
  const encoder = GIFEncoder();
  const delay = Math.round(1000 / GIF.fps);
  let cursor = 0;
  for (let t = start; t < end; t += delay) {
    while (cursor + 1 < frames.length && frames[cursor + 1].time <= t) cursor++;
    const rgba = resize(PNG.sync.read(await readFile(frames[cursor].file)));
    const indexed = applyPalette(rgba, palette);
    const shown = previous ? indexed.map((value, i) => (value === previous[i] ? transparentIndex : value)) : indexed;
    encoder.writeFrame(shown, outWidth, outHeight, { palette, delay, repeat: 0, transparent: previous !== null, transparentIndex, dispose: 1 });
    previous = indexed;
  }
  encoder.finish();
  await writeFile(outPath, Buffer.from(encoder.bytes()));
};

/** Cierra la grabación y escribe el GIF en docs/media/. Devuelve su descripción para el resumen. */
const finishGif = async (recording, fileName) => {
  const frames = await recording.stop();
  const outPath = path.join(OUT_DIR, fileName);
  await mkdir(OUT_DIR, { recursive: true });
  if (hasFfmpeg()) await encodeWithFfmpeg(frames, recording.dir, outPath);
  else await encodeWithGifenc(frames, outPath);
  const seconds = (frames[frames.length - 1].time - frames[0].time + GIF.tailHoldMs) / 1000;
  return { file: fileName, seconds, frames: frames.length, maxBytes: GIF.maxBytes, encoder: hasFfmpeg() ? 'ffmpeg' : 'gifenc' };
};

/** Falla la demo si hubo errores de página o de consola, o un toast de error. */
const assertClean = async (session) => {
  const toasts = await session.page.locator('.toast').allTextContents();
  const bad = toasts.filter((text) => /error|no se pudo|fall/i.test(text));
  if (session.errors.length || bad.length) throw new Error(`Errores en la grabación: ${[...session.errors, ...bad].join(' | ')}`);
  if ((await session.page.locator('[role="dialog"]', { hasText: /recuper/i }).count()) > 0) throw new Error('Salió el diálogo de recuperación');
};

/**
 * Abre una sesión limpia, ejecuta `setup` sin grabar, graba `body` y escribe el GIF.
 * Si algo falla se detiene la grabación y se propaga el error (sin GIF).
 */
const recordGif = async (name, fileName, body, { setup } = {}) => {
  const session = await openSession();
  const actor = makeActor(session);
  let recording;
  try {
    if (setup) await setup(session, actor);
    recording = await startRecording(session.page, name);
    await body(session, actor);
    await assertClean(session);
    return [await finishGif(recording, fileName)];
  } catch (error) {
    await recording?.stop().catch(() => {});
    throw error;
  } finally {
    await session.browser.close();
  }
};

// ---------- demos ----------

/** Capturas hero: el editor con el ejemplo del botón abierto, en tema oscuro y claro. */
const hero = async () => {
  const session = await openSession({ cursor: false });
  const { page } = session;
  const actor = makeActor(session);
  const results = [];
  try {
    await openExample(session, actor, 'boton-rive101.anim.json', { visible: false });
    await page.getByRole('button', { name: 'Animate', exact: true }).click();
    await page.waitForSelector('.bottom-panel .list-row');
    await listRow(page, 'animation', 'click').click();
    await page.getByRole('tab', { name: 'Hierarchy' }).click();
    await page.locator('.tree__row:not(.tree__row--artboard)', { has: page.locator('.tree__name', { hasText: /^click$/ }) }).click();
    await page.getByRole('button', { name: 'Cerrar aviso' }).click().catch(() => {});
    await waitForStableStage(page);
    await page.mouse.move(VIEWPORT.width - 5, VIEWPORT.height - 5);
    for (const theme of ['dark', 'light']) {
      await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
      await page.waitForTimeout(400);
      const outPath = path.join(OUT_DIR, `hero-${theme}.png`);
      await mkdir(OUT_DIR, { recursive: true });
      await page.screenshot({ path: outPath, type: 'png' });
      results.push({ file: `hero-${theme}.png`, maxBytes: PNG_MAX_BYTES, soft: true });
    }
    await assertClean(session);
  } finally {
    await session.browser.close();
  }
  return results;
};

/** Design: rectángulo, elipse y estrella, Fill con el selector de color y giro con el gizmo. */
const drawAndInspect = () =>
  recordGif('draw-and-inspect', 'draw-and-inspect.gif', async ({ page }, actor) => {
    const c = await actor.stageCenter();
    await actor.pause(500);

    await actor.press('KeyR', 400);
    await actor.dragPath([{ x: c.x - 120, y: c.y - 270 }, { x: c.x - 20, y: c.y - 210 }, { x: c.x + 40, y: c.y - 170 }]);

    // Fill desde el selector: muestra, tono y cuadrado de saturación
    await actor.click(inspectorSection(page, 'Fill').locator('.swatch').first());
    const hue = page.locator('.cp__range--hue');
    const hueBox = await hue.boundingBox();
    await actor.dragPath([{ x: hueBox.x + hueBox.width * 0.62, y: hueBox.y + hueBox.height / 2 }, { x: hueBox.x + hueBox.width * 0.9, y: hueBox.y + hueBox.height / 2 }], { steps: 14 });
    const sv = await page.locator('.cp__sv').boundingBox();
    await actor.dragPath([{ x: sv.x + sv.width * 0.5, y: sv.y + sv.height * 0.45 }, { x: sv.x + sv.width * 0.95, y: sv.y + sv.height * 0.12 }], { steps: 16 });
    await actor.pause(300);
    await actor.press('Escape', 300);

    await actor.press('KeyO', 300);
    await actor.dragPath([{ x: c.x - 140, y: c.y - 110 }, { x: c.x - 20, y: c.y - 20 }]);

    await actor.click(page.getByRole('button', { name: 'Star', exact: true }), { steps: 22 });
    const origin = { x: c.x + 30, y: c.y + 150 };
    await actor.dragPath([origin, { x: origin.x + 36, y: origin.y + 36 }]);

    // Gizmo de rotación: anillo de 92 px alrededor del origen (centro de la estrella)
    const ring = [-135, -110, -80, -50, -20].map((degrees) => ({ x: origin.x + 92 * Math.cos((degrees * Math.PI) / 180), y: origin.y + 92 * Math.sin((degrees * Math.PI) / 180) }));
    await actor.dragPath(ring, { steps: 6 });
    await actor.pause(800);
  });

/** Dibuja una forma sin grabar (preparación de las demos de Animate). */
const drawQuickShape = async (page, key, from, to, hex) => {
  await page.keyboard.press(key);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  if (hex) {
    await inspectorSection(page, 'Fill').locator('.swatch').first().click();
    await page.locator('.cp__hex').fill(hex);
    await page.locator('.cp__hex').press('Enter');
    await page.keyboard.press('Escape');
  }
  await page.waitForTimeout(200);
};

/** Animate: playhead, mover una forma para crear keys (rombos), volver a 0 y reproducir. */
const timelineKeyframes = () =>
  recordGif(
    'timeline-keyframes',
    'timeline-keyframes.gif',
    async ({ page }, actor) => {
      await actor.pause(600);
      await actor.click(page.getByRole('button', { name: 'Animate', exact: true }));
      await waitForStableStage(page);
      await actor.click(page.locator('.timeline').getByRole('button', { name: '+ Timeline' }).first());
      await waitForStableStage(page);
      // Escala del ruler (ver Timeline.tsx): x(frame) = track.x + 8 + frame * pixelsPerFrame
      const track = await page.locator('.timeline__ruler-track').boundingBox();
      const duration = Number(await page.locator('.timeline__control', { hasText: 'Duration' }).locator('input').inputValue());
      const frameX = (frame) => track.x + 8 + frame * ((track.width - 24) / duration);
      const rulerY = track.y + track.height / 2;
      const scrub = (from, to) => actor.dragPath([{ x: frameX(from), y: rulerY }, { x: frameX(to), y: rulerY }], { steps: 18 });
      // Posición en pantalla de la forma: el artboard está centrado en el canvas del Stage
      const canvas = await actor.stageCenter();
      const zoom = Number((await page.locator('.stage__zoom').textContent()).replace(/[^\d]/g, '')) / 100;
      const positionField = (axis) => page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: /^Position$/ }) }).locator('.number-field', { has: page.locator(`span:text-is("${axis}")`) }).locator('input');
      const shapeScreen = async () => ({
        x: canvas.x + (Number(await positionField('X').inputValue()) - 195) * zoom,
        y: canvas.y + (Number(await positionField('Y').inputValue()) - 422) * zoom,
      });

      // frame 0: primeras keys de Position desde el Inspector
      await actor.click(page.locator('.tree__row:not(.tree__row--artboard)').first());
      const start = await shapeScreen();
      await actor.click(page.locator('.inspector .key-btn[aria-label="Key x"]'));
      await actor.click(page.locator('.inspector .key-btn[aria-label="Key y"]'));
      // frame 30: se mueve la forma en el Stage y aparecen las keys
      await scrub(0, 30);
      const grab = { x: start.x + 16, y: start.y + 16 };
      await actor.dragPath([grab, { x: grab.x + 40, y: grab.y + 90 }, { x: grab.x + 90, y: grab.y + 170 }], { steps: 12 });
      // de vuelta al frame 0 (botón de inicio) y a reproducir
      await actor.click(page.locator('.timeline .icon-btn').first());
      await actor.pause(300);
      await actor.press('Space', 0);
      await actor.pause(2800);
      await actor.press('Space', 400);
    },
    {
      setup: async ({ page }) => {
        const c = await makeActor({ page, pointer: {} }).stageCenter();
        await drawQuickShape(page, 'KeyO', { x: c.x - 100, y: c.y - 200 }, { x: c.x - 20, y: c.y - 120 }, '#F43F5E');
        await page.keyboard.press('Escape');
      },
    },
  );

/** Presets: Bounce In sobre una capa, keys creadas y reproducción. */
const presets = () =>
  recordGif(
    'presets',
    'presets.gif',
    async ({ page }, actor) => {
      await actor.pause(700);
      await actor.click(page.locator('.tree__row:not(.tree__row--artboard)').first());
      await actor.click(page.getByRole('button', { name: 'Presets' }));
      await actor.hover(page.locator('.menu__item', { hasText: 'Pulse' }).first(), 14);
      await actor.pause(350);
      // El menú es largo: Bounce In queda más abajo y se desplaza dentro del propio menú.
      const bounce = page.locator('.menu__item', { hasText: 'Bounce In' }).first();
      await bounce.scrollIntoViewIfNeeded();
      await actor.pause(300);
      await actor.click(bounce, { steps: 14 });
      await waitForStableStage(page);
      await actor.pause(900);
      await actor.press('Space', 0);
      await actor.pause(1400);
      await actor.click(page.locator('.timeline .icon-btn').first(), { after: 200 });
      await actor.press('Space', 0);
      await actor.pause(1500);
    },
    {
      setup: async ({ page }) => {
        const c = await makeActor({ page, pointer: {} }).stageCenter();
        await drawQuickShape(page, 'KeyO', { x: c.x - 60, y: c.y - 60 }, { x: c.x + 60, y: c.y + 60 }, '#6366F1');
      },
    },
  );

/** State Machine del botón: Graph, Play SM, hover y clic con el ratón real. */
const stateMachine = () =>
  recordGif('state-machine', 'state-machine.gif', async (session, actor) => {
    const { page } = session;
    const graph = page.locator('.sm-graph');
    const waitActive = (name, timeout = 3000) =>
      page.waitForFunction((n) => [...document.querySelectorAll('.sm-node--active .sm-node__name')].some((el) => el.textContent === n), name, { timeout });
    await actor.pause(500);
    await openExample(session, actor, 'boton-rive101.anim.json');
    await actor.pause(500);
    await actor.click(page.getByRole('button', { name: 'Animate', exact: true }));
    await page.waitForSelector('.bottom-panel .list-row');
    await actor.click(page.locator('.list-row[data-kind="stateMachine"]').first());
    await graph.waitFor();
    await waitForStableStage(page);
    await actor.pause(900);
    await actor.click(page.getByRole('button', { name: 'Play SM' }));
    await waitActive('no hover');
    const button = await actor.stageCenter();
    await actor.glide(button.x + 200, button.y + 170, 20);
    await actor.glide(button.x, button.y, 30);
    await waitActive('hover');
    await actor.pause(1400);
    // la layer click: Entry hasta el primer clic
    await actor.click(page.locator('.sm-layers [role="tab"]', { hasText: /^click$/ }));
    await actor.glide(button.x + 20, button.y, 25);
    await actor.pause(500);
    await page.mouse.down();
    await waitActive('click');
    await actor.pause(150);
    await page.mouse.up();
    await actor.pause(1300);
    await page.mouse.down();
    await actor.pause(120);
    await page.mouse.up();
    await waitActive('click 2');
    await actor.pause(1500);
  });

/** Texto: T, clic, escribir, Esc, otra familia desde Font y cambio de Size. */
const textTool = () =>
  recordGif('text-tool', 'text-tool.gif', async ({ page }, actor) => {
    const c = await actor.stageCenter();
    await actor.pause(600);
    await actor.press('KeyT', 500);
    await actor.glide(c.x - 150, c.y - 100, 26);
    await actor.pause(300);
    await page.mouse.down();
    await actor.pause(100);
    await page.mouse.up();
    await actor.pause(500);
    await actor.type('Hello, animador', 85);
    await actor.press('Escape', 600);
    await actor.click(page.locator('.inspector button[aria-label="Font"]'));
    const option = page.locator('[role="option"]', { hasText: /^Pacifico$/ });
    await option.scrollIntoViewIfNeeded();
    await actor.click(option, { steps: 22 });
    await page.waitForFunction(() => document.querySelector('.inspector button[aria-label="Font"]')?.textContent === 'Pacifico');
    await actor.pause(500);
    const size = page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: /^Size$/ }) }).locator('input').first();
    await actor.click(size);
    await page.keyboard.press('Control+KeyA');
    await actor.type('44', 140);
    await actor.press('Enter', 1400);
  });

/** Preview en marco de móvil, Test Lottie y el menú File con las exportaciones. */
const previewAndExport = () =>
  recordGif(
    'preview-and-export',
    'preview-and-export.gif',
    async ({ page }, actor) => {
      const close = page.getByRole('button', { name: 'Cerrar', exact: true });
      await actor.pause(700);
      await actor.click(page.getByRole('button', { name: 'Preview' }));
      await actor.pause(2800);
      await actor.click(close);
      await actor.click(page.getByRole('button', { name: 'Test Lottie' }).first());
      await page.getByTestId('lottie-comparison-status').waitFor({ timeout: 60000 });
      await actor.pause(2200);
      await actor.click(close);
      await actor.click(page.getByRole('button', { name: 'File' }));
      await actor.hover(page.locator('.menu__item', { hasText: 'Export for Runtime' }).first(), 22);
      await actor.pause(900);
      await actor.hover(page.locator('.menu__item', { hasText: 'Export .riv' }).first(), 14);
      await actor.pause(1400);
    },
    {
      // Se calienta lottie-web (carga bajo demanda en Vite) y se deja la animación Like seleccionada.
      setup: async (session, actor) => {
        const { page } = session;
        await openExample(session, actor, 'me-gusta.anim.json', { visible: false });
        await page.getByRole('button', { name: 'Animate', exact: true }).click();
        await page.waitForSelector('.bottom-panel .list-row');
        await listRow(page, 'animation', 'Like').click();
        await page.getByRole('button', { name: 'Test Lottie' }).first().click();
        await page.getByTestId('lottie-comparison-status').waitFor({ timeout: 60000 });
        await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
        await page.waitForTimeout(500);
        await page.getByRole('button', { name: 'Cerrar aviso' }).click().catch(() => {});
      },
    },
  );

// ---------- ejecución ----------

const DEMOS = { hero, drawAndInspect, timelineKeyframes, presets, stateMachine, textTool, previewAndExport };
const requested = process.argv.slice(2);
const unknown = requested.filter((name) => !(name in DEMOS));
if (unknown.length) {
  console.error(`Demo desconocida: ${unknown.join(', ')}. Disponibles: ${Object.keys(DEMOS).join(', ')}`);
  process.exit(1);
}
const names = requested.length ? requested : Object.keys(DEMOS);
await mkdir(TMP_DIR, { recursive: true });
let failures = 0;
for (const name of names) {
  try {
    console.log(`--- ${name}`);
    const outputs = await DEMOS[name]();
    for (const output of outputs) {
      const { size } = await stat(path.join(OUT_DIR, output.file));
      const tooBig = size > output.maxBytes;
      const detail = output.seconds ? `${output.seconds.toFixed(1)} s, ${output.frames} fotogramas capturados, ${output.encoder}` : '';
      console.log(`${tooBig ? 'FALLO' : 'OK   '} ${output.file}  ${size} bytes  ${detail}`);
      if (tooBig && !output.soft) failures++;
      else if (tooBig) console.log(`aviso: ${output.file} supera ${output.maxBytes} bytes (objetivo)`);
    }
  } catch (error) {
    failures++;
    console.error(`FALLO ${name}: ${error.message}`);
  }
}
if (failures) {
  console.error(`${failures} fallos`);
  process.exit(1);
}
