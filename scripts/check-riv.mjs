// Comprobación del spike .riv contra el runtime OFICIAL de Rive
// (@rive-app/canvas-advanced, versión fijada en package.json) en Chrome real.
// 1. Regenera examples/spike.riv y spike.expected.json con nuestro motor.
// 2. Carga el .riv en el runtime y compara nombres, valores de la animación en
//    varios tiempos, la State Machine con el input y con eventos de puntero.
// x se lee del Node del runtime; la opacidad, del píxel pintado en el canvas.
// 3. Exporta examples/boton-rive101.anim.json (con View Models y texto), lo carga y lo avanza 30 veces:
//    la State Machine con Data Binding y el texto se quedan fuera con aviso y no hay errores ni "max iterations".
// 4. Escenas de scripts/riv/ (una por tema de la exportación): cada documento se exporta a .riv, se carga
//    en el runtime y se compara con nuestro motor a varios tiempos (matrices de mundo, píxeles y, en las
//    trazas de State Machine, estados e inputs). Ver scripts/riv/run-scenes.mjs. RIV_EVIDENCE=1 deja las
//    hojas motor | runtime | diferencia en evidence/riv-<escena>.png.
// Sale con código 1 si algo falla. No necesita servidor de desarrollo.
// Uso: node scripts/check-riv.mjs
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { runScenes } from './riv/run-scenes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUNTIME_DIR = path.join(ROOT, 'node_modules', '@rive-app', 'canvas-advanced');
const runtimeVersion = JSON.parse(readFileSync(path.join(RUNTIME_DIR, 'package.json'), 'utf8')).version;

execSync('pnpm exec vite-node scripts/build-riv-spike.ts', { cwd: ROOT, stdio: 'inherit' });
const rivBytes = readFileSync(path.join(ROOT, 'examples', 'spike.riv'));
const expected = JSON.parse(readFileSync(path.join(ROOT, 'examples', 'spike.expected.json'), 'utf8'));
const dataBindingRiv = path.join(mkdtempSync(path.join(os.tmpdir(), 'animador-riv-')), 'boton-rive101.riv');
const dataBindingOutput = execSync(`pnpm exec vite-node scripts/build-riv-databinding.ts "${dataBindingRiv}"`, { cwd: ROOT, encoding: 'utf8' });
// La última línea de la salida es el JSON del script (antes puede haber mensajes de vite-node).
const dataBinding = JSON.parse(dataBindingOutput.trim().split('\n').pop());

// Escenas: documentos de scripts/riv/ exportados a .riv, con lo que dice nuestro motor de cada instante.
const scenesDir = mkdtempSync(path.join(os.tmpdir(), 'animador-riv-scenes-'));
execSync(`pnpm exec vite-node scripts/riv/build-scenes.ts "${scenesDir}"`, { cwd: ROOT, stdio: 'inherit' });
const manifest = JSON.parse(readFileSync(path.join(scenesDir, 'manifest.json'), 'utf8'));
// Nuestro renderer, empaquetado para pintar en el mismo Chrome que el runtime.
const bundle = await build({
  root: ROOT,
  configFile: false,
  logLevel: 'silent',
  build: { write: false, minify: false, assetsInlineLimit: Infinity, lib: { entry: path.join(ROOT, 'scripts', 'riv', 'browser.ts'), formats: ['iife'], name: 'animadorBrowser', fileName: 'browser' } },
});
const bundleCode = (Array.isArray(bundle) ? bundle[0] : bundle).output[0].code;

const X_TOLERANCE = 0.01;
// La opacidad sale de un canal de 8 bits del píxel mezclado con el fondo.
const OPACITY_TOLERANCE = 0.01;

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const close = (a, b, tolerance) => typeof a === 'number' && Math.abs(a - b) <= tolerance;

