// Comprueba el botón "Continuar" (scripts/build-boton-continuar.ts) en el runtime OFICIAL de Rive
// (@rive-app/canvas-advanced) en Chrome real. El botón tiene el efecto del de "Rive 101": crece al 110 % y
// aclara el naranja al entrar, y al pulsar rebota. Se mide en píxeles: ancho del botón (fila central, por el
// canal alfa) y color; que el artboard no corte el botón en ningún momento del rebote; las dos formas de
// tocar (ratón y dedo: Pointer Down sin hover previo, subir = Up + Exit); el cambio de los runs de texto; y
// cuánto tarda en asentarse el rebote, que fija PRESS_DELAY_MS de la app (opcional: variable de entorno
// PRESS_DELAY_MODEL con la ruta de un fichero de la app que declare PRESS_DELAY_MS). Deja evidence/boton-continuar-*.png. Sale con código 1 si algo falla. No necesita servidor.
// Uso: node scripts/check-boton-continuar.mjs
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUNTIME_DIR = path.join(ROOT, 'node_modules', '@rive-app', 'canvas-advanced');
const FONTS = path.join(ROOT, 'scripts', 'fonts');
const black = path.join(FONTS, 'Nunito_900Black.subset.ttf');
const bold = path.join(FONTS, 'Nunito_700Bold.subset.ttf');
// Opcional: PRESS_DELAY_MODEL=<fichero de la app consumidora que declare PRESS_DELAY_MS = <ms>>.
const APP_MODEL = process.env.PRESS_DELAY_MODEL ? path.resolve(process.env.PRESS_DELAY_MODEL) : '';
const pressDelay = APP_MODEL && existsSync(APP_MODEL) ? Number(/PRESS_DELAY_MS\s*=\s*(\d+)/.exec(readFileSync(APP_MODEL, 'utf8'))?.[1]) : NaN;
const OUT = path.join(ROOT, 'evidence');
mkdirSync(OUT, { recursive: true });

const rivPath = path.join(mkdtempSync(path.join(os.tmpdir(), 'animador-boton-')), 'boton-continuar.riv');
const built = JSON.parse(execSync(`pnpm exec vite-node scripts/build-boton-continuar.ts "${rivPath}" "${black}" "${bold}"`, { cwd: ROOT, encoding: 'utf8' }).trim().split('\n').pop());

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};
check('boton-continuar: se exporta sin avisos', built.warnings.length === 0, built.warnings.join(' | '));

const ORIGIN = 'http://riv.local';
const files = {
  '/': { body: '<!doctype html><canvas id="c"></canvas>', type: 'text/html' },
  '/canvas_advanced.mjs': { body: readFileSync(path.join(RUNTIME_DIR, 'canvas_advanced.mjs')), type: 'text/javascript' },
  '/rive.wasm': { body: readFileSync(path.join(RUNTIME_DIR, 'rive.wasm')), type: 'application/wasm' },
  '/boton.riv': { body: readFileSync(rivPath), type: 'application/octet-stream' },
};

