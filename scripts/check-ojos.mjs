// F73: el gato de ojos que siguen al ratón contra el runtime OFICIAL de Rive (@rive-app/canvas-advanced,
// versión fijada en package.json) en Chrome real, y la interfaz del editor (Play SM) si hay servidor.
//
// A. Runtime. El ejemplo (src/examples/gatoOjosExample.ts) se exporta a .riv con el exportador de la app, se
//    carga en el runtime y se le mueve el puntero (machine.pointerMove) por muchos puntos; en cada uno se compara
//    con nuestro motor la matriz de mundo de las dos pupilas (Align Target + Distance Constraint) y los píxeles
//    del artboard, y se mide que la pupila no sale del radio y que apunta hacia el puntero.
//    También: un puntero fuera del artboard no dispara el Pointer Move, y el listener se comporta igual en el
//    runtime y en el motor cuando las pupilas están lejos o dentro del radio.
// B. Editor (necesita pnpm dev; ANIMADOR_URL='http://127.0.0.1:5284/'): abre el ejemplo, Play SM y mueve el ratón
//    real sobre el Stage; las pupilas siguen al puntero dentro del radio y sin Play SM no se mueven.
// Capturas en evidence\ (ignorada por git). Sale con código 1 si algo falla.
// Uso: node scripts/check-ojos.mjs   (pnpm check:ojos)
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUNTIME_DIR = path.join(ROOT, 'node_modules', '@rive-app', 'canvas-advanced');
const APP_URL = process.env.ANIMADOR_URL;
const EVIDENCE = path.join(ROOT, 'evidence');
const runtimeVersion = JSON.parse(readFileSync(path.join(RUNTIME_DIR, 'package.json'), 'utf8')).version;
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const bundle = await build({
  root: ROOT,
  configFile: false,
  logLevel: 'silent',
  build: { write: false, minify: false, assetsInlineLimit: Infinity, lib: { entry: path.join(ROOT, 'scripts', 'riv', 'ojos-browser.ts'), formats: ['iife'], name: 'animadorOjos', fileName: 'ojos' } },
});
const bundleCode = (Array.isArray(bundle) ? bundle[0] : bundle).output[0].code;

/** Puntos de prueba en coordenadas de artboard (400 x 400). Ojos en (150, 188) y (250, 188), radio 14. */
const LEFT = [150, 188];
const RIGHT = [250, 188];
const RADIUS = 14;
const ring = (center, distance) => Array.from({ length: 8 }, (_, k) => [center[0] + Math.cos((k * Math.PI) / 4) * distance, center[1] + Math.sin((k * Math.PI) / 4) * distance]);
const POINTS = [
  { label: 'sobre el centro del ojo izquierdo', point: LEFT },
  { label: 'dentro del radio (10, 5 del centro izquierdo)', point: [160, 193] },
  { label: 'justo en el radio', point: [LEFT[0] + RADIUS, LEFT[1]] },
  { label: 'arriba a la izquierda del artboard', point: [10, 10] },
  { label: 'abajo a la derecha del artboard', point: [390, 380] },
  { label: 'entre los ojos, arriba', point: [200, 100] },
  { label: 'debajo de la cara', point: [200, 395] },
  ...ring(LEFT, 120).map((point, k) => ({ label: `a 120 px del ojo izquierdo, ${k * 45} grados`, point })),
  ...ring(RIGHT, 60).map((point, k) => ({ label: `a 60 px del ojo derecho, ${k * 45} grados`, point })),
  { label: 'sobre el centro del ojo derecho', point: RIGHT },
];

