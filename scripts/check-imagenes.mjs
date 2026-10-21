// Importar imágenes (F60) por la interfaz, en Chrome real, de principio a fin:
//   1. Arrastrar PNG generados al Stage (uno y varios a la vez), File > Import Image y pegar del portapapeles.
//   2. Capas Image en Hierarchy, Inspector (tamaño original), Assets (un asset por imagen distinta), deshacer y rehacer.
//   3. Selección por los píxeles opacos (el clic sobre lo transparente pasa a lo de detrás), marquee, candado
//      y doble clic en un grupo con imágenes; mover con el ratón.
//   4. Animar posición, escala, giro y opacidad en Animate, guardar, exportar a Lottie y a .riv.
//   5. Lo exportado se reproduce en una segunda página: el Lottie con lottie-web (canvas) y el .riv con el runtime
//      oficial de Rive, y sus píxeles se comparan con los de nuestro renderer a varios fotogramas.
//   6. Errores: un proyecto con una imagen dañada se abre con aviso, marcador en el Stage y en Assets, y no se exporta; un proyecto
//      que no cabe en localStorage se autoguarda en IndexedDB y vuelve al recargar.
// Los PNG se generan aquí mismo (canvas del navegador): no hay imágenes versionadas ni capturas commiteadas.
// El arrastre de archivos se simula con eventos dragover/drop y un DataTransfer con File reales (Playwright no
// puede arrastrar desde el explorador del sistema); File > Import Image usa el selector de archivos de verdad.
// Uso: pnpm dev (en otra terminal) y después node scripts/check-imagenes.mjs   (pnpm check:imagenes)
// Con otro puerto: $env:ANIMADOR_URL='http://127.0.0.1:5281/'. Capturas en evidence\ (ignorada) y código 1 si algo falla.
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP_URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.join(ROOT, 'evidence');
const RUNTIME_DIR = path.join(ROOT, 'node_modules', '@rive-app', 'canvas-advanced');
const LOTTIE_FILE = path.join(ROOT, 'node_modules', 'lottie-web', 'build', 'player', 'lottie_canvas.min.js');
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
await mkdir(OUT, { recursive: true });
// Lo que se descarga (el proyecto con sus bitmaps, el Lottie y el .riv) va a una carpeta temporal, no a evidence\.
const DOWNLOADS = await mkdtemp(path.join(os.tmpdir(), 'animador-imagenes-'));

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const browser = await chromium.launch({ executablePath, headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1, acceptDownloads: true });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(APP_URL).origin }).catch(() => {});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.goto(APP_URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.stage canvas');
  const box = await page.locator('.stage canvas').boundingBox();
  const centre = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  const at = (dx, dy) => [centre.x + dx, centre.y + dy];
  /** Un punto dentro del círculo rojo (no el del origen, donde el gizmo de la selección dibuja encima ni sus flechas). */
  const body = ([x, y]) => [x - 18, y + 18];

  // ---- utilidades ----
  const rows = async () => (await page.locator('.tree__row:not(.tree__row--artboard) .tree__name').allTextContents()).map((t) => t.trim());
  const selected = async () => (await page.locator('.tree__row--selected:not(.tree__row--artboard) .tree__name').allTextContents()).map((t) => t.trim());
  const pixel = (x, y) =>
    page.evaluate(
      ([px, py]) => {
        const canvas = document.querySelector('.stage canvas');
        const rect = canvas.getBoundingClientRect();
        return [...canvas.getContext('2d', { willReadFrequently: true }).getImageData(Math.round(px - rect.left), Math.round(py - rect.top), 1, 1).data];
      },
      [x, y],
    );
  /** ¿El píxel de pantalla es rojo opaco (el centro de la figura de prueba)? */
  const isRed = async (point) => {
    const [r, g, b] = await pixel(...point);
    return r > 200 && g < 80 && b < 80;
  };
  /** Espera a que el Stage haya pintado la imagen (se decodifica aparte). */
  const redAt = async (point, wanted = true) => {
    for (let i = 0; i < 40; i++) {
      if ((await isRed(point)) === wanted) return true;
      await page.waitForTimeout(50);
    }
    return false;
  };
  const autosave = async () => {
    await page.waitForTimeout(1100);
    // La copia de esta sesión: la entrada más reciente del historial de IndexedDB.
    const text = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('animador', 1);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const store = open.result.transaction('autosave').objectStore('autosave');
            const metas = store.getAll(IDBKeyRange.bound('meta:', 'meta:￿'));
            metas.onsuccess = () => {
              const newest = metas.result.sort((x, y) => y.savedAt.localeCompare(x.savedAt))[0];
              const read = store.get(`text:${newest.id}`);
              read.onsuccess = () => resolve(read.result);
            };
          };
        }),
    );
    return JSON.parse(text).document;
  };
  const drag = async (from, to) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
    await page.mouse.move(...to, { steps: 4 });
    await page.mouse.up();
  };
  const setField = async (row, prefix, value) => {
    const rowLocator = page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: new RegExp(`^${row}$`) }) });
    const input = prefix ? rowLocator.locator('.number-field', { has: page.locator(`span:text-is("${prefix}")`) }).locator('input') : rowLocator.locator('input').first();
    await input.fill(String(value));
    await input.press('Enter');
  };
  const readField = async (row, prefix) => {
    const rowLocator = page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: new RegExp(`^${row}$`) }) });
    const input = prefix ? rowLocator.locator('.number-field', { has: page.locator(`span:text-is("${prefix}")`) }).locator('input') : rowLocator.locator('input').first();
    return Number(await input.inputValue());
  };

  /** PNG con alfa generados con el canvas del navegador: círculo opaco, borde antialiasado y anillo semitransparente. */
  const makePngs = () =>
    page.evaluate(async () => {
      const toBytes = async (canvas) => [...new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())];
      const head = new OffscreenCanvas(120, 100);
      let g = head.getContext('2d');
      g.fillStyle = 'rgba(30, 90, 230, 0.55)';
      g.beginPath();
      g.arc(60, 50, 46, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgb(230, 40, 40)';
      g.beginPath();
      g.arc(60, 50, 34, 0, Math.PI * 2);
      g.fill();
      const arm = new OffscreenCanvas(40, 120);
      g = arm.getContext('2d');
      const gradient = g.createLinearGradient(0, 0, 0, 120);
      gradient.addColorStop(0, 'rgba(20, 170, 80, 1)');
      gradient.addColorStop(1, 'rgba(20, 170, 80, 0.2)');
      g.fillStyle = gradient;
      g.beginPath();
      g.roundRect(8, 4, 24, 112, 12);
      g.fill();
      return { cabeza: await toBytes(head), brazo: await toBytes(arm) };
    });
  const pngs = await makePngs();
  const file = (name, key) => ({ name, mimeType: 'image/png', bytes: pngs[key] });

  /** Suelta archivos sobre el Stage en un punto de pantalla: dragenter, dragover y drop con un DataTransfer real. */
  const dropFiles = (files, point) =>
    page.evaluate(
      ({ files: list, x, y }) => {
        const transfer = new DataTransfer();
        for (const f of list) transfer.items.add(new File([new Uint8Array(f.bytes)], f.name, { type: f.mimeType }));
        const stage = document.querySelector('.stage');
        const init = { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: transfer };
        for (const type of ['dragenter', 'dragover', 'drop']) stage.dispatchEvent(new DragEvent(type, init));
      },
      { files, x: point[0], y: point[1] },
    );

  // ---- 1. Arrastrar un PNG al Stage ----
  const dropPoint = at(-90, -250);
  await dropFiles([file('cabeza.png', 'cabeza')], dropPoint);
  await page.waitForSelector('.tree__row:has-text("cabeza")');
  check('Soltar un PNG en el Stage crea la capa en Hierarchy', (await rows()).join() === 'cabeza', (await rows()).join());
  check('La capa nueva queda seleccionada', (await selected()).join() === 'cabeza');
  check('Hierarchy le pone el icono de imagen', (await page.locator('.tree__row:has-text("cabeza") .tree__icon svg path').first().getAttribute('d')).startsWith('M3.5 5h17v14h-17z'));
  check('Se pinta en el Stage bajo el puntero del drop (centrada)', await redAt(body(dropPoint)), `píxel ${(await pixel(...body(dropPoint))).join(',')}`);
  check('Su alfa se respeta: la esquina transparente del bitmap deja ver el artboard blanco', await (async () => {
    const [r, g, b] = await pixel(dropPoint[0] - 52, dropPoint[1] - 40);
    return r > 240 && g > 240 && b > 240;
  })());
  check('El Inspector enseña el tamaño original', (await page.locator('.inspector').innerText()).includes('120 × 100 px'));
  await page.screenshot({ path: path.join(OUT, 'imagenes-01-drop.png') });

  // ---- 2. Varios PNG a la vez, y deshacer de una sola vez ----
  const dropTwo = at(90, -250);
  await dropFiles([file('cabeza-2.png', 'cabeza'), file('brazo.png', 'brazo')], dropTwo);
  await page.waitForSelector('.tree__row:has-text("brazo")');
  check('Varios PNG a la vez: una capa por archivo', (await rows()).join() === 'brazo,cabeza-2,cabeza', (await rows()).join());
  check('Las capas nuevas quedan seleccionadas', (await selected()).length === 2);
  await page.keyboard.press('Control+z');
  check('Deshacer quita todas las del mismo import de una vez', (await rows()).join() === 'cabeza', (await rows()).join());
  await page.keyboard.press('Control+Shift+z');
  check('Rehacer las vuelve a poner', (await rows()).join() === 'brazo,cabeza-2,cabeza', (await rows()).join());

  // ---- 3. Mismo PNG: un solo asset ----
  let doc = await autosave();
  check('El mismo PNG usado dos veces comparte un solo asset (cabeza y cabeza-2); brazo es otro', doc.images.length === 2 && new Set(doc.artboards[0].children.filter((n) => n.type === 'image').map((n) => n.assetId)).size === 2, `assets ${doc.images.length}`);
  check('El .anim.json lleva el bitmap en base64 con su tamaño', doc.images.every((i) => i.format === 'png' && i.data.startsWith('iVBORw0KGgo') && i.width > 0), doc.images.map((i) => `${i.name} ${i.width}x${i.height} ${Math.round((i.data.length * 3) / 4)} B`).join('; '));
  await page.keyboard.press('Control+3');
  check('Assets lista las imágenes con sus usos', (await page.locator('.panel').innerText()).includes('cabeza.png') && (await page.locator('.panel').innerText()).includes('2 usos'));
  await page.keyboard.press('Control+1');

  // ---- 4. File > Import Image (selector de archivos real) y pegar ----
  await page.getByRole('button', { name: 'File' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Import Image/ }).click();
  await (await chooser).setFiles({ name: 'desde-menu.png', mimeType: 'image/png', buffer: Buffer.from(pngs.brazo) });
  await page.waitForSelector('.tree__row:has-text("desde-menu")');
  check('File > Import Image crea la capa', (await rows())[0] === 'desde-menu', (await rows()).join());
  await page.evaluate((bytes) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], 'image.png', { type: 'image/png' }));
    document.body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }));
  }, pngs.cabeza);
  await page.waitForSelector('.tree__row:has-text("image")');
  check('Pegar una imagen del portapapeles crea la capa centrada en el artboard', (await rows())[0] === 'image', (await rows()).join());
  // Se limpian las dos capas de prueba (un paso de deshacer cada una).
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  check('Deshacer las quita (importar es un paso)', (await rows()).join() === 'brazo,cabeza-2,cabeza', (await rows()).join());
  // Se aparta lo que no se usa: se deja solo "cabeza" y se prueba con ella.
  await page.locator('.tree__row:has-text("brazo")').click();
  await page.locator('.tree__row:has-text("cabeza-2")').click({ modifiers: ['Control'] });
  await page.keyboard.press('Delete');
  check('Delete borra las capas', (await rows()).join() === 'cabeza', (await rows()).join());
  await page.keyboard.press('Control+z');
  check('Deshacer el borrado las recupera', (await rows()).length === 3, (await rows()).join());
  await page.keyboard.press('Control+Shift+z');
  check('Rehacer el borrado', (await rows()).join() === 'cabeza', (await rows()).join());

  // ---- 5. Selección por píxeles, mover con el ratón ----
  await page.mouse.click(...at(0, 250)); // vacío
  check('Un clic en vacío deselecciona', (await selected()).length === 0);
  await page.mouse.click(dropPoint[0] - 52, dropPoint[1] - 40); // esquina transparente del bitmap
  check('Clic sobre un píxel transparente del PNG no la selecciona (pasa a lo de detrás)', (await selected()).length === 0, (await selected()).join());
  await page.mouse.click(...body(dropPoint)); // zona opaca
  check('Clic sobre un píxel opaco la selecciona', (await selected()).join() === 'cabeza');
  await page.mouse.click(...at(0, 250));
  await drag([dropPoint[0] - 75, dropPoint[1] - 70], [dropPoint[0] - 40, dropPoint[1] - 35]); // marquee que solo roza la esquina de la caja, sobre píxeles transparentes
  check('El marquee la selecciona por su caja', (await selected()).join() === 'cabeza', (await selected()).join());
  const moved = at(60, -120);
  await drag(body(dropPoint), body(moved));
  check('Arrastrar la imagen con el ratón la mueve', (await redAt(body(moved))) && (await redAt(body(dropPoint), false)), `en destino ${(await pixel(...body(moved))).join(',')}`);
  await page.keyboard.press('Control+z');
  check('Deshacer el movimiento la devuelve a su sitio', (await redAt(body(dropPoint))) && (await redAt(body(moved), false)));
  await page.keyboard.press('Control+Shift+z');
  check('Rehacer el movimiento', await redAt(body(moved)));
  // Bloqueo: una capa bloqueada no se selecciona desde el Stage.
  await page.mouse.click(...at(0, 250));
  await page.locator('.tree__row:has-text("cabeza")').getByRole('button', { name: 'Bloquear' }).click();
  await page.mouse.click(...body(moved));
  check('Una imagen bloqueada no se selecciona desde el Stage', (await selected()).length === 0);
  await page.locator('.tree__row:has-text("cabeza")').getByRole('button', { name: 'Desbloquear' }).click();

  // ---- 6. Doble clic en un grupo con imágenes ----
  await dropFiles([file('brazo.png', 'brazo')], at(-60, 150));
  await page.waitForSelector('.tree__row:has-text("brazo")');
  await page.locator('.tree__row:has-text("brazo")').click();
  await page.locator('.tree__row:has-text("cabeza")').click({ modifiers: ['Control'] });
  await page.keyboard.press('Control+g');
  check('Ctrl+G agrupa las imágenes', (await rows()).join() === 'Group,brazo,cabeza', (await rows()).join());
  await page.mouse.click(...at(0, 250));
  await page.mouse.dblclick(...body(moved));
  check('Doble clic sobre una imagen en un grupo baja al hijo bajo el puntero', (await selected()).join() === 'cabeza', (await selected()).join());
  await page.locator('.tree__row:has-text("Group")').click();
  await page.keyboard.press('Control+Shift+g');
  check('Ctrl+Shift+G desagrupa y las imágenes siguen donde estaban', (await rows()).join() === 'brazo,cabeza' && (await redAt(body(moved))), (await rows()).join());

  // ---- 7. Animar posición, escala, giro y opacidad ----
  await page.locator('.tree__row:has-text("cabeza")').click();
  await page.keyboard.press('Tab');
  const addTimeline = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
  if (await addTimeline.count()) await addTimeline.click();
  const current = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
  await current.fill('0');
  await current.press('Enter');
  for (const property of ['x', 'y', 'rotation', 'scaleX', 'scaleY', 'opacity']) await page.locator(`.inspector .key-btn[aria-label="Key ${property}"]`).click();
  await current.fill('30');
  await current.press('Enter');
  await setField('Position', 'X', 300);
  await setField('Rotation', '', 90);
  await setField('Scale', 'X', 150);
  await setField('Scale', 'Y', 60);
  await setField('Opacity', '', 50);
  const keyStates = await Promise.all(['x', 'rotation', 'scaleX', 'scaleY', 'opacity'].map((p) => page.locator(`.inspector .key-btn[aria-label="Key ${p}"]`).getAttribute('data-key-state')));
  check('En Animate, cambiar posición, giro, escala y opacidad de la imagen crea las keys en el playhead', keyStates.every((s) => s === 'onKey'), keyStates.join());
  await current.fill('15');
  await current.press('Enter');
  // El Inspector se actualiza un render después del playhead: se espera hasta 1 s.
  let midRotation = 0;
  let midOpacity = 0;
  for (let i = 0; i < 20 && Math.abs(midRotation - 45) > 0.6; i++) {
    await page.waitForTimeout(50);
    midRotation = await readField('Rotation', '');
    midOpacity = await readField('Opacity', '');
  }
  check('A mitad de la animación los valores se interpolan', Math.abs(midRotation - 45) < 0.6 && Math.abs(midOpacity - 75) < 1, `giro ${midRotation}, opacidad ${midOpacity}`);
  await page.screenshot({ path: path.join(OUT, 'imagenes-02-animate.png') });
  await current.fill('0');
  await current.press('Enter');
  await page.keyboard.press('Tab');

  // Test Lottie: lottie-web (SVG) junto al motor; la imagen animada tiene que estar en el DOM y coincidir.
  await page.getByRole('button', { name: 'Test Lottie' }).click();
  const status = page.getByTestId('lottie-comparison-status');
  await status.waitFor({ timeout: 15000 });
  check('Test Lottie: las capas de imagen animadas coinciden con el motor en cada muestra', (await status.innerText()).startsWith('Coinciden las'), await status.innerText());
  check('Test Lottie: lottie-web pinta la imagen (elemento <image> con el data URI)', (await page.locator('[data-testid="lottie-player"] image').count()) >= 1);
  await page.screenshot({ path: path.join(OUT, 'imagenes-03-test-lottie.png') });
  await page.locator('.dialog__close').click();

  // ---- 8. Guardar y exportar ----
  const download = async (action) => {
    const waiting = page.waitForEvent('download');
    await action();
    const d = await waiting;
    const target = path.join(DOWNLOADS, d.suggestedFilename());
    await d.saveAs(target);
    return { name: d.suggestedFilename(), path: target };
  };
  const fileMenu = async (name) => {
    await page.getByRole('button', { name: 'File' }).click();
    await page.getByRole('button', { name: name }).click();
  };
  const saved = await download(() => fileMenu(/^Save(?! As)/));
  const lottieFile = await download(() => fileMenu(/Export for Runtime/));
  const rivFile = await download(() => fileMenu(/Export \.riv/));
  const savedDoc = JSON.parse(await readFile(saved.path, 'utf8')).document;
  const lottie = JSON.parse(await readFile(lottieFile.path, 'utf8'));
  const riv = await readFile(rivFile.path);
  check('El .anim.json guardado lleva las imágenes y las capas', savedDoc.images.length === 2 && savedDoc.artboards[0].children.filter((n) => n.type === 'image').length === 2, `${saved.name}, ${(await readFile(saved.path)).length} bytes`);
  check('El Lottie lleva capas de imagen (ty 2) con su asset en data URI, sin duplicar', lottie.layers.filter((l) => l.ty === 2).length === 2 && lottie.assets.length === 2 && lottie.assets.every((a) => a.p.startsWith('data:image/png;base64,')), `${lottie.assets.length} assets`);
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const pngCount = (() => {
    let count = 0;
    for (let i = riv.indexOf(pngSignature); i >= 0; i = riv.indexOf(pngSignature, i + 1)) count++;
    return count;
  })();
  check('El .riv es un archivo de Rive con los dos PNG embebidos tal cual', riv.subarray(0, 4).toString() === 'RIVE' && pngCount === 2, `${riv.length} bytes, ${pngCount} PNG`);
  const notice = (await page.locator('.toast span').allInnerTexts()).join(' | ');
  check('La exportación no avisa de nada raro (sin avisos del exportador)', notice === '.riv exportado' && !notice.includes('avisos'), notice);

  // ---- 9. Reproducir lo exportado en otra página y comparar píxeles ----
  const bundle = await build({
    root: ROOT,
    configFile: false,
    logLevel: 'silent',
    build: { write: false, minify: false, assetsInlineLimit: Infinity, lib: { entry: path.join(ROOT, 'scripts', 'riv', 'browser.ts'), formats: ['iife'], name: 'animadorBrowser', fileName: 'browser' } },
  });
  const bundleCode = (Array.isArray(bundle) ? bundle[0] : bundle).output[0].code;
  const ORIGIN = 'http://imagenes.local';
  const served = {
    '/': { body: '<!doctype html><div id="lottie"></div><canvas id="a"></canvas><canvas id="b"></canvas>', type: 'text/html' },
    '/canvas_advanced.mjs': { body: readFileSync(path.join(RUNTIME_DIR, 'canvas_advanced.mjs')), type: 'text/javascript' },
    '/rive.wasm': { body: readFileSync(path.join(RUNTIME_DIR, 'rive.wasm')), type: 'application/wasm' },
    '/scene.riv': { body: riv, type: 'application/octet-stream' },
  };
  const compare = await context.newPage();
  const compareErrors = [];
  compare.on('pageerror', (e) => compareErrors.push(e.message));
  await compare.route(`${ORIGIN}/**`, (route) => {
    const hit = served[new URL(route.request().url()).pathname];
    return hit ? route.fulfill({ status: 200, contentType: hit.type, body: hit.body }) : route.fulfill({ status: 404, body: '' });
  });
  await compare.goto(`${ORIGIN}/`);
  await compare.addScriptTag({ content: bundleCode });
  await compare.addScriptTag({ path: LOTTIE_FILE });
  const animationName = savedDoc.artboards[0].animations[0].name;
  const result = await compare.evaluate(
    async ({ document: doc, lottieJson, name, frames }) => {
      const { default: RiveCanvas } = await import('/canvas_advanced.mjs');
      const rive = await RiveCanvas({ locateFile: () => '/rive.wasm' });
      const file = await rive.load(new Uint8Array(await (await fetch('/scene.riv')).arrayBuffer()));
      const artboardDoc = doc.artboards[0];
      const { width, height } = artboardDoc;
      await window.animador.prepare(doc.fonts ?? [], [], doc.images ?? []);
      const [ours, theirs, lottieCanvasHost] = [document.getElementById('a'), document.getElementById('b'), document.getElementById('lottie')];
      for (const canvas of [ours, theirs]) {
        canvas.width = width;
        canvas.height = height;
      }
      ours.getContext('2d', { willReadFrequently: true });
      theirs.getContext('2d', { willReadFrequently: true });
      const pixels = (canvas) => canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;
      const measure = (a, b) => {
        let bad = 0;
        let max = 0;
        let inked = 0;
        for (let i = 0; i < a.length; i += 4) {
          let d = 0;
          for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(a[i + c] - b[i + c]));
          if (d > max) max = d;
          if (d > 40) bad++;
          if (a[i] < 235 || a[i + 1] < 235 || a[i + 2] < 235) inked++;
        }
        return { bad: bad / (a.length / 4), max, inked };
      };
      // Lottie con lottie-web (canvas), a tamaño natural.
      lottieCanvasHost.style.cssText = `width:${width}px;height:${height}px`;
      const player = window.lottie.loadAnimation({ container: lottieCanvasHost, renderer: 'canvas', loop: false, autoplay: false, animationData: lottieJson, rendererSettings: { clearCanvas: true } });
      await new Promise((resolve) => (player.isLoaded ? resolve() : player.addEventListener('DOMLoaded', resolve)));
      await new Promise((resolve) => setTimeout(resolve, 300));
      const lottieCanvas = lottieCanvasHost.querySelector('canvas');
      const lottiePixels = () => {
        const copy = document.createElement('canvas');
        copy.width = width;
        copy.height = height;
        const g = copy.getContext('2d', { willReadFrequently: true });
        g.drawImage(lottieCanvas, 0, 0, width, height);
        return g.getImageData(0, 0, width, height).data;
      };
      // Rive: el artboard del runtime, una instancia nueva por fotograma.
      const renderer = rive.makeRenderer(theirs, false);
      const animation = doc.artboards[0].animations.find((a) => a.name === name);
      const out = [];
      for (const frame of frames) {
        window.animador.draw(ours, window.animador.pose(doc, name, frame));
        const mine = pixels(ours);
        player.goToAndStop(frame, true);
        await new Promise((resolve) => setTimeout(resolve, 60));
        const lottieResult = measure(mine, lottiePixels());
        const artboard = file.artboardByName(artboardDoc.name);
        const instance = new rive.LinearAnimationInstance(artboard.animationByName(name), artboard);
        instance.advance(frame / animation.fps);
        instance.apply(1);
        artboard.advance(0);
        renderer.clear();
        renderer.save();
        renderer.align(rive.Fit.none, rive.Alignment.topLeft, { minX: 0, minY: 0, maxX: width, maxY: height }, artboard.bounds);
        artboard.draw(renderer);
        renderer.restore();
        renderer.flush();
        rive.resolveAnimationFrame();
        out.push({ frame, lottie: lottieResult, riv: measure(mine, pixels(theirs)) });
        instance.delete();
        artboard.delete();
      }
      return out;
    },
    { document: savedDoc, lottieJson: lottie, name: animationName, frames: [0, 10, 15, 30 - 0.5] },
  );
  for (const row of result) {
    check(`Lottie en lottie-web, frame ${row.frame}: píxeles del editor y del Lottie`, row.lottie.bad <= 0.002 && row.lottie.inked > 500, `${(row.lottie.bad * 100).toFixed(3)} % distintos (máx. canal ${row.lottie.max}), ${row.lottie.inked} píxeles con imagen`);
    check(`.riv en el runtime de Rive, frame ${row.frame}: píxeles del editor y del runtime`, row.riv.bad <= 0.002, `${(row.riv.bad * 100).toFixed(3)} % distintos (máx. canal ${row.riv.max})`);
  }
  check('Sin errores en la página de comparación', compareErrors.length === 0, compareErrors.join(' | '));

  // ---- 9. Errores: una imagen dañada no tumba el proyecto ----
  const damagedName = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('animador', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('autosave', 'readwrite');
          const store = tx.objectStore('autosave');
          const metas = store.getAll(IDBKeyRange.bound('meta:', 'meta:￿'));
          metas.onsuccess = () => {
            const newest = metas.result.sort((x, y) => y.savedAt.localeCompare(x.savedAt))[0];
            const read = store.get(`text:${newest.id}`);
            read.onsuccess = () => {
              const file = JSON.parse(read.result);
              file.document.images[0].data = 'A';
              store.put(JSON.stringify(file), `text:${newest.id}`);
              tx.oncomplete = () => resolve(file.document.images[0].name);
            };
          };
        };
      }),
  );
  await page.reload();
  await page.waitForSelector('.stage canvas');
  await page.locator('.toast span').first().waitFor();
  const restoredNotice = await page.locator('.toast span').first().innerText();
  check('Abrir un proyecto con una imagen dañada avisa de cuál es y lo abre', restoredNotice.includes(`"${damagedName}"`) && restoredNotice.includes('dañada') && (await rows()).length > 0, restoredNotice);
  await page.keyboard.press('Control+3');
  check('Assets marca la imagen dañada y la otra no', (await page.locator('.list-row[data-damaged]').count()) === 1 && (await page.locator('.list-row[data-damaged]').innerText()).includes('Dañada'));
  await page.keyboard.press('Control+1');
  /** Píxeles con el relleno del marcador (rojo al 14 % sobre el fondo): solo existen si el Stage pinta el placeholder. */
  const markerPixels = () =>
    page.evaluate(() => {
      const canvas = document.querySelector('.stage canvas');
      const data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - 250) <= 3 && Math.abs(data[i + 1] - 228) <= 3 && Math.abs(data[i + 2] - 228) <= 3) count++;
      return count;
    });
  check('El Stage pinta un marcador visible en el sitio de la imagen dañada', (await markerPixels()) > 1000, `${await markerPixels()} píxeles de relleno del marcador`);
  await fileMenu(/Export \.riv/);
  const blocked = await page.locator('.toast span').first().innerText();
  check('Exportar el .riv con la imagen dañada en uso no descarga y explica por qué', blocked.includes('No se pudo exportar el .riv') && blocked.includes(`"${damagedName}"`), blocked);
  await fileMenu(/Export for Runtime/);
  const blockedLottie = await page.locator('.toast span').first().innerText();
  check('Exportar el Lottie con la imagen dañada en uso tampoco', blockedLottie.includes('No se pudo exportar el Lottie') && blockedLottie.includes(`"${damagedName}"`), blockedLottie);

  // ---- 10. Un proyecto que no cabe en localStorage se autoguarda en IndexedDB (su entrada del historial) ----
  const noise = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(1400, 1400);
    const context = canvas.getContext('2d');
    const pixels = context.createImageData(1400, 1400);
    let seed = 7;
    for (let i = 0; i < pixels.data.length; i++) pixels.data[i] = i % 4 === 3 ? 255 : ((seed = (seed * 1664525 + 1013904223) >>> 0) >>> 24);
    context.putImageData(pixels, 0, 0);
    return [...new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())];
  });
  await page.getByRole('button', { name: 'File' }).click();
  const noiseChooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Import Image/ }).click();
  await (await noiseChooser).setFiles({ name: 'ruido.png', mimeType: 'image/png', buffer: Buffer.from(noise) });
  await page.waitForTimeout(3000);
  const stored = await page.evaluate(async () => ({
    local: Object.keys(localStorage).filter((k) => k.startsWith('animador:autosave')).length === 0 ? null : 'ocupado',
    idb: await new Promise((resolve) => {
      const open = indexedDB.open('animador');
      open.onsuccess = () => {
        const request = open.result.transaction('autosave').objectStore('autosave').getAll(IDBKeyRange.bound('text:', 'text:￿'));
        request.onsuccess = () => resolve(Math.max(0, ...request.result.map((text) => text.length)));
        request.onerror = () => resolve(-1);
      };
      open.onerror = () => resolve(-1);
    }),
  }));
  check(`Una imagen de ${(noise.length / 1048576).toFixed(1)} MB no cabe en localStorage: el autoguardado va a IndexedDB sin respaldo`, stored.local === null && stored.idb > noise.length, `localStorage ${stored.local === null ? 'vacío' : 'ocupado'}, IndexedDB ${(stored.idb / 1048576).toFixed(1)} MB`);
  await page.reload();
  await page.waitForSelector('.stage canvas');
  check('Al recargar, el proyecto vuelve de IndexedDB con la imagen grande', (await rows()).includes('ruido'), (await rows()).join());

  await page.screenshot({ path: path.join(OUT, 'imagenes-03-final.png') });
  check('Sin errores en la página', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} comprobaciones fallaron` : '\nTodo OK');
process.exit(failed ? 1 : 0);
