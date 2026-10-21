// Comprueba el botón "Continuar" de Plimbi (scripts/build-boton-plimbi.ts) en el runtime OFICIAL de Rive
// (@rive-app/canvas-advanced) en Chrome real: tamaño del artboard, nombres, runs de texto, y los estados
// idle / hover / press medidos en píxeles, también con la secuencia de un dedo (Pointer Down sin hover
// previo; soltar = Pointer Up + Pointer Exit). Deja evidence/boton-plimbi-*.png.
// Sale con código 1 si algo falla. No necesita servidor de desarrollo.
// Uso: node scripts/check-boton-plimbi.mjs [ruta/Nunito_900Black.ttf ruta/Nunito_700Bold.ttf]
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUNTIME_DIR = path.join(ROOT, 'node_modules', '@rive-app', 'canvas-advanced');
const NUNITO = path.resolve(ROOT, '..', 'cuadernos-infantiles', 'app-detectives', 'node_modules', '@expo-google-fonts', 'nunito');
const [black = path.join(NUNITO, '900Black', 'Nunito_900Black.ttf'), bold = path.join(NUNITO, '700Bold', 'Nunito_700Bold.ttf')] = process.argv.slice(2);
const OUT = path.join(ROOT, 'evidence');
mkdirSync(OUT, { recursive: true });