/** Centroide de la nariz (triángulo rosa de la cara, rgb 250, 179, 189) y su distancia al centro de la cabeza (200, 195). */
async function measureNose(editor, geometry) {
  return editor.evaluate(({ left, top, scale }) => {
    const canvas = document.querySelector('.stage canvas');
    const { width, height } = canvas;
    const data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;
    let sx = 0, sy = 0, n = 0;
    // Zona de la cara, por debajo de las orejas.
    for (let y = Math.floor(top + 150 * scale); y < top + 330 * scale; y++) {
      for (let x = Math.floor(left + 130 * scale); x < left + 270 * scale; x++) {
        const i = (y * width + x) * 4;
        if (Math.abs(data[i] - 250) < 6 && Math.abs(data[i + 1] - 179) < 6 && Math.abs(data[i + 2] - 189) < 6) {
          sx += x;
          sy += y;
          n++;
        }
      }
    }
    const x = (sx / n - left) / scale;
    const y = (sy / n - top) / scale;
    return { x, y, n, distance: Math.hypot(x - 200, y - 195) };
  }, geometry);
}

const ORIGIN = 'http://riv.local';
const files = {
  '/': { body: '<!doctype html><canvas id="c"></canvas>', type: 'text/html' },
  '/canvas_advanced.mjs': { body: readFileSync(path.join(RUNTIME_DIR, 'canvas_advanced.mjs')), type: 'text/javascript' },
  '/rive.wasm': { body: readFileSync(path.join(RUNTIME_DIR, 'rive.wasm')), type: 'application/wasm' },
};

/** Se ejecuta en el navegador: el runtime y nuestro motor reciben los mismos punteros. */
async function inPage({ points, names, variant, withPixels }) {
  const { default: RiveCanvas } = await import('/canvas_advanced.mjs');
  const rive = await RiveCanvas({ locateFile: () => '/rive.wasm' });
  const { document, bytes, warnings, notes } = window.ojos.build(variant);
  const file = await rive.load(new Uint8Array(bytes));
  if (!file) return { loaded: false, warnings };
  const artboard = file.artboardByName(document.artboards[0].name);
  const machine = new rive.StateMachineInstance(artboard.stateMachineByIndex(0), artboard);
  const { width, height } = document.artboards[0];

  const runtimeCanvas = window.document.createElement('canvas');
  const ourCanvas = window.document.createElement('canvas');
  for (const canvas of [runtimeCanvas, ourCanvas]) {
    canvas.width = width;
    canvas.height = height;
  }
  runtimeCanvas.getContext('2d', { willReadFrequently: true });
  const renderer = rive.makeRenderer(runtimeCanvas, false);
  const pixels = (canvas) => canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;
  const paintRuntime = () => {
    renderer.clear();
    renderer.save();
    renderer.align(rive.Fit.none, rive.Alignment.topLeft, { minX: 0, minY: 0, maxX: width, maxY: height }, artboard.bounds);
    artboard.draw(renderer);
    renderer.restore();
    renderer.flush();
    rive.resolveAnimationFrame();
  };
  const worldOf = (name) => {
    const m = artboard.node(name).worldTransform();
    const result = [m.xx, m.xy, m.yx, m.yy, m.tx, m.ty];
    m.delete?.();
    return result;
  };

  const ours = window.ojos.trace(document, points.map((p) => p.point), names);
  const rows = [];
  const sheet = [];
  machine.advanceAndApply(0);
  points.forEach(({ label, point }, i) => {
    machine.pointerMove(point[0], point[1], 0);
    machine.advanceAndApply(1 / 60);
    let bad = 0;
    let max = 0;
    let a = [];
    let b = [];
    if (withPixels) {
      paintRuntime();
      window.ojos.draw(ourCanvas, ours[i].pose);
      a = pixels(ourCanvas);
      b = pixels(runtimeCanvas);
    }
    for (let p = 0; p < a.length; p += 4) {
      let d = 0;
      for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(a[p + c] - b[p + c]));
      if (d > max) max = d;
      if (d > 40) bad++;
    }
    const runtime = Object.fromEntries(names.map((name) => [name, worldOf(name)]));
    rows.push({ label, point, runtime, engine: ours[i].matrices, fired: ours[i].fired, bad: bad / Math.max(1, a.length / 4), max });
    if (withPixels && (i === 0 || label.includes('120 px') || label.includes('arriba a la izq'))) sheet.push({ label, ours: runtimeCanvas.toDataURL('image/png') });
  });
  // Un puntero fuera del artboard: ni el runtime ni el motor mueven las pupilas.
  const before = worldOf(names[0]);
  machine.pointerMove(-60, -60, 0);
  machine.advanceAndApply(1 / 60);
  const afterOutside = worldOf(names[0]);
  const engineOutside = window.ojos.trace(document, [points[points.length - 1].point, [-60, -60]], names);
  return { loaded: true, rows, warnings, notes, outside: { before, after: afterOutside, engineFired: engineOutside[1].fired }, sheet };
}

