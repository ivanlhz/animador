// Edición de vértices (F76) por la interfaz real, en Chrome, de principio a fin:
//   1. Pluma: un trazado de 3 vértices (el del medio curvo) y su stroke.
//   2. Enter entra en Edit Vertices: se nota en el Stage (insignia), en Hierarchy (fila) y en el Inspector (sección).
//   3. Seleccionar con clic, Shift+clic y rectángulo; mover arrastrando y con las flechas (Shift = 10); un solo Ctrl+Z por gesto.
//   4. Tipos de vértice desde el Inspector y Ctrl+clic (Straight/Mirrored); arrastrar un asa respeta el tipo.
//   5. Añadir un vértice con la pluma dentro del modo; borrar con Supr; Open/Close Path.
//   6. Salir con Esc y volver a entrar con Enter.
//   7. Animate: Shift+K, mover un vértice en otro frame, medir en el playhead los vértices del motor y los píxeles del Stage.
// No hay esperas por tiempo: cada paso espera a un estado del store o del DOM, y el repintado se espera con dos fotogramas.
// Uso: pnpm dev --port 5311 --strictPort (en otra terminal) y después node scripts/check-vertices.mjs   (pnpm check:vertices)
// Con otro puerto: $env:ANIMADOR_URL='http://127.0.0.1:5311/'. Capturas en evidence\ (ignorada) y código 1 si algo falla.
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync } from 'node:fs';
import nodePath from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = nodePath.resolve(nodePath.dirname(fileURLToPath(import.meta.url)), '..');
const APP_URL = process.env.ANIMADOR_URL ?? 'http://127.0.0.1:5280/';
const EVIDENCE = nodePath.join(ROOT, 'evidence');
mkdirSync(EVIDENCE, { recursive: true });
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const near = (a, b, tolerance = 0.6) => Math.abs(a - b) <= tolerance;