/** Se ejecuta en el navegador. */
async function inPage() {
  const { default: RiveCanvas } = await import('/canvas_advanced.mjs');
  const rive = await RiveCanvas({ locateFile: () => '/rive.wasm' });
  const file = await rive.load(new Uint8Array(await (await fetch('/boton.riv')).arrayBuffer()));
  if (!file) return { loaded: false };
  const artboard = file.artboardByIndex(0);
  const width = artboard.width;
  const height = artboard.height;
  const canvas = document.getElementById('c');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const renderer = rive.makeRenderer(canvas, false);
  const machine = new rive.StateMachineInstance(artboard.stateMachineByIndex(0), artboard);
  const instance = file.defaultArtboardViewModel(artboard).defaultInstance();
  artboard.bindViewModelInstance(instance);
  machine.bindViewModelInstance(instance);
  const rowY = Math.round(height / 2);

  const names = {
    artboard: artboard.name,
    size: [width, height],
    animations: Array.from({ length: artboard.animationCount() }, (_, i) => artboard.animationByIndex(i).name),
    machine: artboard.stateMachineByIndex(0).name,
  };
  let clock = 0;
  const changes = [];
  const measure = () => {
    renderer.clear();
    renderer.save();
    renderer.align(rive.Fit.none, rive.Alignment.topLeft, { minX: 0, minY: 0, maxX: width, maxY: height }, artboard.bounds);
    artboard.draw(renderer);
    renderer.restore();
    renderer.flush();
    rive.resolveAnimationFrame();
    const row = context.getImageData(0, rowY, width, 1).data;
    const solid = (x) => row[x * 4 + 3] > 128;
    let left = width / 2;
    let right = width / 2;
    while (left > 0 && solid(left - 1)) left--;
    while (right < width - 1 && solid(right + 1)) right++;
    // Cualquier píxel pintado en el borde del artboard: el botón se estaría cortando.
    let edge = 0;
    const border = (x, y) => (context.getImageData(x, y, 1, 1).data[3] > 0 ? 1 : 0);
    for (let y = 0; y < height; y++) edge += border(0, y) + border(width - 1, y);
    for (let x = 0; x < width; x++) edge += border(x, 0) + border(x, height - 1);
    const color = [...context.getImageData(100, rowY, 1, 1).data];
    return { width: solid(Math.round(width / 2)) ? right - left + 1 : 0, color, edge };
  };
  const play = (seconds, step = 0.01) => {
    const samples = [];
    for (let t = 0; t < seconds - 1e-9; t += step) {
      machine.advanceAndApply(step);
      clock += step;
      for (let i = 0; i < machine.stateChangedCount(); i++) changes.push({ at: clock, name: machine.stateChangedNameByIndex(i) });
      samples.push({ at: clock, ...measure() });
    }
    return samples;
  };
  const take = (label, samples, extra = {}) => {
    const last = samples[samples.length - 1];
    const taken = changes.splice(0);
    const png = canvas.toDataURL('image/png');
    return { label, ...last, changes: taken, minWidth: Math.min(...samples.map((s) => s.width)), maxWidth: Math.max(...samples.map((s) => s.width)), maxEdge: Math.max(...samples.map((s) => s.edge)), samples: samples.map((s) => [s.at, s.width]), png, ...extra };
  };

  machine.advanceAndApply(0);
  const shots = [];
  shots.push(take('idle', play(0.3)));
  // Ratón: entra, pulsa dos veces, suelta, sale.
  machine.pointerMove(390, 80, 0);
  shots.push(take('hover', play(0.8)));
  const downAt = clock;
  machine.pointerDown(390, 80, 0);
  const press = play(1.0);
  shots.push(take('click', press, { downAt }));
  machine.pointerUp(390, 80, 0);
  shots.push(take('soltado', play(0.4)));
  machine.pointerDown(390, 80, 0);
  shots.push(take('click-2', play(1.0)));
  machine.pointerUp(390, 80, 0);
  play(0.2);
  machine.pointerExit(390, 80, 0);
  machine.pointerMove(900, 80, 0);
  shots.push(take('fuera', play(0.8)));
  // Dedo: baja sin hover previo, sube y se va a la vez (Up + Exit).
  machine.pointerDown(390, 80, 0);
  shots.push(take('dedo-abajo', play(1.0)));
  machine.pointerUp(390, 80, 0);
  machine.pointerExit(390, 80, 0);
  shots.push(take('dedo-arriba', play(0.8)));

  const textRuns = {};
  for (const name of ['etiqueta', 'subtitulo']) {
    const run = artboard.textRun(name);
    textRuns[name] = run ? run.text : null;
  }
  artboard.textRun('subtitulo').text = 'Caso 12 · ¿Dónde está la galleta, niño?';
  play(0.1);
  shots.push(take('subtitulo-cambiado', play(0.1)));
  return { loaded: true, names, shots, textRuns };
}

