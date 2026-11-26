// Recortes (Clipping, F79), por la interfaz real en Chrome y contra lottie-web.
//   1. Un círculo y un rectángulo: el rectángulo se recorta con el círculo desde el Inspector (+ en Clipping).
//   2. Píxeles dentro y fuera del recorte, Invert, el círculo oculto (sigue recortando) y apagar el recorte.
//   3. El clic en la parte recortada pasa a lo de detrás (hit-test del Stage).
//   4. Animar el círculo en Animate: píxeles con el playhead en dos fotogramas y durante Play.
//   5. Deshacer, borrar el círculo (el recorte se quita) y deshacer el borrado.
//   6. El documento guardado y su Lottie exportado se comparan en lottie-web con el Stage; y los Lottie de las
//      escenas de scripts/riv/scenes-clip.ts (recortes en grupos, invertidos, varios) también.
// Todas las esperas son por estado (un píxel, una fila, un valor), nunca por tiempo fijo.
// Uso: pnpm dev (otra terminal; $env:ANIMADOR_URL='http://127.0.0.1:5301/' si no es el 5280) y pnpm check:clip.
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { closeOptions, fillRow, openOptions, optionsPopover } from './lib/paint-ui.mjs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { compareLottieClips, readEntries } from './lib/clip-lottie.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP_URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.join(ROOT, 'evidence');
const WORK = mkdtempSync(path.join(os.tmpdir(), 'animador-clip-'));
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath, headless: true });
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};

