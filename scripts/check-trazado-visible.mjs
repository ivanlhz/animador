// Trazados visibles y editables como en Rive (F82), por la interfaz real, en Chrome.
// El caso de Iván: una boca (trazado abierto de la pluma con stroke de 30 px, extremos redondos y sin fill) sobre una cara de
// color y dentro de un grupo. Se comprueba, midiendo píxeles del canvas del Stage:
//   1. Con el trazado seleccionado (todavía sin Edit Vertices) se ve su línea central y sus vértices encima del stroke, con el
//      stroke blanco, negro y del color del propio acento (el peor caso para una línea de acento).
//   2. El doble clic dentro de un grupo baja al trazado (F68) y el siguiente entra en Edit Vertices; el doble clic sobre un
//      vértice del trazado seleccionado entra directamente. Enter también entra. La pista se lee en el Stage y en el Inspector.
//   3. Dentro del modo los vértices se ven, el gizmo (anillo, ejes y caja) no se pinta ni roba clics, y la pluma ofrece un "+"
//      al pasar sobre un tramo.
//   4. Una elipse: Enter explica que hay que convertirla; el botón "Convertir en trazado" del Inspector la convierte con el mismo
//      dibujo (píxeles idénticos), en un solo paso de deshacer; Ctrl+Z la devuelve; y después Enter entra.
// Sin esperas por tiempo: cada paso espera a un estado del store o del DOM, y el repintado se espera con dos fotogramas.
// Uso: pnpm dev --port 5311 --strictPort (en otra terminal) y después node scripts/check-trazado-visible.mjs   (pnpm check:trazado)
// Con otro puerto: $env:ANIMADOR_URL='http://127.0.0.1:5311/'. Capturas en evidence\f82\ (ignoradas) y código 1 si algo falla.
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync } from 'node:fs';
import nodePath from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = nodePath.resolve(nodePath.dirname(fileURLToPath(import.meta.url)), '..');
const APP_URL = process.env.ANIMADOR_URL ?? 'http://127.0.0.1:5280/';
const EVIDENCE = nodePath.join(ROOT, 'evidence', 'f82');
const TAG = process.env.F82_TAG ?? 'check';
mkdirSync(EVIDENCE, { recursive: true });
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const STROKES = [
  ['blanco', [1, 1, 1, 1]],
  ['negro', [0, 0, 0, 1]],
  ['azul del acento', [0.36, 0.62, 1, 1]],
];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const rgb = (color) => color.slice(0, 3).map((v) => Math.round(v * 255));
/** Una línea o un vértice "se ven" si algún píxel del perfil se aparta tanto del color del stroke. */
const VISIBLE = 60;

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
  await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map((entry) => entry.name).reverse().find((name) => /\/src\/store\/useEditor\.ts/.test(name));
    window.__editor = (await import(url)).editorStore;
  });

  // ---------- ayudas ----------
  const until = (expression, arg) => page.waitForFunction(expression, arg, { timeout: 10000 });
  const painted = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const state = (fn, arg) => page.evaluate(fn, arg);
  const undoDepth = () => state(() => window.__editor.getState().history.past.length);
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
  const screen = ([x, y]) => [canvasBox.x + geometry.left + x * geometry.scale, canvasBox.y + geometry.top + y * geometry.scale];
  const click = async (point, modifiers = []) => {
    const [x, y] = screen(point);
    for (const key of modifiers) await page.keyboard.down(key);
    await page.mouse.click(x, y);
    for (const key of modifiers) await page.keyboard.up(key);
    await painted();
  };
  const doubleClick = async (point) => {
    const [x, y] = screen(point);
    await page.mouse.dblclick(x, y);
    await painted();
  };
  const drag = async (from, to) => {
    const [x0, y0] = screen(from);
    const [x1, y1] = screen(to);
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 });
    await page.mouse.move(x1, y1, { steps: 6 });
    await page.mouse.up();
    await painted();
  };
  const selection = () => state(() => window.__editor.getState().selection);
  const editing = () => state(() => window.__editor.getState().vertexEdit !== null);
  const selectedVertices = () => state(() => window.__editor.getState().vertexEdit?.selected ?? null);
  const setStroke = async (id, color) => {
    await state(({ id, color }) => window.__editor.updateNode(id, (n) => (n.paints.find((p) => p.kind === 'stroke').paint = { kind: 'solid', color })), { id, color });
    await painted();
  };
  /** Un píxel del canvas en coordenadas de pantalla de la página. */
  const pixelAtScreen = ([x, y]) =>
    page.evaluate(
      ({ x, y, left, top }) => {
        const canvas = document.querySelector('.stage canvas');
        return [...canvas.getContext('2d', { willReadFrequently: true }).getImageData(Math.round(x - left), Math.round(y - top), 1, 1).data];
      },
      { x, y, left: canvasBox.x, top: canvasBox.y },
    );
  const stageHash = () =>
    page.evaluate(() => {
      const canvas = document.querySelector('.stage canvas');
      const data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height).data;
      let hash = 2166136261;
      for (let i = 0; i < data.length; i += 4) hash = Math.imul(hash ^ (data[i] | (data[i + 1] << 8) | (data[i + 2] << 16)), 16777619);
      return hash >>> 0;
    });
  const orangePixels = () =>
    page.evaluate(() => {
      const canvas = document.querySelector('.stage canvas');
      const data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] > 225 && data[i + 1] > 135 && data[i + 1] < 185 && data[i + 2] < 50) count++;
      return count;
    });
  /** Puntos de la línea central del trazado (tal como se ve) y su normal, en coordenadas del artboard. */
  const lineSamples = (id) =>
    page.evaluate(async (id) => {
      const { buildVertexModel } = await import('/src/features/stage/vertexStage.ts');
      const { pathSegments, pointOnSegment } = await import('/src/geometry/pathOps.ts');
      const { findNode } = await import('/src/model/tree.ts');
      const editor = window.__editor;
      const model = buildVertexModel(editor.artboard, findNode(editor.artboard, id));
      const samples = [];
      pathSegments(model.outline[0]).forEach((segment) => {
        for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) {
          const at = pointOnSegment(segment, t);
          const before = pointOnSegment(segment, t - 0.01);
          const after = pointOnSegment(segment, t + 0.01);
          const length = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1;
          samples.push({ point: at, normal: [-(after[1] - before[1]) / length, (after[0] - before[0]) / length] });
        }
      });
      return { samples, markers: model.markers.map((m) => ({ point: m.point, straight: m.type === 'straight' })) };
    }, id);
  /** Perfil perpendicular a la línea: lo que más se aparta del color del stroke, de -3 a 3 px. */
  const lineContrast = async (sample, strokeColor) => {
    let best = 0;
    for (let offset = -3; offset <= 3; offset += 0.5) {
      const [x, y] = screen([sample.point[0] + (sample.normal[0] * offset) / geometry.scale, sample.point[1] + (sample.normal[1] * offset) / geometry.scale]);
      best = Math.max(best, distance(await pixelAtScreen([x, y]), strokeColor));
    }
    return best;
  };
  /** Un vértice se ve si 3 de los 4 puntos de su borde se apartan del color del stroke. */
  const markContrast = async (marker, strokeColor, half) => {
    const [cx, cy] = screen(marker.point);
    const edge = marker.straight ? [[half, half], [-half, half], [half, -half], [-half, -half]] : [[half * 1.2, 0], [-half * 1.2, 0], [0, half * 1.2], [0, -half * 1.2]];
    const values = [];
    // En cada punto del borde, lo que más se aparta del stroke en un barrido de 1,5 px hacia fuera y hacia dentro.
    for (const [dx, dy] of edge) {
      const length = Math.hypot(dx, dy);
      let best = 0;
      for (let step = -1.5; step <= 1.5; step += 0.5) best = Math.max(best, distance(await pixelAtScreen([cx + dx + (dx / length) * step, cy + dy + (dy / length) * step]), strokeColor));
      values.push(best);
    }
    return values.sort((a, b) => b - a)[2];
  };
  const measure = async (id, strokeName, strokeColor, halfMark) => {
    const { samples, markers } = await lineSamples(id);
    const color = rgb(strokeColor);
    const contrasts = [];
    for (const sample of samples) contrasts.push(await lineContrast(sample, color));
    const seen = contrasts.filter((value) => value >= VISIBLE).length;
    const marks = [];
    for (const marker of markers) marks.push(await markContrast(marker, color, halfMark));
    return { name: strokeName, lineSeen: seen, lineTotal: samples.length, marks, markers };
  };
  const hint = () => page.locator('.stage__hint').innerText();
  const inspectorText = () => page.locator('.inspector').innerText();
  const stageCrop = async (name, center, zoom = 2.2) => {
    await state(({ center, zoom, w, h }) => window.__editor.setViewport({ zoom, panX: w / 2 - center[0] * zoom, panY: h / 2 - center[1] * zoom }), {
      center,
      zoom,
      w: canvasBox.width,
      h: canvasBox.height,
    });
    await refreshGeometry();
    await painted();
    await page.screenshot({ path: nodePath.join(EVIDENCE, `${TAG}-${name}.png`), clip: { x: canvasBox.x + canvasBox.width / 2 - 330, y: canvasBox.y + canvasBox.height / 2 - 230, width: 660, height: 460 } });
  };
  await refreshGeometry();
  const home = geometry;
  const resetView = async () => {
    await state((view) => window.__editor.setViewport({ zoom: view.scale, panX: view.left, panY: view.top }), home);
    await refreshGeometry();
  };

  // ---------- 0. La escena de Iván: cara de color, boca de stroke blanco grueso y todo en un grupo ----------
  await page.keyboard.press('o');
  await until(() => window.__editor.getState().tool === 'ellipse');
  await drag([30, 150], [350, 430]);
  await until(() => window.__editor.getState().selection.length === 1);
  await state(() => {
    const e = window.__editor;
    e.updateNode(e.getState().selection[0], (n) => {
      n.name = 'Cara';
      n.paints[0].paint = { kind: 'solid', color: [1, 0.75, 0.65, 1] };
    });
  });
  await page.keyboard.press('p');
  await until(() => window.__editor.getState().tool === 'pen');
  await click([100, 330]);
  await drag([190, 390], [250, 390]);
  await click([280, 320]);
  await page.keyboard.press('Enter');
  await until(() => window.__editor.artboard.children.some((n) => n.type === 'shape' && n.geometry.kind === 'path'));
  const mouth = await state(() => {
    const e = window.__editor;
    const node = e.artboard.children.find((n) => n.type === 'shape' && n.geometry.kind === 'path');
    e.updateNode(node.id, (n) => {
      n.name = 'Boca';
      // La pluma deja un trazado abierto solo con Stroke: sin Fill que apagar.
      const stroke = n.paints.find((p) => p.kind === 'stroke');
      stroke.width = 30;
      stroke.cap = 'round';
      stroke.join = 'round';
      stroke.paint = { kind: 'solid', color: [1, 1, 1, 1] };
    });
    return node.id;
  });
  await refreshGeometry();
  check('0a. La pluma dejó un trazado abierto de 3 vértices con stroke blanco de 30 px, extremos redondos y sin fill', await state((id) => {
    const n = window.__editor.artboard.children.find((c) => c.id === id);
    const stroke = n.paints.find((p) => p.kind === 'stroke');
    return n.geometry.paths[0].vertices.length === 3 && !n.geometry.paths[0].closed && stroke.enabled && stroke.width === 30 && stroke.cap === 'round' && !n.paints.some((p) => p.kind === 'fill' && p.enabled);
  }, mouth));
  await state((id) => window.__editor.select([id]), mouth);
  await page.keyboard.press('Control+g');
  await until(() => window.__editor.artboard.children.some((n) => n.type === 'group'));
  const group = await state(() => window.__editor.artboard.children.find((n) => n.type === 'group').id);
  check('0b. La boca queda dentro de un grupo', await state(({ group, mouth }) => window.__editor.artboard.children.find((n) => n.id === group).children.some((c) => c.id === mouth), { group, mouth }));
  await state(() => window.__editor.select([]));
  await painted();
  const { samples: mouthSamples } = await lineSamples(mouth);
  const strokePoint = mouthSamples[mouthSamples.length >> 1].point;

  // ---------- 1. Doble clic dentro de un grupo (F68) ----------
  await click(strokePoint);
  await until((g) => window.__editor.getState().selection[0] === g, group);
  check('1a. El primer clic sobre la boca selecciona su grupo (F68)', (await selection())[0] === group);
  check('1a2. Con el grupo seleccionado la ayuda del Stage dice cómo bajar a una forma', /grupo seleccionado: doble clic sobre una forma/i.test(await hint()), await hint());
  await page.keyboard.press('Enter');
  await until(() => window.__editor.getState().notice !== null);
  const groupNotice = await state(() => window.__editor.getState().notice.text);
  check('1b. Enter con el grupo seleccionado no entra, y el aviso explica el doble clic sobre el trazado y después Enter o doble clic', !(await editing()) && /doble clic sobre el trazado/.test(groupNotice) && /Enter o doble clic otra vez/.test(groupNotice), groupNotice);
  await state(() => window.__editor.dismissNotice());
  await doubleClick(strokePoint);
  await until((m) => window.__editor.getState().selection[0] === m, mouth);
  check('1c. El primer doble clic baja al trazado del grupo y lo selecciona, sin entrar todavía en el modo', (await selection())[0] === mouth && !(await editing()));
  check('1d. El Stage lo dice: "Enter o doble clic para editar los vértices"', /enter o doble clic para editar los vértices/i.test(await hint()), await hint());
  check('1e. El Inspector también lo dice, junto al botón Edit Vertices', /enter o doble clic para editar los vértices/i.test(await inspectorText()) && (await page.getByRole('button', { name: 'Edit Vertices' }).count()) === 1);

  // ---------- 2. Seleccionado, sin el modo: línea central y vértices visibles ----------
  await resetView();
  for (const [name, color] of STROKES) {
    await setStroke(mouth, color);
    const seen = await measure(mouth, name, color, 5);
    check(`2a. Seleccionado (sin Edit Vertices), stroke ${name} de 30 px: la línea central se ve en ${seen.lineSeen} de ${seen.lineTotal} puntos`, seen.lineSeen >= seen.lineTotal * 0.9, `${seen.lineSeen}/${seen.lineTotal}`);
    check(`2b. Seleccionado, stroke ${name}: los 3 vértices se ven (contraste de su borde)`, seen.marks.every((value) => value >= VISIBLE), seen.marks.map((v) => v.toFixed(0)).join(', '));
    if (name === 'negro') {
      // Cuadraditos huecos: dentro del cuadrado y fuera de la línea sigue el stroke negro, sin relleno blanco.
      const [cx, cy] = screen(seen.markers[0].point);
      const inside = [];
      for (const [dx, dy] of [[2.2, 2.2], [-2.2, 2.2], [2.2, -2.2], [-2.2, -2.2]]) inside.push(distance(await pixelAtScreen([cx + dx, cy + dy]), [0, 0, 0]));
      check('2c. Los vértices son cuadraditos huecos: dentro se ve el stroke y no un relleno', inside.filter((value) => value < 80).length >= 2, inside.map((v) => v.toFixed(0)).join(', '));
    }
  }
  await setStroke(mouth, [1, 1, 1, 1]);
  const orangeSelected = await orangePixels();
  check('2d. El gizmo está atenuado, no tapa la línea: su naranja ya no es el de un anillo opaco', orangeSelected < 200, `${orangeSelected} píxeles de naranja pleno`);
  await stageCrop('1-seleccionado', [190, 360]);
  await resetView();

  // ---------- 3. Entrar: doble clic y Enter ----------
  const depth0 = await undoDepth();
  await doubleClick(strokePoint);
  await until(() => window.__editor.getState().vertexEdit !== null);
  check('3a. El segundo doble clic (trazado ya seleccionado) entra en Edit Vertices', await editing());
  check('3b. Entrar no añade pasos de deshacer', (await undoDepth()) === depth0);
  await painted();
  check('3c. El Stage lo dice con su insignia y el Inspector con la pista de añadir puntos', (await page.locator('.stage__badge--vertices').count()) === 1 && /pluma \(P\) y clic sobre un tramo/i.test(await inspectorText()));
  await page.keyboard.press('Escape');
  await until(() => window.__editor.getState().vertexEdit === null);
  await page.keyboard.press('Enter');
  await until(() => window.__editor.getState().vertexEdit !== null);
  check('3d. Esc sale y Enter vuelve a entrar con el trazado seleccionado', await editing());
  await page.keyboard.press('Escape');
  await until(() => window.__editor.getState().vertexEdit === null);

  // Doble clic sobre un vértice del trazado seleccionado: entra aunque otra forma lo tape (círculo rojo encima del primer vértice).
  const { markers } = await lineSamples(mouth);
  const circle = await state(({ at }) => {
    const e = window.__editor;
    const id = e.addShape({ kind: 'ellipse', width: 70, height: 70 }, { x: at[0], y: at[1] });
    e.updateNode(id, (n) => {
      n.name = 'Circulo rojo';
      n.paints[0].paint = { kind: 'solid', color: [0.9, 0.1, 0.1, 1] };
    });
    return id;
  }, { at: markers[0].point });
  await state((id) => window.__editor.select([id]), mouth);
  await painted();
  const topHit = await state(async ({ at }) => {
    const { hitTestShape } = await import('/src/features/stage/stageGeometry.ts');
    const e = window.__editor;
    return hitTestShape(e.artboard, at, e.getState().viewport.zoom);
  }, { at: markers[0].point });
  check('3e0. El círculo rojo tapa el primer vértice: es lo que hay bajo el puntero', topHit === circle);
  await stageCrop('4-vertice-tapado', markers[0].point, 2.4);
  await resetView();
  await doubleClick(markers[0].point);
  await until(() => window.__editor.getState().vertexEdit !== null).catch(() => {});
  check('3e. El doble clic sobre un vértice tapado por otra forma entra en Edit Vertices del trazado, no del círculo', (await editing()) && (await state(() => window.__editor.getState().vertexEdit.nodeId)) === mouth && (await selection())[0] === mouth);
  await state(() => window.__editor.exitVertexEdit());
  await state((id) => { window.__editor.select([id]); window.__editor.deleteSelection(); }, circle);
  await state((id) => window.__editor.select([id]), mouth);
  await page.keyboard.press('Enter');
  await until(() => window.__editor.getState().vertexEdit !== null);

  // ---------- 4. Dentro del modo ----------
  await resetView();
  for (const [name, color] of STROKES) {
    await setStroke(mouth, color);
    const seen = await measure(mouth, name, color, 5);
    check(`4a. En Edit Vertices, stroke ${name} de 30 px: el contorno se ve en ${seen.lineSeen} de ${seen.lineTotal} puntos`, seen.lineSeen >= seen.lineTotal * 0.9, `${seen.lineSeen}/${seen.lineTotal}`);
    check(`4b. En Edit Vertices, stroke ${name}: los 3 vértices se ven`, seen.marks.every((value) => value >= VISIBLE), seen.marks.map((v) => v.toFixed(0)).join(', '));
  }
  await setStroke(mouth, [1, 1, 1, 1]);
  check('4c. En Edit Vertices no queda gizmo (ni anillo naranja ni ejes) sobre el dibujo', (await orangePixels()) === 0, `${await orangePixels()} píxeles de naranja pleno`);
  const rotation0 = await state((id) => {
    const e = window.__editor;
    return JSON.stringify([e.artboard.children.find((n) => n.id === id).transform, e.artboard.children.find((n) => n.id === id).geometry]);
  }, group);
  const before = await undoDepth();
  let robbed = 0;
  for (let i = 0; i < markers.length; i++) {
    await click(markers[i].point);
    const selected = await selectedVertices();
    if (!(selected?.length === 1 && selected[0].index === i)) robbed++;
  }
  check('4d. Un clic sobre cada vértice lo selecciona (el gizmo no roba clics)', robbed === 0, `${robbed} vértices sin seleccionar`);
  check('4e. Esos clics no giran, mueven ni escalan nada', (await undoDepth()) === before && rotation0 === (await state((id) => {
    const e = window.__editor;
    return JSON.stringify([e.artboard.children.find((n) => n.id === id).transform, e.artboard.children.find((n) => n.id === id).geometry]);
  }, group)));
  const filled = await (async () => {
    const { markers: live } = await lineSamples(mouth);
    const [cx, cy] = screen(live[2].point);
    return pixelAtScreen([cx + 1, cy + 1]);
  })();
  check('4f. El vértice seleccionado va relleno con el color de acento', filled[2] > filled[0] + 40, `rgb ${filled.slice(0, 3)}`);
  await stageCrop('2-modo-vertices', [190, 360]);
  await resetView();

  // ---------- 5. Añadir puntos: cursor "+" ----------
  await page.keyboard.press('p');
  await until(() => window.__editor.getState().tool === 'pen');
  const cursorAt = async (point) => {
    const [x, y] = screen(point);
    await page.mouse.move(x - 40, y - 40);
    await page.mouse.move(x, y, { steps: 3 });
    await painted();
    return page.locator('.stage canvas').evaluate((el) => getComputedStyle(el).cursor);
  };
  const onSegment = mouthSamples[2].point;
  check('5a. Con la pluma dentro del modo, sobre un tramo el cursor es un "+" (SVG propio)', /data:image\/svg/.test(await cursorAt(onSegment)));
  check('5b. Sobre un hueco el cursor es la cruz de la pluma', (await cursorAt([60, 60])) === 'crosshair');
  const vertexCount = () => state((id) => window.__editor.artboard.children.find((n) => n.id === id)?.geometry?.paths?.[0]?.vertices.length ?? window.__editor.artboard.children.find((n) => n.type === 'group').children.find((n) => n.id === id).geometry.paths[0].vertices.length, mouth);
  const verticesBefore = await vertexCount();
  await click(onSegment);
  await until(([id, n]) => {
    const g = window.__editor.artboard.children.find((c) => c.type === 'group');
    return g.children.find((c) => c.id === id).geometry.paths[0].vertices.length === n + 1;
  }, [mouth, verticesBefore]);
  check('5c. Un clic con la pluma sobre el tramo añade un vértice', (await vertexCount()) === verticesBefore + 1);
  await page.keyboard.press('Control+z');
  await until(([id, n]) => window.__editor.artboard.children.find((c) => c.type === 'group').children.find((c) => c.id === id).geometry.paths[0].vertices.length === n, [mouth, verticesBefore]);
  await page.keyboard.press('Escape');
  await until(() => window.__editor.getState().vertexEdit === null);

  // ---------- 6. Elipse: Enter avisa y "Convertir en trazado" la convierte ----------
  await state(() => window.__editor.select([]));
  await page.keyboard.press('o');
  await until(() => window.__editor.getState().tool === 'ellipse');
  await drag([40, 560], [200, 640]);
  await until(() => window.__editor.getState().selection.length === 1);
  const ellipse = await state(() => window.__editor.getState().selection[0]);
  await state((id) => window.__editor.updateNode(id, (n) => {
    n.paints[0].paint = { kind: 'solid', color: [0.2, 0.6, 0.4, 1] };
    n.paints.push({ id: 'trazo', kind: 'stroke', name: 'Stroke', enabled: true, paint: { kind: 'solid', color: [0.1, 0.1, 0.5, 1] }, width: 8, cap: 'round', join: 'round', transformAffectsStroke: true, effects: [] });
    n.transform.rotation = 25;
  }), ellipse);
  await page.keyboard.press('Enter');
  await until(() => window.__editor.getState().notice !== null);
  check('6a. Enter con una elipse seleccionada explica que primero hay que convertirla', /Convertir en trazado/.test(await state(() => window.__editor.getState().notice.text)) && !(await editing()), await state(() => window.__editor.getState().notice.text));
  await state(() => window.__editor.dismissNotice());
  const convertButton = page.getByRole('button', { name: 'Convertir en trazado' });
  check('6b. El Inspector ofrece el botón "Convertir en trazado" en una elipse', (await convertButton.count()) === 1);
  const kindOf = () => state((id) => window.__editor.artboard.children.find((n) => n.id === id).geometry.kind, ellipse);
  const cleanHash = async () => {
    await state(() => window.__editor.select([]));
    await painted();
    const hash = await stageHash();
    await state((id) => window.__editor.select([id]), ellipse);
    await painted();
    return hash;
  };
  const hashBefore = await cleanHash();
  const depth1 = await undoDepth();
  const transformBefore = await state((id) => JSON.stringify(window.__editor.artboard.children.find((n) => n.id === id).transform), ellipse);
  await convertButton.click();
  await until((id) => window.__editor.artboard.children.find((n) => n.id === id).geometry.kind === 'path', ellipse);
  check('6c. Convertir deja un trazado de la pluma y el botón desaparece', (await kindOf()) === 'path' && (await convertButton.count()) === 0);
  check('6d. Es un solo paso de deshacer', (await undoDepth()) === depth1 + 1);
  check('6e. Conserva la transformación (giro de 25 grados incluido)', transformBefore === (await state((id) => JSON.stringify(window.__editor.artboard.children.find((n) => n.id === id).transform), ellipse)));
  const hashAfter = await cleanHash();
  check('6f. El dibujo es idéntico píxel a píxel antes y después de convertir', hashBefore === hashAfter, `${hashBefore} / ${hashAfter}`);
  await state(() => window.__editor.select([]));
  await page.keyboard.press('Control+z');
  await until((id) => window.__editor.artboard.children.find((n) => n.id === id).geometry.kind === 'ellipse', ellipse);
  check('6g. Un Ctrl+Z devuelve la elipse procedural', (await kindOf()) === 'ellipse' && (await undoDepth()) === depth1);
  await state((id) => window.__editor.select([id]), ellipse);
  await painted();
  await page.getByRole('button', { name: 'Convertir en trazado' }).click();
  await until((id) => window.__editor.artboard.children.find((n) => n.id === id).geometry.kind === 'path', ellipse);
  await page.keyboard.press('Enter');
  await until(() => window.__editor.getState().vertexEdit !== null);
  check('6h. Convertida, Enter entra en Edit Vertices y se editan sus 4 vértices', (await editing()) && (await state((id) => window.__editor.artboard.children.find((n) => n.id === id).geometry.paths[0].vertices.length, ellipse)) === 4);
  await stageCrop('3-elipse-convertida', [120, 600], 2.4);
  await page.keyboard.press('Escape');

  check('7. La consola de la página no registra errores', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}

console.log(failed === 0 ? '\nTodo OK' : `\n${failed} comprobaciones fallidas`);
process.exit(failed === 0 ? 0 : 1);