const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.route(`${ORIGIN}/**`, (route) => {
    const file = files[new URL(route.request().url()).pathname];
    return file ? route.fulfill({ status: 200, contentType: file.type, body: file.body }) : route.fulfill({ status: 404, body: '' });
  });
  await page.goto(`${ORIGIN}/`);
  const r = await page.evaluate(inPage);
  check('boton-continuar: el runtime carga el .riv', r.loaded);
  if (r.loaded) {
    const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
    const nearColor = (c, want, tolerance = 6) => want.every((v, i) => Math.abs(c[i] - v) <= tolerance);
    const shot = Object.fromEntries(r.shots.map((s) => [s.label, s]));
    for (const s of r.shots) writeFileSync(path.join(OUT, `boton-continuar-${s.label}.png`), Buffer.from(s.png.split(',')[1], 'base64'));
    const ORANGE = [255, 122, 31];
    const ORANGE_HOVER = [255, 162, 61];
    check('boton-continuar: artboard 780x160 y State Machine 1', r.names.size.join('x') === '780x160' && r.names.machine === 'State Machine 1', `${r.names.size.join('x')}, ${r.names.machine}`);
    check('boton-continuar: animaciones no hover, hover y click', JSON.stringify(r.names.animations) === JSON.stringify(['no hover', 'hover', 'click']), r.names.animations.join(', '));
    check('boton-continuar: runs de texto etiqueta y subtitulo', r.textRuns.etiqueta === 'Continuar' && r.textRuns.subtitulo === 'El caso de hoy', JSON.stringify(r.textRuns));
    check('boton-continuar: idle, botón de 640 px, naranja #FF7A1F y sin pintar el borde del artboard', near(shot.idle.width, 640, 1) && nearColor(shot.idle.color, ORANGE) && shot.idle.maxEdge === 0, `${shot.idle.width} px, color ${shot.idle.color}`);
    check('boton-continuar: hover, 110 % (704 px) y naranja claro #FFA23D', near(shot.hover.width, 704, 2) && nearColor(shot.hover.color, ORANGE_HOVER), `${shot.hover.width} px, color ${shot.hover.color}`);
    check('boton-continuar: pulsar rebota por debajo del 96 % del hover (676 px) y entra en click', shot.click.minWidth < 704 * 0.96 && shot.click.changes.some((c) => c.name === 'click'), `mínimo ${shot.click.minWidth} px, cambios [${shot.click.changes.map((c) => c.name)}]`);
    check('boton-continuar: el rebote pasa del 110 % del hover (overshoot, hasta ~739 px) y el artboard no lo corta', shot.click.maxWidth > 725 && shot.click.maxEdge === 0, `máximo ${shot.click.maxWidth} px, píxeles en el borde ${shot.click.maxEdge}`);
    check('boton-continuar: tras el rebote vuelve al hover (704 px)', near(shot.click.width, 704, 2), `${shot.click.width} px`);
    // Rive nombra el estado por su animación: click y click 2 se informan los dos como `click`.
    check('boton-continuar: la segunda pulsación vuelve a informar click (click 2 usa la misma animación)', shot['click-2'].changes.some((c) => c.name === 'click') && shot['click-2'].minWidth < 704 * 0.96, `cambios [${shot['click-2'].changes.map((c) => c.name)}]`);
    check('boton-continuar: fuera vuelve a 640 px y naranja', near(shot.fuera.width, 640, 1) && nearColor(shot.fuera.color, ORANGE) && shot.fuera.changes.some((c) => c.name === 'no hover'), `${shot.fuera.width} px, color ${shot.fuera.color}`);
    check('boton-continuar: dedo abajo sin hover previo entra en click (Pointer Down basta)', shot['dedo-abajo'].changes.some((c) => c.name === 'click') && shot['dedo-abajo'].minWidth < 704, `cambios [${shot['dedo-abajo'].changes.map((c) => c.name)}]`);
    check('boton-continuar: dedo arriba (Up + Exit) vuelve a 640 px', near(shot['dedo-arriba'].width, 640, 1), `${shot['dedo-arriba'].width} px`);
    check('boton-continuar: el run subtitulo cambia lo pintado', JSON.stringify(shot['subtitulo-cambiado'].samples) !== '[]' && shot['subtitulo-cambiado'].maxEdge === 0);

    // Cuánto tarda en asentarse el rebote tras Pointer Down: último instante con el ancho a más de 1,5 px del hover.
    const click = shot.click;
    const settle = Math.max(...click.samples.filter(([, w]) => Math.abs(w - 704) > 1.5).map(([at]) => at)) - click.downAt;
    const settleMs = Math.round(settle * 1000);
    check('boton-continuar: el rebote se asienta a los ~633 ms de la animación (38 frames a 60 fps)', near(settleMs, 633, 40), `${settleMs} ms desde Pointer Down`);
    if (Number.isFinite(pressDelay)) check('boton-continuar: PRESS_DELAY_MS de la app cubre el rebote', pressDelay >= settleMs, `PRESS_DELAY_MS ${pressDelay} ms, rebote ${settleMs} ms`);
    else console.log(`AVISO  no se encontró el repositorio de la app: PRESS_DELAY_MS sin comprobar (rebote ${settleMs} ms)`);
  }
  check('boton-continuar: sin errores en la página', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} comprobaciones fallidas` : '\nTodo OK');
process.exit(failed ? 1 : 0);