const rivPath = path.join(mkdtempSync(path.join(os.tmpdir(), 'animador-boton-')), 'boton-continuar.riv');
const built = JSON.parse(execSync(`pnpm exec vite-node scripts/build-boton-plimbi.ts "${rivPath}" "${black}" "${bold}"`, { cwd: ROOT, encoding: 'utf8' }).trim().split('\n').pop());

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};
check('boton-plimbi: se exporta sin avisos', built.warnings.length === 0, built.warnings.join(' | '));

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

  const names = {
    artboard: artboard.name,
    size: [width, height],
    animations: Array.from({ length: artboard.animationCount() }, (_, i) => artboard.animationByIndex(i).name),
    machine: artboard.stateMachineByIndex(0).name,
  };
  const changes = [];
  const measure = (label) => {
    renderer.clear();
    renderer.save();
    renderer.align(rive.Fit.none, rive.Alignment.topLeft, { minX: 0, minY: 0, maxX: width, maxY: height }, artboard.bounds);
    artboard.draw(renderer);
    renderer.restore();
    renderer.flush();
    rive.resolveAnimationFrame();
    const pixel = (x, y) => [...context.getImageData(x, y, 1, 1).data];
    let light = 0;
    const text = context.getImageData(160, 8, 420, 100).data;
    for (let i = 0; i < text.length; i += 4) if (text[i] > 240 && text[i + 1] > 240 && text[i + 2] > 240) light++;
    return { label, face: pixel(600, 60), edge: pixel(600, 123), corner: pixel(1, 1), light, png: canvas.toDataURL('image/png') };
  };
  const play = (seconds) => {
    for (let t = 0; t < seconds - 1e-9; t += 0.02) {
      machine.advanceAndApply(0.02);
      for (let i = 0; i < machine.stateChangedCount(); i++) changes.push(machine.stateChangedNameByIndex(i));
    }
  };
  const take = (label) => {
    const frame = measure(label);
    return { ...frame, changes: changes.splice(0) };
  };

  machine.advanceAndApply(0);
  const shots = [];
  play(0.3);
  shots.push(take('idle'));
  // Ratón: entra, pulsa, suelta dentro, sale.
  machine.pointerMove(300, 60, 0);
  play(0.4);
  shots.push(take('hover'));
  machine.pointerDown(300, 60, 0);
  play(0.4);
  shots.push(take('press'));
  machine.pointerUp(300, 60, 0);
  play(0.4);
  shots.push(take('soltado-dentro'));
  machine.pointerExit(300, 60, 0);
  machine.pointerMove(900, 60, 0);
  play(0.4);
  shots.push(take('fuera'));
  // Dedo: baja sin hover previo, sube y se va a la vez (Up + Exit).
  machine.pointerDown(300, 60, 0);
  play(0.4);
  shots.push(take('dedo-abajo'));
  machine.pointerUp(300, 60, 0);
  machine.pointerExit(300, 60, 0);
  play(0.4);
  shots.push(take('dedo-arriba'));

  const textRuns = {};
  for (const name of ['etiqueta', 'subtitulo']) {
    const run = artboard.textRun(name);
    textRuns[name] = run ? run.text : null;
  }
  artboard.textRun('subtitulo').text = 'Caso 12 · El jardín del abuelo';
  play(0.1);
  shots.push(take('subtitulo-cambiado'));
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
  check('boton-plimbi: el runtime carga el .riv', r.loaded);
  if (r.loaded) {
    const near = (c, want, tolerance = 6) => c.slice(0, 3).every((v, i) => Math.abs(v - want[i]) <= tolerance);
    const shot = Object.fromEntries(r.shots.map((s) => [s.label, s]));
    for (const s of r.shots) writeFileSync(path.join(OUT, `boton-plimbi-${s.label}.png`), Buffer.from(s.png.split(',')[1], 'base64'));
    check('boton-plimbi: artboard 640x130 y State Machine 1', r.names.size.join('x') === '640x130' && r.names.machine === 'State Machine 1', `${r.names.size.join('x')}, ${r.names.machine}`);
    check('boton-plimbi: animaciones idle, hover, release y press', JSON.stringify(r.names.animations) === JSON.stringify(['idle', 'hover', 'release', 'press']), r.names.animations.join(', '));
    check('boton-plimbi: runs de texto etiqueta y subtitulo', r.textRuns.etiqueta === 'Continuar' && r.textRuns.subtitulo === 'El caso de hoy', JSON.stringify(r.textRuns));
    check('boton-plimbi: idle, cara naranja #FF7A1F, peana #C84A08 y esquina transparente', near(shot.idle.face, [255, 122, 31]) && near(shot.idle.edge, [200, 74, 8]) && shot.idle.corner[3] === 0, `cara ${shot.idle.face}, peana ${shot.idle.edge}, esquina ${shot.idle.corner}`);
    check('boton-plimbi: el texto blanco se ve', shot.idle.light > 300, `${shot.idle.light} px`);
    check('boton-plimbi: hover, cara más clara #FF9440 y estado hover', near(shot.hover.face, [255, 148, 64]) && shot.hover.changes.includes('hover'), `cara ${shot.hover.face}, cambios [${shot.hover.changes}]`);
    check('boton-plimbi: press, la cara baja (la peana ya no asoma) y estado press', near(shot.press.edge, [255, 148, 64]) && shot.press.changes.includes('press'), `borde ${shot.press.edge}, cambios [${shot.press.changes}]`);
    check('boton-plimbi: soltar dentro vuelve a release', near(shot['soltado-dentro'].edge, [200, 74, 8]) && shot['soltado-dentro'].changes.includes('release'), `cambios [${shot['soltado-dentro'].changes}]`);
    check('boton-plimbi: fuera vuelve a idle', near(shot.fuera.face, [255, 122, 31]) && shot.fuera.changes.includes('idle'), `cambios [${shot.fuera.changes}]`);
    check('boton-plimbi: dedo abajo sin hover previo entra en press (Pointer Down basta)', shot['dedo-abajo'].changes.includes('press'), `cambios [${shot['dedo-abajo'].changes}]`);
    check('boton-plimbi: dedo arriba (Up + Exit) vuelve a release e idle', shot['dedo-arriba'].changes.includes('release') && shot['dedo-arriba'].changes.includes('idle') && near(shot['dedo-arriba'].face, [255, 122, 31]), `cambios [${shot['dedo-arriba'].changes}]`);
    check('boton-plimbi: setear el run subtitulo cambia lo pintado (más texto blanco)', shot['subtitulo-cambiado'].light > shot.idle.light + 500, `${shot.idle.light} px antes, ${shot['subtitulo-cambiado'].light} después`);
  }
  check('boton-plimbi: sin errores en la página', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} comprobaciones fallidas` : '\nTodo OK');
process.exit(failed ? 1 : 0);