const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && pageErrors.push(m.text()));
  await page.route(`${ORIGIN}/**`, (route) => {
    const file = files[new URL(route.request().url()).pathname];
    return file ? route.fulfill({ status: 200, contentType: file.type, body: file.body }) : route.fulfill({ status: 404, body: '' });
  });
  await page.goto(`${ORIGIN}/`);
  await page.addScriptTag({ content: bundleCode });

  const NAMES = ['Pupila izquierda', 'Pupila derecha', 'Centro ojo izquierdo', 'Centro ojo derecho', 'Ojo izquierdo', 'Ojo derecho'];
  const observed = await page.evaluate(inPage, { points: POINTS, names: NAMES, variant: 'gato', withPixels: true });
  console.log(`Runtime: @rive-app/canvas-advanced ${runtimeVersion}`);
  check('A. El runtime carga el .riv del gato', observed.loaded, observed.warnings?.join(' | '));
  check('A. El exportador no avisa de nada', observed.warnings.length === 0, observed.warnings.join(' | ') || 'sin avisos');
  if (observed.loaded) {
    const dist = (a, b) => Math.hypot(a[4] - b[4], a[5] - b[5]);
    let worstMatrix = 0;
    let worstRadius = 0;
    let worstDirection = 0;
    let moved = 0;
    for (const row of observed.rows) {
      for (const name of NAMES) {
        const error = Math.max(...row.runtime[name].map((v, i) => Math.abs(v - row.engine[name][i])));
        worstMatrix = Math.max(worstMatrix, error);
        if (error > 0.02) check(`A. ${row.label}: matriz de ${name}`, false, `runtime [${row.runtime[name].map((v) => v.toFixed(3))}], motor [${row.engine[name].map((v) => v.toFixed(3))}]`);
      }
      for (const [pupil, center] of [['Pupila izquierda', 'Centro ojo izquierdo'], ['Pupila derecha', 'Centro ojo derecho']]) {
        const offset = dist(row.runtime[pupil], row.runtime[center]);
        worstRadius = Math.max(worstRadius, offset - RADIUS);
        // Con el puntero fuera del radio la pupila queda en el borde y en la dirección del puntero.
        const eyeCenter = [0, 0, 0, 0, row.runtime[center][4], row.runtime[center][5]];
        const toPointer = Math.hypot(row.point[0] - eyeCenter[4], row.point[1] - eyeCenter[5]);
        if (toPointer > RADIUS + 1) {
          const wanted = Math.atan2(row.point[1] - eyeCenter[5], row.point[0] - eyeCenter[4]);
          const got = Math.atan2(row.runtime[pupil][5] - eyeCenter[5], row.runtime[pupil][4] - eyeCenter[4]);
          worstDirection = Math.max(worstDirection, Math.abs(Math.atan2(Math.sin(wanted - got), Math.cos(wanted - got))) * (180 / Math.PI));
          if (Math.abs(offset - RADIUS) > 0.02) check(`A. ${row.label}: ${pupil} en el borde del radio`, false, `${offset.toFixed(3)} px del centro`);
        } else if (Math.abs(row.runtime[pupil][4] - row.point[0]) > 0.02 || Math.abs(row.runtime[pupil][5] - row.point[1]) > 0.02) {
          check(`A. ${row.label}: ${pupil} bajo el puntero`, false, `pupila (${row.runtime[pupil][4].toFixed(2)}, ${row.runtime[pupil][5].toFixed(2)}), puntero (${row.point})`);
        }
        if (offset > 0.5) moved++;
      }
    }
    check(`A. Matrices de mundo de pupilas, centros y ojos iguales a las del motor en ${observed.rows.length} puntos`, worstMatrix <= 0.02, `error máx. ${worstMatrix.toExponential(2)} px`);
    check('A. La pupila nunca sale del radio de su ojo', worstRadius <= 0.02, `exceso máx. ${worstRadius.toFixed(4)} px, radio ${RADIUS}`);
    check('A. Fuera del radio la pupila mira hacia el puntero', worstDirection <= 0.05, `error de dirección máx. ${worstDirection.toFixed(4)} grados`);
    check('A. Las pupilas se mueven de verdad (no se quedan en el centro)', moved >= observed.rows.length, `${moved} desplazamientos de ${observed.rows.length * 2}`);
    const worstPixels = Math.max(...observed.rows.map((r) => r.bad));
    check('A. Píxeles del artboard iguales a los del motor en cada punto', worstPixels <= 0.0005, `máx. ${(worstPixels * 100).toFixed(4)} % distintos`);
    check('A. Todos los Pointer Move dentro del artboard dispararon el listener del motor', observed.rows.every((r) => r.fired === 1));
    check('A. Un puntero fuera del artboard no mueve las pupilas (runtime) ni dispara el listener (motor)', dist(observed.outside.before, observed.outside.after) < 0.001 && observed.outside.engineFired === 0, `runtime se movió ${dist(observed.outside.before, observed.outside.after).toFixed(4)} px, motor disparó ${observed.outside.engineFired}`);
    mkdirSync(EVIDENCE, { recursive: true });
    for (const [i, sample] of observed.sheet.entries()) writeFileSync(path.join(EVIDENCE, `ojos-runtime-${i}.png`), Buffer.from(sample.ours.split(',')[1], 'base64'));
  }

  // Variantes del gato: cada una comprueba UNA cosa del runtime y se compara con el motor, matriz a matriz.
  const maxError = (rows) => Math.max(0, ...rows.flatMap((row) => ['Pupila izquierda', 'Pupila derecha'].map((name) => Math.max(...row.runtime[name].map((v, i) => Math.abs(v - row.engine[name][i]))))));
  const pupilAt = (row, name) => `${name} (${row.runtime[name][4].toFixed(2)}, ${row.runtime[name][5].toFixed(2)})`;
  const run = (variant, points) => page.evaluate(inPage, { points: points.map((point) => ({ label: String(point), point })), names: NAMES, variant, withPixels: false });

  // Un rectángulo transparente que cubre el artboard como target: lo mismo que el artboard (el del ejemplo, targetId 0 en el .riv).
  const artboardTarget = await run('zona-grande', [[10, 10], [380, 390], [200, 100]]);
  check('B1. Rectángulo que cubre el artboard como target: el runtime carga el .riv', artboardTarget.loaded);
  if (artboardTarget.loaded) {
    check('B1. Rectángulo que cubre el artboard como target: el Pointer Move mueve las pupilas igual que el motor', maxError(artboardTarget.rows) <= 0.02, `error máx. ${maxError(artboardTarget.rows).toExponential(2)} px; ${pupilAt(artboardTarget.rows[2], 'Pupila izquierda')}`);
    check('B1. Rectángulo que cubre el artboard como target: las pupilas salieron del centro del ojo', artboardTarget.rows.every((row) => Math.hypot(row.runtime['Pupila izquierda'][4] - row.runtime['Centro ojo izquierdo'][4], row.runtime['Pupila izquierda'][5] - row.runtime['Centro ojo izquierdo'][5]) > 1));
  }

  // Un target pequeño: el Pointer Move solo se dispara con el puntero DENTRO de su zona de impacto.
  const small = await run('zona-pequena', [[10, 10], [200, 200], [380, 390], [180, 180], [320, 200]]);
  check('B2. Zona pequeña: el runtime carga el .riv', small.loaded);
  if (small.loaded) {
    check('B2. Zona pequeña: runtime y motor mueven las pupilas igual', maxError(small.rows) <= 0.02, `error máx. ${maxError(small.rows).toExponential(2)} px`);
    // La pupila conserva su última posición: cambia solo en los eventos con el puntero dentro de la zona.
    const left = small.rows.map((row) => row.runtime['Pupila izquierda']);
    const changed = left.map((m, i) => (i === 0 ? false : Math.hypot(m[4] - left[i - 1][4], m[5] - left[i - 1][5]) > 0.01));
    check('B2. Zona pequeña: fuera de la zona la pupila no se mueve y dentro sí', JSON.stringify(changed) === JSON.stringify([false, true, false, true, false]), `cambió: ${changed}; el motor disparó: ${small.rows.map((r) => r.fired)}`);
  }

  // Con origen, giro y escala en los ojos, las pupilas y los centros (el origen de animador no existe en Rive).
  const withOrigin = await page.evaluate(inPage, { points: POINTS.map(({ label, point }) => ({ label, point })), names: NAMES, variant: 'origen', withPixels: true });
  check('B3. Orígenes, giro y escala: el runtime carga el .riv', withOrigin.loaded);
  if (withOrigin.loaded) {
    const allError = Math.max(0, ...withOrigin.rows.flatMap((row) => NAMES.map((name) => Math.max(...row.runtime[name].map((v, i) => Math.abs(v - row.engine[name][i]))))));
    check(`B3. Orígenes, giro y escala: matrices de mundo iguales en ${withOrigin.rows.length} puntos`, allError <= 0.02, `error máx. ${allError.toExponential(2)} px`);
    const worstOriginPixels = Math.max(...withOrigin.rows.map((r) => r.bad));
    check('B3. Orígenes, giro y escala: píxeles iguales', worstOriginPixels <= 0.0005, `máx. ${(worstOriginPixels * 100).toFixed(4)} % distintos`);
    const spread = Math.max(...withOrigin.rows.map((row) => Math.hypot(row.runtime['Pupila izquierda'][4] - row.runtime['Centro ojo izquierdo'][4], row.runtime['Pupila izquierda'][5] - row.runtime['Centro ojo izquierdo'][5])));
    check('B3. Orígenes, giro y escala: la pupila llega al borde del radio sin pasarse', Math.abs(spread - RADIUS) <= 0.02, `máx. ${spread.toFixed(4)} px, radio ${RADIUS}`);
  }

  // Ciclos de restricciones: Rive imprime "Dependency cycle!" y deja los nodos en la identidad; el exportador omite
  // la restricción que cierra cada ciclo con aviso y lo exportado coincide con el motor, sin errores en la consola.
  const errorsBefore = pageErrors.length;
  const cycle = await run('ciclo', [[10, 10], [380, 390], [200, 100]]);
  check('B5. Ciclos: el runtime carga el .riv', cycle.loaded);
  if (cycle.loaded) {
    const cycleError = Math.max(0, ...cycle.rows.flatMap((row) => NAMES.map((name) => Math.max(...row.runtime[name].map((v, i) => Math.abs(v - row.engine[name][i]))))));
    check('B5. Ciclos: matrices de mundo iguales a las del motor (que ignora la restricción que cierra cada ciclo)', cycleError <= 0.02, `error máx. ${cycleError.toExponential(2)} px`);
    check('B5. Ciclos: el exportador avisa de los dos ciclos', cycle.warnings.length === 2 && cycle.warnings.every((w) => w.includes('cierra un ciclo')), cycle.warnings.join(' | '));
    check('B5. Ciclos: el runtime no imprime "Dependency cycle!"', pageErrors.length === errorsBefore, pageErrors.slice(errorsBefore).join(' | ') || 'consola limpia');
  }

  // Preserve offset: suma el desplazamiento del puntero desde el evento anterior en vez de saltar a él.
  const offset = await run('preserve-offset', [[200, 200], [210, 205], [230, 205], [225, 190], [150, 150], [400, 400]]);
  check('B4. Preserve offset: el runtime carga el .riv', offset.loaded);
  if (offset.loaded) {
    check('B4. Preserve offset: runtime y motor suman lo mismo', maxError(offset.rows) <= 0.02, `error máx. ${maxError(offset.rows).toExponential(2)} px; ${pupilAt(offset.rows[3], 'Pupila izquierda')} tras 4 movimientos`);
    check('B4. Preserve offset: no salta al puntero', Math.abs(offset.rows[0].runtime['Pupila izquierda'][4] - 150) < 0.02 && Math.abs(offset.rows[1].runtime['Pupila izquierda'][4] - 160) < 0.02, `${pupilAt(offset.rows[0], 'Pupila izquierda')}, ${pupilAt(offset.rows[1], 'Pupila izquierda')}`);
  }
  check('Sin errores en la página', pageErrors.length === 0, pageErrors.join(' | '));

  // ---------- C. El editor: Play SM con el ratón real sobre el Stage, Inspector y deshacer ----------
  if (!APP_URL) {
    console.log('C. Editor: se omite (define ANIMADOR_URL con un servidor de pnpm dev, p. ej. http://127.0.0.1:5291/)');
  } else {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
    const editor = await context.newPage();
    const editorErrors = [];
    editor.on('pageerror', (e) => editorErrors.push(e.message));
    editor.on('console', (m) => m.type() === 'error' && editorErrors.push(m.text()));
    await editor.goto(APP_URL);
    await editor.evaluate(() => localStorage.clear());
    await editor.reload();
    await editor.waitForSelector('.stage canvas');
    await editor.getByRole('button', { name: 'File' }).click();
    const chooser = editor.waitForEvent('filechooser');
    await editor.getByRole('button', { name: /^Open/ }).click();
    await (await chooser).setFiles(path.join(ROOT, 'examples', 'gato-ojos.anim.json'));
    await editor.getByText('abierto').first().waitFor();
    await editor.getByRole('button', { name: 'Cerrar aviso' }).click().catch(() => {});

    /** Esquina y escala del artboard en pantalla (por el color de fondo) y centroide de la pupila de cada ojo. */
    const measure = (eyes) =>
      editor.evaluate((eyes) => {
        const canvas = document.querySelector('.stage canvas');
        const { width, height } = canvas;
        const data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;
        const at = (x, y) => [data[(y * width + x) * 4], data[(y * width + x) * 4 + 1], data[(y * width + x) * 4 + 2]];
        // Fondo del artboard: rgb(252, 245, 224).
        let minX = width, minY = height, maxX = 0, maxY = 0;
        for (let y = 0; y < height; y += 2) {
          for (let x = 0; x < width; x += 2) {
            const [r, g, b] = at(x, y);
            if (Math.abs(r - 252) <= 2 && Math.abs(g - 245) <= 2 && Math.abs(b - 224) <= 2) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        const scale = (maxX - minX) / 400;
        const result = { scale, left: minX, top: minY, pupils: [] };
        for (const [ex, ey] of eyes) {
          let sx = 0, sy = 0, n = 0;
          const cx = minX + ex * scale;
          const cy = minY + ey * scale;
          for (let y = Math.floor(cy - 36 * scale); y <= Math.ceil(cy + 36 * scale); y++) {
            for (let x = Math.floor(cx - 32 * scale); x <= Math.ceil(cx + 32 * scale); x++) {
              // Dentro de la esclerótica (sin su aro de 3 px): elipse de 30 x 34 px de radio.
              if (((x - cx) / (30 * scale)) ** 2 + ((y - cy) / (34 * scale)) ** 2 >= 1) continue;
              const [r, g, b] = at(x, y);
              if (r < 70 && g < 70 && b < 70) {
                sx += x;
                sy += y;
                n++;
              }
            }
          }
          result.pupils.push(n > 20 ? [(sx / n - minX) / scale, (sy / n - minY) / scale] : null);
        }
        return result;
      }, eyes);
    const EYES = [LEFT, RIGHT];
    const expectedPupil = (eye, pointer) => {
      const dx = pointer[0] - eye[0];
      const dy = pointer[1] - eye[1];
      const distance = Math.hypot(dx, dy);
      const k = distance > RADIUS ? RADIUS / distance : 1;
      return [eye[0] + dx * k, eye[1] + dy * k];
    };
    mkdirSync(EVIDENCE, { recursive: true });
    const shot = (name) => editor.screenshot({ path: path.join(EVIDENCE, name) });
    const atCentre = (seen) => seen.pupils.every((p, i) => p && Math.hypot(p[0] - EYES[i][0], p[1] - EYES[i][1]) < 1.5);

    let geometry = await measure(EYES);
    let canvasBox = await editor.locator('.stage canvas').boundingBox();
    const mouseTo = async (point, steps = 4) => {
      await editor.mouse.move(canvasBox.x + geometry.left + point[0] * geometry.scale, canvasBox.y + geometry.top + point[1] * geometry.scale, { steps });
      await editor.waitForTimeout(120);
    };
    check('C1. El gato abre con las pupilas en el centro de sus ojos', atCentre(geometry), JSON.stringify(geometry.pupils.map((p) => p && p.map((v) => +v.toFixed(1)))));
    await mouseTo([350, 60]);
    check('C2. Sin Play SM, mover el ratón no mueve las pupilas', atCentre(await measure(EYES)));
    await shot('ojos-editor-design.png');

    // Play SM: el Pointer Move sobre el artboard lleva las pupilas.
    await editor.keyboard.press('Control+Digit4');
    await editor.locator('.list-row', { has: editor.locator('.list-row__name', { hasText: /^Ojos$/ }) }).first().click();
    // Abrir Animations encoge el Stage: se encuadra el artboard (F) y se vuelve a medir dónde está.
    await editor.getByRole('button', { name: 'Encuadrar (F)' }).click();
    await editor.getByRole('button', { name: 'Play SM' }).click();
    await editor.waitForTimeout(300);
    geometry = await measure(EYES);
    canvasBox = await editor.locator('.stage canvas').boundingBox();
    let worst = 0;
    let worstDirection = 0;
    const targets = [[350, 60], [60, 350], [200, 30], [30, 190], [330, 330], [155, 192], [250, 188], ...ring(LEFT, 90)];
    for (const [i, pointer] of targets.entries()) {
      await mouseTo(pointer);
      const seen = await measure(EYES);
      seen.pupils.forEach((p, k) => {
        const want = expectedPupil(EYES[k], pointer);
        worst = Math.max(worst, p ? Math.hypot(p[0] - want[0], p[1] - want[1]) : 99);
        if (p && Math.hypot(pointer[0] - EYES[k][0], pointer[1] - EYES[k][1]) > RADIUS + 20) {
          const angle = (a) => Math.atan2(a[1] - EYES[k][1], a[0] - EYES[k][0]);
          const diff = Math.atan2(Math.sin(angle(pointer) - angle(p)), Math.cos(angle(pointer) - angle(p)));
          worstDirection = Math.max(worstDirection, Math.abs(diff) * (180 / Math.PI));
        }
      });
      if (i === 0) await shot('ojos-editor-play-1.png');
      if (i === 2) await shot('ojos-editor-play-2.png');
    }
    check(`C3. Play SM: las dos pupilas siguen al ratón real en ${targets.length} puntos, dentro del radio ${RADIUS}`, worst < 1.6, `error máx. ${worst.toFixed(2)} px (resolución de la medición en píxeles)`);
    check('C4. Play SM: con el ratón lejos la pupila mira hacia él', worstDirection < 4, `error de dirección máx. ${worstDirection.toFixed(2)} grados`);
    await editor.mouse.move(5, 500, { steps: 6 });
    await editor.getByRole('button', { name: 'Stop SM' }).click();
    await editor.waitForTimeout(150);
    check('C5. Stop SM devuelve las pupilas al centro del ojo (el diseño no se tocó)', atCentre(await measure(EYES)));

    // Inspector: la restricción de la pupila y el listener con sus acciones.
    await editor.keyboard.press('Control+Digit1');
    await editor.locator('.tree__row', { has: editor.locator('.tree__name', { hasText: /^Pupila izquierda$/ }) }).click();
    const target = await editor.getByLabel('Target de la restricción').evaluate((el) => el.options[el.selectedIndex].text.trim());
    const distanceText = await editor.getByLabel('Distancia de la restricción').inputValue();
    check('C6. Inspector de la pupila: Distance con target Centro ojo izquierdo, 14 px y Closer', target === 'Centro ojo izquierdo' && Number(distanceText) === 14 && (await editor.getByRole('button', { name: 'Closer', pressed: true }).count()) === 1, `${target}, ${distanceText}`);
    await shot('ojos-editor-inspector-restriccion.png');

    // Crear una restricción por la interfaz, ver su efecto y deshacerla.
    await editor.locator('.tree__row', { has: editor.locator('.tree__name', { hasText: /^Nariz$/ }) }).click();
    await editor.getByRole('button', { name: '+ Distance' }).click();
    await editor.getByLabel('Target de la restricción').selectOption({ label: 'Cabeza' });
    await editor.getByRole('button', { name: 'Exact' }).click();
    const distanceInput = editor.getByLabel('Distancia de la restricción');
    await distanceInput.fill('60');
    await distanceInput.press('Enter');
    await editor.waitForTimeout(150);
    // La selección dibuja su gizmo encima de la nariz: se deselecciona para medir sus píxeles y se vuelve a seleccionar.
    await editor.locator('.stage canvas').click({ position: { x: 5, y: 5 } });
    const nose = await measureNose(editor, geometry);
    await editor.locator('.tree__row', { has: editor.locator('.tree__name', { hasText: /^Nariz$/ }) }).click();
    check('C8. + Distance en la nariz (Cabeza, Exact, 60 px): la nariz queda a 60 px del centro de la cabeza', Math.abs(nose.distance - 60) < 2, `${nose.distance.toFixed(1)} px`);
    await shot('ojos-editor-nueva-restriccion.png');
    for (let i = 0; i < 4; i++) await editor.keyboard.press('Control+z');
    await editor.waitForTimeout(150);
    check('C9. Deshacer quita la restricción', (await editor.getByRole('button', { name: '+ Distance' }).count()) === 1 && (await editor.locator('.constraint').count()) === 0);

    // Inspector del listener y de sus acciones.
    await editor.keyboard.press('Control+Digit4');
    await editor.locator('.list-row', { has: editor.locator('.list-row__name', { hasText: /^Ojos$/ }) }).first().click();
    await editor.getByRole('tab', { name: 'Listeners' }).click();
    await editor.locator('.list-row', { hasText: 'Seguir al ratón' }).first().click();
    const event = await editor.getByLabel('Evento del listener').evaluate((el) => el.options[el.selectedIndex].text);
    const listenerTarget = await editor.getByLabel('Target del listener').evaluate((el) => el.options[el.selectedIndex].text.trim());
    const aligns = await editor.locator('.sm-action', { hasText: 'Align Target' }).count();
    const alignTargets = await editor.getByLabel('Target de Align Target').evaluateAll((els) => els.map((el) => el.options[el.selectedIndex].text.trim()));
    check('C10. Inspector del listener: target el artboard, Pointer Move y dos acciones Align Target con las pupilas', listenerTarget === 'Gato (artboard)' && event === 'Pointer Move' && aligns === 2 && alignTargets.join(',') === 'Pupila izquierda,Pupila derecha', `${listenerTarget}, ${event}, ${alignTargets.join(',')}`);
    await shot('ojos-editor-listener.png');
    check('C11. Sin errores en la página del editor', editorErrors.length === 0, editorErrors.join(' | '));
    await context.close();
  }
} finally {
  await browser.close();
}

console.log(failed ? `\n${failed} comprobaciones fallidas` : '\nTodo OK');
process.exit(failed ? 1 : 0);