try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(APP_URL);
  await page.evaluate(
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
  await page.reload();
  await page.waitForSelector('.stage canvas');

  // ---- Utilidades ----
  const BLUE = [46, 120, 250];
  const WHITE = [255, 255, 255];
  const near = (a, b, tolerance = 14) => a.every((v, i) => Math.abs(v - b[i]) <= tolerance);
  /** Color RGB del píxel del canvas del Stage bajo un punto de pantalla. */
  const pixel = (point) =>
    page.evaluate(({ x, y }) => {
      const canvas = document.querySelector('.stage canvas');
      const rect = canvas.getBoundingClientRect();
      const scale = canvas.width / rect.width;
      const [r, g, b] = canvas.getContext('2d', { willReadFrequently: true }).getImageData(Math.round((x - rect.left) * scale), Math.round((y - rect.top) * scale), 1, 1).data;
      return [r, g, b];
    }, point);
  /** Espera (por estado) a que el píxel tenga el color; devuelve el último leído. */
  async function waitPixel(point, color, timeout = 4000) {
    const deadline = Date.now() + timeout;
    let last = await pixel(point);
    while (!near(last, color) && Date.now() < deadline) {
      await page.waitForTimeout(40);
      last = await pixel(point);
    }
    return last;
  }
  const expectPixel = async (label, point, color, name) => {
    const got = await waitPixel(point, color);
    check(`${label}: ${name}`, near(got, color), `rgb(${got})`);
  };
  /** Un píxel que no es azul pleno ni blanco: lo que pinta el círculo semitransparente. */
  const isLight = (rgb) => !near(rgb, BLUE) && !near(rgb, WHITE, 6);
  async function waitLight(point, timeout = 4000) {
    const deadline = Date.now() + timeout;
    let last = await pixel(point);
    while (!isLight(last) && Date.now() < deadline) {
      await page.waitForTimeout(40);
      last = await pixel(point);
    }
    return last;
  }

  const setMode = async (mode) => {
    await page.locator('button[aria-pressed]', { hasText: new RegExp(`^${mode}$`, 'i') }).click();
    await page.waitForFunction(([label]) => [...document.querySelectorAll('button[aria-pressed="true"]')].some((b) => b.textContent.trim().toLowerCase() === label), [mode.toLowerCase()]);
  };
  const setField = async (row, prefix, value) => {
    const rowLocator = page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: new RegExp(`^${row}$`) }) });
    const input = rowLocator.locator('.number-field', { has: page.locator(`span:text-is("${prefix}")`) }).locator('input');
    await input.fill(String(value));
    await input.press('Enter');
  };
  const readField = async (row, prefix) => {
    const rowLocator = page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: new RegExp(`^${row}$`) }) });
    return Number(await rowLocator.locator('.number-field', { has: page.locator(`span:text-is("${prefix}")`) }).locator('input').inputValue());
  };
  /** Trim End (%) del Fill de la forma seleccionada, por el popover Fill Options; añade el Trim Path si aún no lo tiene. */
  const setTrimEnd = async (percent) => {
    await openOptions(page, fillRow(page));
    if ((await optionsPopover(page).locator('.effect-card').count()) === 0) await optionsPopover(page).locator('.paint-effects__head').getByRole('button', { name: /Trim/ }).click();
    const input = optionsPopover(page).getByRole('spinbutton', { name: 'Trim End' });
    await input.fill(String(percent));
    await input.press('Enter');
    await closeOptions(page);
  };
  const setFrame = async (frame) => {
    const current = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
    await current.fill(String(frame));
    await current.press('Enter');
  };
  const drag = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 6 });
    await page.mouse.up();
  };
  const rows = () => page.locator('.tree__row:not(.tree__row--artboard)');
  const rowNames = async () => (await rows().locator('.tree__name').allInnerTexts().catch(() => [])).map((s) => s.trim());
  /** Selecciona por la fila de Hierarchy (la selección en el Stage depende de dónde se pulse). */
  async function selectRow(name) {
    await rows().filter({ hasText: new RegExp(`^${name}$`) }).first().click();
    await page.locator('.tree__row--selected:not(.tree__row--artboard)').first().waitFor();
  }
  const clipping = page.getByTestId('clipping-section');
  const clipRows = () => clipping.locator('[data-clip-id]');
  const deselect = async () => {
    await page.keyboard.press('Escape');
    await page.locator('.tree__row--selected:not(.tree__row--artboard)').first().waitFor({ state: 'detached' });
  };

  const box = await page.locator('.stage canvas').boundingBox();
  const c = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  // El círculo (120 px de diámetro) y, encima, el rectángulo de 280 x 80; el círculo a media opacidad para distinguirlo.
  const A = { x: c.x - 20, y: c.y + 5 }; // dentro del círculo y del rectángulo
  const B = { x: c.x + 100, y: c.y + 5 }; // dentro del rectángulo, fuera del círculo
  const D = { x: c.x - 20, y: c.y - 52 }; // dentro del círculo, fuera del rectángulo

  // ---- 1. Dibujar y recortar desde el Inspector ----
  await page.keyboard.press('KeyO');
  await drag({ x: c.x - 60, y: c.y - 60 }, { x: c.x + 60, y: c.y + 60 });
  await page.locator('.tree__row--selected:not(.tree__row--artboard)').first().waitFor();
  await setField('Opacity', '%', 50);
  await page.keyboard.press('KeyR');
  await drag({ x: c.x - 140, y: c.y - 40 }, { x: c.x + 140, y: c.y + 40 });
  await page.waitForFunction(() => document.querySelectorAll('.tree__row:not(.tree__row--artboard)').length === 2);
  const names = await rowNames();
  check('Hay dos capas: el rectángulo arriba y la elipse debajo', names.length === 2 && /Rectangle/.test(names[0]) && /Ellipse/.test(names[1]), names.join(' | '));
  await expectPixel('Sin recorte', B, BLUE, 'el rectángulo se ve entero (fuera del círculo)');
  check('Sin recorte, el Inspector del rectángulo tiene una sección Clipping vacía', (await clipping.count()) === 1 && (await clipRows().count()) === 0);

  await page.getByTestId('clip-add').click();
  await clipRows().first().waitFor();
  check('El + añade un recorte sin forma elegida', (await clipRows().count()) === 1 && (await clipRows().first().locator('select').inputValue()) === '');
  await expectPixel('Recorte sin forma', B, BLUE, 'todavía no recorta');
  const options = await clipRows().first().locator('select option').allInnerTexts();
  check('El selector ofrece la elipse y no el propio rectángulo', options.some((o) => /Ellipse/.test(o)) && !options.some((o) => /Rectangle/.test(o)), options.join(' | '));
  await clipRows().first().locator('select').selectOption({ label: options.find((o) => /Ellipse/.test(o)) });
  await expectPixel('Recorte con el círculo', B, WHITE, 'fuera del círculo el rectángulo ya no se ve');
  await expectPixel('Recorte con el círculo', A, BLUE, 'dentro del círculo el rectángulo se ve');
  const lightD = await waitLight(D);
  check('Recorte con el círculo: sin el rectángulo, solo se ve el círculo a media opacidad', isLight(lightD) && !near(lightD, BLUE), `rgb(${lightD})`);
  await page.screenshot({ path: path.join(OUT, 'clip-1-recortado.png') });

  // ---- 2. Invert, ocultar la forma y apagar el recorte ----
  await clipRows().first().getByLabel('Invert del recorte').check();
  await expectPixel('Invert', B, BLUE, 'por fuera del círculo el rectángulo se ve');
  const insideInverted = await waitLight(A);
  check('Invert: dentro del círculo no se ve el rectángulo (solo el círculo a media opacidad)', isLight(insideInverted) && !near(insideInverted, BLUE), `rgb(${insideInverted})`);
  await page.screenshot({ path: path.join(OUT, 'clip-2-invert.png') });
  await clipRows().first().getByLabel('Invert del recorte').uncheck();
  await expectPixel('Sin Invert', B, WHITE, 'vuelve a recortar por dentro');

  await rows().nth(1).getByRole('button', { name: 'Ocultar' }).click();
  await expectPixel('Círculo oculto', D, WHITE, 'el círculo ya no se pinta');
  await expectPixel('Círculo oculto', A, BLUE, 'sigue recortando con su trazado');
  await expectPixel('Círculo oculto', B, WHITE, 'y lo de fuera sigue recortado');
  await page.screenshot({ path: path.join(OUT, 'clip-3-oculto.png') });

  await selectRow(names[0]);
  await clipRows().first().getByLabel('Recorte activo').uncheck();
  await expectPixel('Recorte apagado', B, BLUE, 'el rectángulo se ve entero');
  await clipRows().first().getByLabel('Recorte activo').check();
  await expectPixel('Recorte activo otra vez', B, WHITE, 'recorta de nuevo');

  // ---- 2b. El Trim Path de la forma que recorta cuenta (medido en el runtime 2.45.0) ----
  // Cuatro puntos en las diagonales del círculo, dentro del rectángulo: sin Trim se ven los cuatro y con End 50 % media
  // elipse cerrada por su cuerda, que deja dos (la cuerda sigue uno de los ejes del círculo).
  const diagonals = [-30, 30].flatMap((dx) => [-30, 30].map((dy) => ({ x: c.x + dx, y: c.y + dy })));
  const visibleDiagonals = async (expected) => {
    const deadline = Date.now() + 4000;
    let count = 0;
    do {
      count = 0;
      for (const point of diagonals) if (near(await pixel(point), BLUE)) count++;
      if (count === expected) break;
      await page.waitForTimeout(40);
    } while (Date.now() < deadline);
    return count;
  };
  check('Sin Trim Path, los cuatro puntos dentro del círculo se ven', (await visibleDiagonals(4)) === 4);
  await selectRow(names[1]);
  await setTrimEnd(50);
  check('Con Trim End 50 % en la forma que recorta, solo se ven dos de los cuatro puntos', (await visibleDiagonals(2)) === 2, `${await visibleDiagonals(2)} puntos`);
  await page.screenshot({ path: path.join(OUT, 'clip-3b-trim.png') });
  await setTrimEnd(100);
  check('Con Trim End 100 % vuelven los cuatro', (await visibleDiagonals(4)) === 4);

  // ---- 3. El clic en lo recortado pasa a lo de detrás ----
  await deselect();
  await page.mouse.click(B.x, B.y);
  await page.waitForTimeout(150);
  check('Clic en la parte recortada (dentro del rectángulo, fuera del círculo): no selecciona el rectángulo', (await page.locator('.tree__row--selected:not(.tree__row--artboard)').count()) === 0);
  await page.mouse.click(A.x, A.y);
  await page.locator('.tree__row--selected:not(.tree__row--artboard)').first().waitFor();
  check('Clic en la parte visible: selecciona el rectángulo', /Rectangle/.test(await page.locator('.tree__row--selected:not(.tree__row--artboard)').first().innerText()));

  // ---- 4. Animar el círculo y medir con el playhead y en Play ----
  await selectRow(names[1]);
  const circleX = await readField('Position', 'X');
  await page.keyboard.press('Tab');
  await page.getByRole('region', { name: 'Timeline', exact: true }).getByRole('button', { name: '+ Timeline' }).click();
  await page.getByRole('button', { name: 'Key x' }).waitFor();
  await page.getByRole('button', { name: 'Key x' }).click();
  await page.locator('.key-btn[data-key-state="onKey"]').first().waitFor();
  await setFrame(30);
  await setField('Position', 'X', circleX + 100);
  await page.waitForFunction(() => document.querySelectorAll('.keyframe:not(.keyframe--summary)').length >= 2);
  // El Stage cambia de tamaño al abrir el Timeline: se vuelve a medir y a deseleccionar para que no haya gizmo encima.
  const box2 = await page.locator('.stage canvas').boundingBox();
  const c2 = { x: Math.round(box2.x + box2.width / 2), y: Math.round(box2.y + box2.height / 2) };
  const dx = c2.x - c.x;
  const dy = c2.y - c.y;
  const shifted = (p) => ({ x: p.x + dx, y: p.y + dy });
  const [A2, B2] = [shifted(A), shifted(B)];
  await deselect();
  await setFrame(30);
  await expectPixel('Frame 30', B2, BLUE, 'el círculo ha llegado a la derecha: el rectángulo se ve donde estaba recortado');
  await expectPixel('Frame 30', { x: A2.x - 40, y: A2.y }, WHITE, 'y a la izquierda ya no se ve');
  await setFrame(0);
  await expectPixel('Frame 0', B2, WHITE, 'el círculo está a la izquierda: recorta la derecha');
  await expectPixel('Frame 0', A2, BLUE, 'y se ve el centro');
  await page.screenshot({ path: path.join(OUT, 'clip-4-animado.png') });

  // En Play: se miden tres estados en el tiempo (solo se ve el punto de la izquierda, ninguno de los dos, solo el de la derecha).
  const seen = await (async () => {
    await page.getByRole('button', { name: 'Play' }).click();
    const result = await page.evaluate(
      ({ left, right }) =>
        new Promise((resolve) => {
          const canvas = document.querySelector('.stage canvas');
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          const rect = canvas.getBoundingClientRect();
          const scale = canvas.width / rect.width;
          const blue = (p) => Math.abs(p[0] - 46) < 14 && Math.abs(p[1] - 120) < 14 && Math.abs(p[2] - 250) < 14;
          const white = (p) => p[0] > 248 && p[1] > 248 && p[2] > 248;
          const at = (point) => ctx.getImageData(Math.round((point.x - rect.left) * scale), Math.round((point.y - rect.top) * scale), 1, 1).data;
          const states = new Set();
          const deadline = performance.now() + 6000;
          const tick = () => {
            const l = at(left);
            const r = at(right);
            if (blue(l) && white(r)) states.add('izquierda');
            else if (white(l) && white(r)) states.add('ninguno');
            else if (white(l) && blue(r)) states.add('derecha');
            if (states.size === 3 || performance.now() > deadline) resolve([...states]);
            else requestAnimationFrame(tick);
          };
          tick();
        }),
      { left: { x: A2.x - 20, y: A2.y }, right: B2 },
    );
    await page.getByRole('button', { name: 'Pause' }).click();
    return result;
  })();
  check('En Play el recorte sigue al círculo: se ven el estado inicial, uno intermedio y el final', seen.length === 3, seen.join(', '));

  // ---- 5. Deshacer, borrar la forma que recorta y deshacer el borrado ----
  await setMode('Design');
  await selectRow(names[1]);
  await page.keyboard.press('Delete');
  await page.waitForFunction(() => document.querySelectorAll('.tree__row:not(.tree__row--artboard)').length === 1);
  await selectRow(names[0]);
  check('Al borrar el círculo se quita el recorte del rectángulo', (await clipRows().count()) === 0, `${await clipRows().count()} recortes`);
  await page.keyboard.press('Control+KeyZ');
  await page.waitForFunction(() => document.querySelectorAll('.tree__row:not(.tree__row--artboard)').length === 2);
  await selectRow(names[0]);
  check('Deshacer el borrado devuelve el círculo y el recorte', (await clipRows().count()) === 1 && (await clipRows().first().locator('select').inputValue()) !== '');

  // ---- 6. Guardar, exportar a Lottie y comparar con lottie-web ----
  const download = async (action) => {
    const waiting = page.waitForEvent('download');
    await action();
    const d = await waiting;
    const target = path.join(WORK, d.suggestedFilename());
    await d.saveAs(target);
    return target;
  };
  const fileMenu = async (name) => {
    await page.getByRole('button', { name: 'File' }).click();
    await page.getByRole('button', { name }).click();
  };
  const savedPath = await download(() => fileMenu(/^Save(?! As)/));
  const lottiePath = await download(() => fileMenu(/Export for Runtime/));
  const rivPath = await download(() => fileMenu(/Export \.riv/));
  const savedDoc = JSON.parse(await readFile(savedPath, 'utf8')).document;
  const lottie = JSON.parse(await readFile(lottiePath, 'utf8'));
  const riv = readFileSync(rivPath);
  const saved = savedDoc.artboards[0];
  const rectangle = saved.children.find((n) => n.geometry?.kind === 'rectangle');
  check('El archivo guardado lleva el recorte del rectángulo con la elipse como forma', rectangle?.clips?.length === 1 && rectangle.clips[0].sourceId === saved.children.find((n) => n.geometry?.kind === 'ellipse')?.id && rectangle.clips[0].invert === false);
  check('El Lottie exportado lleva un matte (td) y la capa recortada (tt)', lottie.layers.some((l) => l.td === 1) && lottie.layers.some((l) => l.tt === 1));
  check('El .riv exportado es un archivo de Rive', riv.subarray(0, 4).toString() === 'RIVE', `${riv.length} bytes`);
  const exportNotice = (await page.locator('.toast span').allInnerTexts()).join(' | ');
  check('La exportación no avisa de nada raro', !/avis/i.test(exportNotice), exportNotice);

  const bundle = await build({ root: ROOT, configFile: false, logLevel: 'silent', build: { write: false, minify: false, assetsInlineLimit: Infinity, lib: { entry: path.join(ROOT, 'scripts', 'riv', 'browser.ts'), formats: ['iife'], name: 'animadorBrowser', fileName: 'browser' } } });
  const bundleCode = (Array.isArray(bundle) ? bundle[0] : bundle).output[0].code;
  const animationName = saved.animations[0].name;
  const uiEntry = { name: 'documento-de-la-interfaz', document: savedDoc, lottie, animation: animationName, frames: [0, 10, 20, 29.5] };

  // Lo que dibuja la interfaz y lo que reproduce lottie-web, y las escenas de recortes (sin las de huesos: Lottie no puede deformar).
  execSync(`pnpm exec vite-node scripts/clip-lottie-build.ts "${WORK}"`, { cwd: ROOT, stdio: 'inherit' });
  const sceneEntries = readEntries(path.join(WORK, 'clip-lottie.json'));
  const withBones = sceneEntries.filter((entry) => entry.name.includes('huesos'));
  const comparable = sceneEntries.filter((entry) => !entry.name.includes('huesos'));
  await compareLottieClips({ context, root: ROOT, bundleCode, entries: [uiEntry, ...comparable], check, tolerance: { 'clip-basico': 0.0012, 'clip-jerarquia': 0.0008 } });
  for (const entry of withBones) {
    check(`Lottie ${entry.name}: avisa de que la forma enlazada a huesos recorta sin deformar`, entry.warnings.some((w) => w.startsWith('Recorte con una forma enlazada a huesos')), entry.warnings.join(' | '));
  }
  check('Sin errores en la página de la aplicación', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
}
console.log(failed === 0 ? '\nTodo OK' : `\n${failed} comprobaciones fallan`);
process.exit(failed === 0 ? 0 : 1);