const ORIGIN = 'http://riv.local';
const files = {
  ...Object.fromEntries(manifest.map((scene) => [`/scene/${scene.riv}`, { body: readFileSync(path.join(scenesDir, scene.riv)), type: 'application/octet-stream' }])),
  '/': { body: '<!doctype html><canvas id="c"></canvas>', type: 'text/html' },
  '/canvas_advanced.mjs': { body: readFileSync(path.join(RUNTIME_DIR, 'canvas_advanced.mjs')), type: 'text/javascript' },
  '/rive.wasm': { body: readFileSync(path.join(RUNTIME_DIR, 'rive.wasm')), type: 'application/wasm' },
  '/spike.riv': { body: rivBytes, type: 'application/octet-stream' },
  '/boton-rive101.riv': { body: readFileSync(dataBindingRiv), type: 'application/octet-stream' },
};

const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  const consoleMessages = [];
  page.on('console', (m) => {
    consoleMessages.push(m.text());
    if (m.type() === 'error') pageErrors.push(m.text());
  });
  await page.route(`${ORIGIN}/**`, (route) => {
    const file = files[new URL(route.request().url()).pathname];
    return file ? route.fulfill({ status: 200, contentType: file.type, body: file.body }) : route.fulfill({ status: 404, body: '' });
  });
  await page.goto(`${ORIGIN}/`);
  await page.addScriptTag({ content: bundleCode });

  const observed = await page.evaluate(async (exp) => {
    try {
      const { default: RiveCanvas } = await import('/canvas_advanced.mjs');
      // El módulo pide canvas_advanced.wasm; el paquete lo publica como rive.wasm.
      const rive = await RiveCanvas({ locateFile: () => '/rive.wasm' });
      const bytes = new Uint8Array(await (await fetch('/spike.riv')).arrayBuffer());
      const file = await rive.load(bytes);
      if (!file) return { loaded: false };

      const [width, height] = exp.size;
      const canvas = document.getElementById('c');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      const renderer = rive.makeRenderer(canvas, false);
      const artboard = file.artboardByName(exp.artboard);
      const node = artboard.node(exp.shape.name);
      const bg = Math.round(exp.background[0] * 255);

      /** Pinta el artboard y deduce la opacidad del rectángulo del canal rojo en su centro (fondo gris, rectángulo sin rojo). */
      const paint = () => {
        renderer.clear();
        renderer.save();
        renderer.align(rive.Fit.none, rive.Alignment.topLeft, { minX: 0, minY: 0, maxX: width, maxY: height }, artboard.bounds);
        artboard.draw(renderer);
        renderer.restore();
        renderer.flush();
        rive.resolveAnimationFrame();
        const pixel = (x, y) => [...context.getImageData(Math.round(x), Math.round(y), 1, 1).data];
        const x = node.x;
        const y = exp.shape.y;
        const half = exp.shape.width / 2;
        return {
          runtimeOpacity: 1 - pixel(x, y)[0] / bg,
          insideEdge: pixel(x - half + 4, y),
          outsideEdge: pixel(x - half - 4, y),
          corner: pixel(2, 2),
        };
      };

      const names = {
        artboard: artboard.name,
        artboardCount: file.artboardCount(),
        animations: Array.from({ length: artboard.animationCount() }, (_, i) => artboard.animationByIndex(i).name),
        stateMachines: Array.from({ length: artboard.stateMachineCount() }, (_, i) => artboard.stateMachineByIndex(i).name),
        size: [artboard.width, artboard.height],
      };

      const animationSamples = exp.animationSamples.map((sample) => {
        const instance = new rive.LinearAnimationInstance(artboard.animationByName(sample.animation), artboard);
        instance.advance(sample.seconds);
        instance.apply(1);
        artboard.advance(0);
        const result = { ...sample, runtimeX: node.x, ...paint() };
        instance.delete();
        return result;
      });

      const runTrace = (steps) => {
        const machine = new rive.StateMachineInstance(artboard.stateMachineByIndex(0), artboard);
        const raw = machine.input(0);
        const inputInfo = { name: raw.name, isBool: raw.type === rive.SMIInput.bool };
        // El valor solo se lee y se escribe en la vista tipada (asBool).
        const input = raw.asBool();
        let state = null;
        const rows = steps.map((step) => {
          if (step.op === 'set') input.value = step.value;
          if (step.op === 'pointerMove') machine.pointerMove(step.point[0], step.point[1], 0);
          if (step.op !== 'advance') return { ...step };
          machine.advanceAndApply(step.seconds);
          const changed = Array.from({ length: machine.stateChangedCount() }, (_, i) => machine.stateChangedNameByIndex(i));
          if (changed.length) state = changed[changed.length - 1];
          return { ...step, changed, runtimeState: state, runtimeHover: input.value, runtimeX: node.x, ...paint() };
        });
        machine.delete();
        return { inputInfo, rows };
      };
      // Cada traza empieza con el artboard en su diseño: se reinicia con la animación Idle en t = 0.
      const reset = () => {
        const idle = new rive.LinearAnimationInstance(artboard.animationByName(exp.animations[0]), artboard);
        idle.apply(1);
        artboard.advance(0);
        idle.delete();
      };
      reset();
      const inputTrace = runTrace(exp.inputTrace);
      reset();
      const pointerTrace = runTrace(exp.pointerTrace);
      return { loaded: true, names, animationSamples, inputTrace, pointerTrace };
    } catch (error) {
      return { loaded: false, error: String(error) };
    }
  }, expected);

  console.log(`Runtime: @rive-app/canvas-advanced ${runtimeVersion}; fichero: ${rivBytes.length} bytes, formato ${rivBytes[4]}.${rivBytes[5]}`);
  check('El runtime carga el .riv', observed.loaded, observed.error);
  if (observed.loaded) {
    const { names } = observed;
    check('Artboard por nombre', names.artboard === expected.artboard, `${names.artboard}, ${names.artboardCount} artboard(s)`);
    check('Tamaño del artboard', names.size[0] === expected.size[0] && names.size[1] === expected.size[1], names.size.join('x'));
    check('Nombres de las animaciones', JSON.stringify(names.animations) === JSON.stringify(expected.animations), names.animations.join(', '));
    check('Nombre de la State Machine', JSON.stringify(names.stateMachines) === JSON.stringify([expected.stateMachine]), names.stateMachines.join(', '));
    const { inputInfo } = observed.inputTrace;
    check('Input Boolean hover', inputInfo.name === expected.inputs[0].name && inputInfo.isBool, `${inputInfo.name}, bool=${inputInfo.isBool}`);

    const [r, g, b] = expected.shape.color.map((c) => Math.round(c * 255));
    const bg = Math.round(expected.background[0] * 255);
    const isRect = (p) => p[3] === 255 && p[2] > 200 && Math.abs(p[1] - g) < 60;
    const isBackground = (p) => p.slice(0, 3).every((c) => Math.abs(c - bg) <= 1) && p[3] === 255;
    for (const s of observed.animationSamples) {
      const label = `${s.animation} t=${s.seconds}s`;
      check(`${label}: x`, close(s.runtimeX, s.x, X_TOLERANCE), `runtime ${s.runtimeX.toFixed(4)}, motor ${s.x.toFixed(4)}`);
      check(`${label}: opacidad`, close(s.runtimeOpacity, s.opacity, OPACITY_TOLERANCE), `runtime ${s.runtimeOpacity.toFixed(4)}, motor ${s.opacity.toFixed(4)}`);
      if (s.seconds === 0) {
        check(`${label}: borde del rectángulo y fondo`, isRect(s.insideEdge) && isBackground(s.outsideEdge) && isBackground(s.corner), `dentro ${s.insideEdge}, fuera ${s.outsideEdge}, esquina ${s.corner}; color esperado ${r},${g},${b}`);
      }
    }

    const compareTrace = (title, rows, expectedRows) => {
      rows.forEach((row, i) => {
        const want = expectedRows[i];
        if (row.op !== 'advance') return;
        const label = `${title} paso ${i} (advance ${row.seconds}s)`;
        check(`${label}: estado`, row.runtimeState === want.state, `runtime ${row.runtimeState} [cambios: ${row.changed.join(' > ') || '-'}], motor ${want.state}`);
        check(`${label}: hover`, row.runtimeHover === want.hover, `runtime ${row.runtimeHover}, motor ${want.hover}`);
        check(`${label}: x`, close(row.runtimeX, want.x, X_TOLERANCE), `runtime ${row.runtimeX.toFixed(4)}, motor ${want.x.toFixed(4)}`);
        check(`${label}: opacidad`, close(row.runtimeOpacity, want.opacity, OPACITY_TOLERANCE), `runtime ${row.runtimeOpacity.toFixed(4)}, motor ${want.opacity.toFixed(4)}`);
      });
    };
    compareTrace('Input hover', observed.inputTrace.rows, expected.inputTrace);
    compareTrace('Puntero', observed.pointerTrace.rows, expected.pointerTrace);
  }
  // ---------- Documento con View Models (botón del tutorial Rive 101) ----------
  const machineName = 'State Machine 1';
  check(
    'boton-rive101: el exportador avisa de que la State Machine con Data Binding se queda fuera',
    dataBinding.warnings.some((w) => w.includes(`La State Machine ${machineName} usa Data Binding, que el .riv beta aún no soporta; se exportan solo las animaciones`)),
    dataBinding.warnings.join(' | '),
  );
  check(
    'boton-rive101: el texto "button" se omite con su aviso (el .riv beta aún no lleva texto)',
    dataBinding.warnings.some((w) => w.includes('Text: el texto todavía no se exporta al .riv (en Lottie va como trazados)')),
    dataBinding.warnings.join(' | '),
  );
  const consoleBefore = consoleMessages.length;
  const tutorial = await page.evaluate(async () => {
    try {
      const { default: RiveCanvas } = await import('/canvas_advanced.mjs');
      const rive = await RiveCanvas({ locateFile: () => '/rive.wasm' });
      const file = await rive.load(new Uint8Array(await (await fetch('/boton-rive101.riv')).arrayBuffer()));
      if (!file) return { loaded: false };
      const artboard = file.artboardByIndex(0);
      const animations = Array.from({ length: artboard.animationCount() }, (_, i) => artboard.animationByIndex(i).name);
      const instances = animations.map((name) => new rive.LinearAnimationInstance(artboard.animationByName(name), artboard));
      for (let i = 0; i < 30; i++) {
        for (const instance of instances) {
          instance.advance(1 / 60);
          instance.apply(1);
        }
        artboard.advance(1 / 60);
      }
      instances.forEach((instance) => instance.delete());
      return { loaded: true, animations, stateMachines: artboard.stateMachineCount() };
    } catch (error) {
      return { loaded: false, error: String(error) };
    }
  });
  check('boton-rive101: el runtime carga el .riv', tutorial.loaded, tutorial.error);
  if (tutorial.loaded) {
    check('boton-rive101: las animaciones no hover, hover y click', JSON.stringify(tutorial.animations) === JSON.stringify(dataBinding.animations), tutorial.animations.join(', '));
    check('boton-rive101: sin State Machine exportada', tutorial.stateMachines === 0, `${tutorial.stateMachines}`);
  }
  const tutorialConsole = consoleMessages.slice(consoleBefore);
  check('boton-rive101: 30 advances sin "max iterations" ni mensajes en consola', !tutorialConsole.some((m) => /max iterations/i.test(m)) && tutorialConsole.length === 0, tutorialConsole.join(' | '));
  await runScenes({ page, manifest, check, evidenceDir: process.env.RIV_EVIDENCE ? path.join(ROOT, 'evidence') : null });
  check('Sin errores en la página', pageErrors.length === 0, pageErrors.join(' | '));
} finally {
  await browser.close();
}

console.log(failed ? `\n${failed} comprobaciones fallidas` : '\nTodo OK');
process.exit(failed ? 1 : 0);