const browser = await chromium.launch({ executablePath, headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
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
          clear.onsuccess = () => resolve();
          clear.onerror = () => resolve();
        };
      }),
  );
  await page.reload();
  await page.waitForSelector('.stage canvas');
  // La misma instancia del store que usa la app: Vite la sirve con ?t=<hora> tras un cambio de código.
  await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map((entry) => entry.name).reverse().find((name) => /\/src\/store\/useEditor\.ts/.test(name));
    window.__editor = (await import(url)).editorStore;
  });
  const shot = (name) => page.screenshot({ path: nodePath.join(EVIDENCE, name) });

  // ---------- esperas por estado ----------
  const until = (expression, arg) => page.waitForFunction(expression, arg, { timeout: 10000 });
  /** Dos fotogramas: el Stage se repinta en un efecto de React tras el cambio de estado. */
  const painted = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const state = (fn, arg) => page.evaluate(fn, arg);
  const undoDepth = () => state(() => window.__editor.getState().history.past.length);
  const pathNow = () =>
    state(() => {
      const node = window.__editor.artboard.children.find((n) => n.type === 'shape' && n.geometry.kind === 'path');
      return node ? JSON.parse(JSON.stringify({ id: node.id, name: node.name, ...node.geometry.paths[0], stroke: node.paints.find((p) => p.kind === 'stroke'), fill: node.paints.find((p) => p.kind === 'fill') })) : null;
    });
  /** Vértices tal como se ven (evaluados en el playhead en Animate), en coordenadas del artboard, con el motor de la app. */
  const markers = () =>
    page.evaluate(async () => {
      const { resolveArtboard } = await import('/src/engine/evaluate.ts');
      const { buildVertexModel } = await import('/src/features/stage/vertexStage.ts');
      const editor = window.__editor;
      const displayed = editor.keying ? resolveArtboard(editor.artboard, editor.animation, editor.getState().playheadFrame) : editor.artboard;
      const design = editor.artboard.children.find((n) => n.type === 'shape' && n.geometry.kind === 'path');
      const model = buildVertexModel(displayed, design);
      return model.markers.map((m) => ({ point: m.point, type: m.type, inHandle: m.inHandle, outHandle: m.outHandle }));
    });
  /** Un punto del contorno del trazado tal como se ve, en el artboard: t en el tramo `segment`. */
  const curvePoint = (segment, t) =>
    page.evaluate(
      async ({ segment, t }) => {
        const { resolveArtboard } = await import('/src/engine/evaluate.ts');
        const { worldMatrixOf } = await import('/src/render/scene.ts');
        const { geometryToPaths } = await import('/src/geometry/shapes.ts');
        const { pathSegments, pointOnSegment } = await import('/src/geometry/pathOps.ts');
        const { applyToPoint } = await import('/src/geometry/matrix.ts');
        const editor = window.__editor;
        const displayed = editor.keying ? resolveArtboard(editor.artboard, editor.animation, editor.getState().playheadFrame) : editor.artboard;
        const shape = displayed.children.find((n) => n.type === 'shape' && n.geometry.kind === 'path');
        const local = pointOnSegment(pathSegments(geometryToPaths(shape.geometry)[0])[segment], t);
        return applyToPoint(worldMatrixOf(displayed, shape.id), local);
      },
      { segment, t },
    );

  // ---------- geometría de pantalla ----------
  let geometry = null;
  let canvasBox = null;
  const refreshGeometry = async () => {
    let previous = null;
    for (let attempt = 0; attempt < 40; attempt++) {
      const current = await state(() => {
        const { zoom, panX, panY } = window.__editor.getState().viewport;
        return { left: panX, top: panY, scale: zoom };
      });
      if (previous && JSON.stringify(previous) === JSON.stringify(current)) break;
      previous = current;
      await painted();
    }
    geometry = previous;
    canvasBox = await page.locator('.stage canvas').boundingBox();
  };
  await refreshGeometry();
  const screen = ([x, y]) => [canvasBox.x + geometry.left + x * geometry.scale, canvasBox.y + geometry.top + y * geometry.scale];
  const click = async (point, options = {}) => {
    const [x, y] = screen(point);
    // mouse.click no admite modificadores: se mantienen con el teclado.
    for (const key of options.modifiers ?? []) await page.keyboard.down(key);
    await page.mouse.click(x, y);
    for (const key of options.modifiers ?? []) await page.keyboard.up(key);
    await painted();
  };
  const drag = async (from, to, options = {}) => {
    const [x0, y0] = screen(from);
    const [x1, y1] = screen(to);
    if (options.modifier) await page.keyboard.down(options.modifier);
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 });
    await page.mouse.move(x1, y1, { steps: 6 });
    await page.mouse.up();
    if (options.modifier) await page.keyboard.up(options.modifier);
    await painted();
  };
  const selectedVertices = () => state(() => window.__editor.getState().vertexEdit?.selected ?? null);
  const editing = () => state(() => window.__editor.getState().vertexEdit !== null);
  /** Color del píxel del canvas en un punto del artboard. */
  const pixelAt = async (point) => {
    const [x, y] = screen(point);
    return page.evaluate(
      ({ x, y, left, top }) => {
        const canvas = document.querySelector('.stage canvas');
        return [...canvas.getContext('2d', { willReadFrequently: true }).getImageData(Math.round(x - left), Math.round(y - top), 1, 1).data];
      },
      { x, y, left: canvasBox.x, top: canvasBox.y },
    );
  };
  /** Color del píxel del documento en un punto del artboard, sin la capa de interfaz (la línea del trazado seleccionado y los vértices no cuentan). */
  const cleanPixelAt = async (point) => {
    const [x, y] = screen(point);
    return page.evaluate(async ({ x, y }) => {
      const { sampleStage } = await import('/src/features/stage/cleanStage.ts');
      const source = sampleStage();
      const at = (Math.round(y - source.rect.top) * source.image.width + Math.round(x - source.rect.left)) * 4;
      return [...source.image.data.slice(at, at + 4)];
    }, { x, y });
  };
  /** El trazo por defecto es casi negro (rgb 18, 23, 38); el fondo del artboard, blanco. */
  const isStroke = (pixel) => pixel[0] < 90 && pixel[1] < 90 && pixel[2] < 110;
  const isBackground = (pixel) => pixel[0] > 235 && pixel[1] > 235 && pixel[2] > 235;
  const inspectorText = () => page.locator('.inspector').innerText();

  // ---------- 1. Pluma ----------
  await page.keyboard.press('p');
  await until(() => window.__editor.getState().tool === 'pen');
  await click([100, 300]);
  await drag([250, 200], [310, 200]);
  await click([400, 320]);
  await page.keyboard.press('Enter');
  await until(() => window.__editor.artboard.children.some((n) => n.type === 'shape' && n.geometry.kind === 'path'));
  let path = await pathNow();
  check('1a. La pluma crea un trazado abierto de 3 vértices', path?.vertices.length === 3 && path.closed === false, `${path?.vertices.length} vértices`);
  check('1b. El vértice del medio es curvo (mirrored) y los de los extremos rectos', Math.hypot(...path.outTangents[1]) > 20 && Math.hypot(...path.outTangents[0]) === 0 && Math.hypot(...path.outTangents[2]) === 0);
  await refreshGeometry();

  // Stroke: el de por defecto (4 px), que es el que más se tapa con el contorno de edición.
  check('1c. La pluma deja el stroke por defecto activo (grosor 4)', (await pathNow()).stroke.width === 4 && (await pathNow()).stroke.enabled === true);

  // ---------- 2. Enter entra: Stage, Hierarchy e Inspector ----------
  const entryDepth = await undoDepth();
  await click([100, 300]);
  await until(() => window.__editor.getState().selection.length === 1);
  check('2a. Antes de entrar no hay modo de edición', !(await editing()));
  await page.keyboard.press('Enter');
  await until(() => window.__editor.getState().vertexEdit !== null);
  await painted();
  check('2b. Enter con el trazado seleccionado entra en Edit Vertices', await editing());
  check('2c. El Stage lo dice con una insignia', (await page.locator('.stage__badge--vertices').count()) === 1, await page.locator('.stage__badge--vertices').innerText());
  check('2d. Hierarchy marca la fila del trazado', (await page.locator('.tree__row[data-editing-vertices="true"]').count()) === 1 && (await page.locator('.tree__chip').count()) === 1);
  check('2e. El Inspector abre la sección Edit Vertices con su pista de uso y el botón Done Editing', (await page.locator('[data-testid="vertex-section"][data-editing="true"]').count()) === 1 && (await page.getByRole('button', { name: 'Done Editing' }).count()) === 1 && /esc o enter para salir/i.test(await inspectorText()));
  check('2f. Entrar y salir del modo no añade pasos de deshacer', (await undoDepth()) === entryDepth);
  await shot('vertices-1-modo.png');

  // ---------- 3. Selección y movimiento ----------
  let m = await markers();
  check('3a. El modelo del Stage tiene los 3 vértices', m.length === 3, m.map((v) => v.type).join(', '));
  await click(m[0].point);
  check('3b. Un clic selecciona un vértice', JSON.stringify(await selectedVertices()) === JSON.stringify([{ path: 0, index: 0 }]));
  await click(m[2].point, { modifiers: ['Shift'] });
  check('3c. Shift+clic suma otro', (await selectedVertices()).length === 2);
  await click(m[2].point, { modifiers: ['Shift'] });
  check('3d. Shift+clic sobre un seleccionado lo quita', (await selectedVertices()).length === 1);
  // Rectángulo desde un hueco que cubre los vértices 1 y 2.
  await drag([m[1].point[0] - 40, m[2].point[1] + 60], [m[2].point[0] + 40, m[1].point[1] - 60]);
  const marqueeSelection = await selectedVertices();
  check('3e. Un rectángulo selecciona los vértices que cubre', marqueeSelection.length >= 1 && marqueeSelection.every((v) => v.index >= 1), JSON.stringify(marqueeSelection));
  await click([m[1].point[0] + 150, m[1].point[1] + 150]);
  check('3f. Un clic en un hueco deselecciona', (await selectedVertices()).length === 0);

  const before = await pathNow();
  const depth0 = await undoDepth();
  await drag(m[2].point, [m[2].point[0] + 30, m[2].point[1] - 20]);
  path = await pathNow();
  const moved = [path.vertices[2][0] - before.vertices[2][0], path.vertices[2][1] - before.vertices[2][1]];
  check('3g. Arrastrar un vértice lo mueve lo que se arrastra', near(moved[0], 30, 1.2) && near(moved[1], -20, 1.2), `delta (${moved.map((v) => v.toFixed(1)).join(', ')})`);
  check('3h. El arrastre es un solo paso de deshacer', (await undoDepth()) === depth0 + 1);
  await page.keyboard.press('Control+z');
  await until((d) => window.__editor.getState().history.past.length === d, depth0);
  path = await pathNow();
  check('3i. Ctrl+Z devuelve el vértice a su sitio de un golpe', near(path.vertices[2][0], before.vertices[2][0], 1e-6) && near(path.vertices[2][1], before.vertices[2][1], 1e-6));
  check('3j. Deshacer no saca del modo', await editing());

  m = await markers();
  await click(m[0].point);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  await until(([x, y]) => {
    const p = window.__editor.artboard.children.find((n) => n.type === 'shape').geometry.paths[0].vertices[0];
    return Math.abs(p[0] - x) < 1e-6 && Math.abs(p[1] - y) < 1e-6;
  }, [before.vertices[0][0] + 1, before.vertices[0][1] + 10]);
  check('3k. Las flechas empujan 1 px y Shift+flecha 10', true);

  // ---------- 4. Tipos y asas ----------
  await click((await markers())[1].point);
  await until(() => window.__editor.getState().vertexEdit.selected.length === 1);
  const typeButton = (name) => page.locator('[data-testid="vertex-section"] .segmented button', { hasText: new RegExp(`^${name}$`) });
  check('4a. El Inspector muestra el tipo del vértice del medio: Mirrored', (await typeButton('Mirrored').getAttribute('aria-pressed')) === 'true');
  check('4b. Aparecen las asas del vértice seleccionado en el modelo', (await markers())[1].outHandle !== null);
  // El Inspector no se desborda y los cuatro tipos se ven dentro del panel, sin scroll.
  const panel = await page.locator('.inspector').evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
  check('4b1. El Inspector no tiene desbordamiento horizontal con un vértice seleccionado', panel.scrollWidth <= panel.clientWidth, `scrollWidth ${panel.scrollWidth}, clientWidth ${panel.clientWidth}`);
  const panelBox = await page.locator('.inspector').boundingBox();
  const insideAll = [];
  for (const name of ['Straight', 'Mirrored', 'Detached', 'Asymmetric']) {
    const box = await typeButton(name).boundingBox();
    insideAll.push(box !== null && box.x >= panelBox.x && box.x + box.width <= panelBox.x + panelBox.width + 0.5 && (await typeButton(name).isVisible()));
  }
  check('4b2. Los 4 botones de tipo son visibles dentro del panel sin scroll', insideAll.every(Boolean), insideAll.join(', '));
  const stripe = await page.locator('.inspector').evaluate((el) => [...el.querySelectorAll('*')].filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflow === 'visible').length);
  check('4b3. Ningún campo del Inspector se sale de su caja', stripe === 0, `${stripe} elementos`);
  // Contorno de edición fino: junto al centro del tramo se ve el stroke real (color oscuro por defecto), no el halo del contorno.
  const aMid = await curvePoint(0, 0.5);
  const near1 = await curvePoint(0, 0.5 - 0.01);
  const near2 = await curvePoint(0, 0.5 + 0.01);
  const tangent = [near2[0] - near1[0], near2[1] - near1[1]];
  const length = Math.hypot(...tangent);
  // El contorno de edición mide 1 px y el stroke 4: un barrido perpendicular al tramo (de -3 a 3 px en pasos de 0,25) tiene que
  // encontrar píxeles con el color real del stroke a los dos lados del centro, y el halo blanco de antes los tapaba todos.
  const scan = [];
  for (let offset = -3; offset <= 3; offset += 0.25) {
    const step = offset / geometry.scale / length;
    scan.push({ offset, pixel: await pixelAt([aMid[0] - tangent[1] * step, aMid[1] + tangent[0] * step]) });
  }
  const strokeSamples = scan.filter(({ pixel }) => isStroke(pixel));
  const whiteSamples = scan.filter(({ pixel }) => isBackground(pixel) && Math.abs(scan.find((s) => s.pixel === pixel).offset) < 2);
  check(
    '4b4. Dentro del modo se ve el stroke real (4 px, color del stroke) a los dos lados del contorno de edición',
    strokeSamples.some(({ offset }) => offset < 0) && strokeSamples.some(({ offset }) => offset > 0) && strokeSamples.length >= 4 && whiteSamples.length === 0,
    `${strokeSamples.length} muestras con el color del stroke, ${whiteSamples.length} blancas dentro del stroke; centro rgb ${scan.find((s) => s.offset === 0).pixel.slice(0, 3)}`,
  );
  await shot('vertices-2b-inspector-y-stroke.png');
  await page.locator('.inspector').screenshot({ path: nodePath.join(EVIDENCE, 'vertices-2c-inspector-tipos.png') });
  // Arrastrar el asa de salida respeta Mirrored.
  m = await markers();
  const handleBefore = m[1].outHandle;
  await drag(handleBefore, [handleBefore[0] + 20, handleBefore[1] + 30]);
  path = await pathNow();
  const mirrored = near(path.inTangents[1][0], -path.outTangents[1][0], 1e-6) && near(path.inTangents[1][1], -path.outTangents[1][1], 1e-6);
  check('4c. Arrastrar un asa Mirrored mueve la otra al revés', mirrored && Math.hypot(path.outTangents[1][0] - before.outTangents[1][0], path.outTangents[1][1] - before.outTangents[1][1]) > 10);
  await typeButton('Detached').click();
  await until(() => window.__editor.getState().history.past.length > 0 && window.__editor.artboard.children[0].geometry.paths[0].types?.[1] === 'detached');
  m = await markers();
  const inBefore = (await pathNow()).inTangents[1];
  await drag(m[1].outHandle, [m[1].outHandle[0] - 10, m[1].outHandle[1] - 40]);
  path = await pathNow();
  check('4d. En Detached cada asa va por su cuenta', near(path.inTangents[1][0], inBefore[0], 1e-6) && near(path.inTangents[1][1], inBefore[1], 1e-6) && path.types[1] === 'detached');
  await typeButton('Straight').click();
  await until(() => window.__editor.artboard.children[0].geometry.paths[0].types?.[1] === 'straight');
  path = await pathNow();
  check('4e. Straight quita las asas', Math.hypot(...path.outTangents[1]) === 0 && Math.hypot(...path.inTangents[1]) === 0);
  const typeDepth = await undoDepth();
  await typeButton('Mirrored').click();
  await until(() => window.__editor.artboard.children[0].geometry.paths[0].types?.[1] === 'mirrored');
  path = await pathNow();
  check('4f. Pasar de Straight a Mirrored crea asas y es un solo paso de deshacer', Math.hypot(...path.outTangents[1]) > 5 && (await undoDepth()) === typeDepth + 1);
  m = await markers();
  await click(m[1].point, { modifiers: ['Control'] });
  await until(() => window.__editor.artboard.children[0].geometry.paths[0].types?.[1] === 'straight');
  check('4g. Ctrl+clic sobre un vértice alterna Mirrored y Straight', true);
  await page.keyboard.press('Control+z');
  await until(() => window.__editor.artboard.children[0].geometry.paths[0].types?.[1] === 'mirrored');
  await shot('vertices-2-tipos.png');

  // ---------- 5. Añadir, borrar, abrir y cerrar ----------
  const countBefore = (await pathNow()).vertices.length;
  const addDepth = await undoDepth();
  await page.keyboard.press('p');
  await until(() => window.__editor.getState().tool === 'pen');
  const onSegment = await curvePoint(0, 0.5);
  await click(onSegment);
  await until((n) => window.__editor.artboard.children[0].geometry.paths[0].vertices.length === n, countBefore + 1);
  const added = await pathNow();
  check('5a. La pluma dentro del modo parte un tramo con un vértice nuevo', added.vertices.length === countBefore + 1 && (await editing()));
  const addedPoint = (await markers())[1].point;
  check('5b. El vértice nuevo cae donde se hizo clic', Math.hypot(addedPoint[0] - onSegment[0], addedPoint[1] - onSegment[1]) < 1.5, `(${addedPoint.map((v) => v.toFixed(1))}) frente a (${onSegment.map((v) => v.toFixed(1))})`);
  check('5c. Añadir es un solo paso de deshacer y el vértice nuevo queda seleccionado', (await undoDepth()) === addDepth + 1 && JSON.stringify(await selectedVertices()) === JSON.stringify([{ path: 0, index: 1 }]));
  await page.keyboard.press('v');
  await page.keyboard.press('Delete');
  await until((n) => window.__editor.artboard.children[0].geometry.paths[0].vertices.length === n, countBefore);
  check('5d. Supr borra el vértice seleccionado', (await pathNow()).vertices.length === countBefore && (await selectedVertices()).length === 0);
  await page.keyboard.press('Delete');
  await painted();
  check('5e. Supr sin vértices seleccionados no borra el trazado', (await pathNow()) !== null && (await editing()));
  await page.getByRole('button', { name: 'Close Path' }).click();
  await until(() => window.__editor.artboard.children[0].geometry.paths[0].closed === true);
  check('5f. Close Path cierra el trazado y el botón pasa a Open Path', (await page.getByRole('button', { name: 'Open Path' }).count()) === 1);
  await page.getByRole('button', { name: 'Open Path' }).click();
  await until(() => window.__editor.artboard.children[0].geometry.paths[0].closed === false);
  check('5g. Open Path lo abre', true);

  // ---------- 6. Salir y volver a entrar ----------
  await page.keyboard.press('Escape');
  await until(() => window.__editor.getState().vertexEdit === null);
  await painted();
  check('6a. Esc sale del modo y el trazado sigue seleccionado', !(await editing()) && (await state(() => window.__editor.getState().selection.length)) === 1);
  check('6b. Sin modo, ya no hay insignia ni fila marcada', (await page.locator('.stage__badge--vertices').count()) === 0 && (await page.locator('.tree__chip').count()) === 0);
  const midpoint = await curvePoint(0, 0.5);
  check('6c. Con el modo cerrado se ve el stroke del trazado en los píxeles del Stage', isStroke(await cleanPixelAt(midpoint)), `rgb ${(await cleanPixelAt(midpoint)).slice(0, 3)}`);
  await page.keyboard.press('Enter');
  await until(() => window.__editor.getState().vertexEdit !== null);
  await page.keyboard.press('Enter');
  await until(() => window.__editor.getState().vertexEdit === null);
  check('6d. Enter entra y Enter sale', true);
  await page.keyboard.press('Enter');
  await until(() => window.__editor.getState().vertexEdit !== null);
  await page.getByRole('button', { name: 'Done Editing' }).click();
  await until(() => window.__editor.getState().vertexEdit === null);
  check('6e. Done Editing sale', true);

  // ---------- 7. Animate ----------
  await page.keyboard.press('Enter');
  await until(() => window.__editor.getState().vertexEdit !== null);
  await page.keyboard.press('Tab');
  await until(() => window.__editor.getState().mode === 'animate');
  await page.getByRole('region', { name: 'Timeline', exact: true }).getByRole('button', { name: '+ Timeline' }).click();
  await until(() => window.__editor.animation !== null);
  // El Timeline reduce el Stage y el contenido se recoloca: se vuelve a medir.
  await refreshGeometry();
  const typeLocked = await page.locator('[data-testid="vertex-section"] .segmented button').first().isDisabled().catch(() => true);
  check('7a. En Animate la estructura (tipos, Open/Close) está bloqueada', (await page.getByRole('button', { name: /Open Path|Close Path/ }).isDisabled()) && typeLocked !== false);
  await page.keyboard.press('Shift+K');
  await until(() => window.__editor.animation.tracks.length > 0);
  const tracks0 = await state(() => window.__editor.animation.tracks.map((t) => t.property).sort());
  check('7b. Shift+K pone key a todos los vértices: x e y de los 3 y las 4 asas del curvo', tracks0.length === 2 * 3 + 4 && tracks0.includes('vertex:0:1:outRotation') && tracks0.includes('vertex:0:2:y'), `${tracks0.length} pistas`);
  const rows = await page.locator('.timeline__row-label--property').allTextContents();
  check('7c. El Timeline muestra una pista por propiedad de vértice', rows.includes('Vertex 1 X') && rows.includes('Vertex 2 Out Rotation'), `${rows.length} filas`);
  const restPoints = (await markers()).map((v) => v.point);
  const restMid = await curvePoint(0, 0.5);
  const setFrame = async (frame) => {
    const input = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
    await input.fill(String(frame));
    await input.press('Enter');
    await until((f) => window.__editor.getState().playheadFrame === f, frame);
    await painted();
  };
  await setFrame(30);
  m = await markers();
  await click(m[2].point);
  const animDepth = await undoDepth();
  await drag(m[2].point, [m[2].point[0] + 60, m[2].point[1] - 60]);
  await until(() => window.__editor.animation.tracks.find((t) => t.property === 'vertex:0:2:x').keyframes.some((k) => k.frame === 30));
  const track = await state(() => JSON.parse(JSON.stringify(window.__editor.animation.tracks.find((t) => t.property === 'vertex:0:2:x'))));
  const designX = (await pathNow()).vertices[2][0];
  check('7d. Mover un vértice en Animate crea la key en el playhead (frame 30) y no toca el diseño', track.keyframes.length === 2 && near(track.keyframes[1].value - track.keyframes[0].value, 60 / 1, 2.5) && near(designX, track.keyframes[0].value, 1e-6), `x: ${track.keyframes.map((k) => `${k.frame}=${k.value.toFixed(1)}`)}`);
  check('7e. Es un solo paso de deshacer', (await undoDepth()) === animDepth + 1);

  // Medir: el vértice 3 a mitad de camino en el frame 15 y en su sitio final en el 30.
  await setFrame(15);
  const at15 = (await markers())[2].point;
  await setFrame(30);
  const at30 = (await markers())[2].point;
  check('7f. El vértice animado está en su sitio de partida en el frame 0, en el de la key en el 30 y a medias en el 15', near(at30[0] - restPoints[2][0], 60, 2.5) && near(at15[0] - restPoints[2][0], (at30[0] - restPoints[2][0]) / 2, 1.2), `x: 0=${restPoints[2][0].toFixed(1)} 15=${at15[0].toFixed(1)} 30=${at30[0].toFixed(1)}`);
  await page.keyboard.press('Escape');
  await until(() => window.__editor.getState().vertexEdit === null);
  await painted();
  // Píxeles: sin overlay, el trazo pasa por el punto medio del último tramo en el frame 30 y ya no en el sitio de reposo.
  const lastMid30 = await curvePoint(1, 0.5);
  check('7g. En el frame 30 el stroke pasa por el punto medio del tramo movido (píxeles del Stage)', isStroke(await cleanPixelAt(lastMid30)), `rgb ${(await cleanPixelAt(lastMid30)).slice(0, 3)}`);
  await setFrame(0);
  const restPixel = await cleanPixelAt(lastMid30);
  check('7h. En el frame 0 ese punto ya no es trazo', !isStroke(restPixel), `rgb ${restPixel.slice(0, 3)}`);
  check('7i. En el frame 0 el trazo sigue pasando por el punto medio de reposo', isStroke(await cleanPixelAt(await curvePoint(1, 0.5))));
  check('7j. El tramo que no se mueve no cambia entre el frame 0 y el 30', near((await curvePoint(0, 0.5))[0], restMid[0], 1e-6) && isBackground(await pixelAt([restMid[0] + 120, restMid[1] + 120])));
  await shot('vertices-3-animate.png');

  // ---------- 8. Herramienta Bone y trazado enlazado con el hueso girado ----------
  await page.keyboard.press('Tab');
  await until(() => window.__editor.getState().mode === 'design');
  await refreshGeometry();
  check('8. Antes de la herramienta Bone el trazado sigue seleccionado y fuera del modo', (await state(() => window.__editor.getState().selection.length)) === 1 && !(await editing()));
  await page.keyboard.press('b');
  await until(() => window.__editor.getState().tool === 'bone');
  await page.keyboard.press('Enter');
  await until(() => window.__editor.getState().vertexEdit !== null);
  check('8a. Enter con la herramienta Bone activa y sin cadena empezada entra en Edit Vertices (pasa a Select)', (await state(() => window.__editor.getState().tool)) === 'select');
  await page.keyboard.press('Escape');
  await until(() => window.__editor.getState().vertexEdit === null);
  const rig = await state(() => {
    const e = window.__editor;
    const shapeId = e.artboard.children.find((n) => n.type === 'shape' && n.geometry.kind === 'path').id;
    const boneId = e.addBone(null, [100, 520], [260, 520]);
    e.select([shapeId, boneId]);
    e.bindSelection();
    e.updateNode(boneId, (n) => (n.transform.rotation = 90));
    e.select([shapeId]);
    e.enterVertexEdit(shapeId);
    return { shapeId, boneId, bound: e.artboard.children.find((n) => n.id === shapeId).skin !== undefined };
  });
  await until(() => window.__editor.getState().vertexEdit !== null);
  check('8b. El trazado queda enlazado al hueso, que se gira 90 grados', rig.bound);
  await refreshGeometry();
  m = await markers();
  const delta = [40, 25];
  await drag(m[0].point, [m[0].point[0] + delta[0], m[0].point[1] + delta[1]]);
  const after = (await markers())[0].point;
  const error = Math.hypot(after[0] - m[0].point[0] - delta[0], after[1] - m[0].point[1] - delta[1]);
  check('8c. Con el hueso girado, el vértice deformado sigue al ratón', error < 0.6, `error ${error.toFixed(2)} px`);
  check('8d. Mover el vértice conserva el Bind', await state((id) => window.__editor.artboard.children.find((n) => n.id === id).skin !== undefined, rig.shapeId));

  check('9. La consola de la página no registra errores', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}

console.log(failed === 0 ? '\nTodo OK' : `\n${failed} comprobaciones fallidas`);
process.exit(failed === 0 ? 0 : 1);
