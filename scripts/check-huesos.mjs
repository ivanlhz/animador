// Huesos y Bind (F61) por la interfaz real, en Chrome, de principio a fin:
//   1. Pluma: una cinta cerrada de 8 vértices. Herramienta Bone (atajo B): una cadena de 3 huesos con clics.
//   2. Hierarchy: los huesos son nodos anidados (Bone 1 > Bone 2 > Bone 3), se eligen en el Stage y en Hierarchy.
//   3. Bind desde la selección (cinta + huesos): pesos por defecto al hueso más cercano; Inspector del vértice con los
//      pesos por hueso, editables y normalizados a 100 %; una forma procedural no se puede enlazar y el Inspector lo dice.
//   4. Animate: key de rotación de un hueso con el anillo de giro y de la posición del hueso raíz con las flechas
//      (un hueso hijo no tiene posición); Play y la deformación medida en píxeles de la cinta.
//   5. Parenting rígido: una forma arrastrada sobre un hueso en Hierarchy lo sigue sin deformarse.
//   6. Deshacer, recargar (el documento vuelve con huesos y pesos) y exportar al .riv y al Lottie (avisos).
// Las posiciones esperadas se calculan con el propio motor de la app (se importa del servidor de Vite en la página).
// Uso: pnpm dev (en otra terminal) y después node scripts/check-huesos.mjs   (pnpm check:huesos)
// Con otro puerto: $env:ANIMADOR_URL='http://127.0.0.1:5281/'. Capturas en evidence\ (ignorada) y código 1 si algo falla.
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP_URL = process.env.ANIMADOR_URL ?? 'http://127.0.0.1:5280/';
const EVIDENCE = path.join(ROOT, 'evidence');
mkdirSync(EVIDENCE, { recursive: true });
const DOWNLOADS = await mkdtemp(path.join(os.tmpdir(), 'animador-huesos-'));
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const browser = await chromium.launch({ executablePath, headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1, acceptDownloads: true });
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
  const shot = (name) => page.screenshot({ path: path.join(EVIDENCE, name) });
  const tick = () => page.waitForTimeout(120);

  // ---------- utilidades ----------
  /** Documento autoguardado: la entrada más reciente del historial de IndexedDB (se espera a que el autoguardado de 800 ms la escriba). */
  const savedDocument = async () => {
    await page.waitForTimeout(1100);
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
  /** Matriz de mundo de cada nodo pedido en un fotograma, calculada con el motor de la app (resolveArtboard + worldMatrixOf). */
  const engineWorlds = (frame, names) =>
    page.evaluate(
      async ({ frame, names }) => {
        // El store tal como lo cargó la página: tras un cambio de código Vite lo sirve con ?t=<hora> y un import sin esa marca sería otra instancia.
        const url = performance.getEntriesByType('resource').map((entry) => entry.name).reverse().find((name) => /\/src\/store\/useEditor\.ts/.test(name));
        const { editorStore } = await import(url);
        const { resolveArtboard } = await import('/src/engine/evaluate.ts');
        const { worldMatrixOf } = await import('/src/render/scene.ts');
        const { walkNodes } = await import('/src/model/tree.ts');
        const artboard = editorStore.artboard;
        const posed = resolveArtboard(artboard, artboard.animations[0] ?? null, frame);
        const found = {};
        walkNodes(posed.children, (node) => {
          if (names.includes(node.name)) found[node.name] = { matrix: worldMatrixOf(posed, node.id), length: node.length ?? 0 };
        });
        return found;
      },
      { frame, names },
    );
  const place = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const flatten = (nodes) => nodes.flatMap((n) => [n, ...(n.children ? flatten(n.children) : [])]);
  const nodes = async () => flatten((await savedDocument()).artboards[0].children);
  const byName = (list, name) => list.find((n) => n.name === name);

  /**
   * Esquina y escala del artboard en el canvas del Stage: el zoom y el desplazamiento del propio editor (se importa su store
   * del servidor de Vite; es la misma instancia que usa la app).
   */
  const measureArtboard = () =>
    page.evaluate(async () => {
      // El store tal como lo cargó la página: tras un cambio de código Vite lo sirve con ?t=<hora> y un import sin esa marca sería otra instancia.
      const url = performance.getEntriesByType('resource').map((entry) => entry.name).reverse().find((name) => /\/src\/store\/useEditor\.ts/.test(name));
      const { editorStore } = await import(url);
      const { zoom, panX, panY } = editorStore.getState().viewport;
      return { left: panX, top: panY, scale: zoom };
    });
  let geometry = null;
  let canvasBox = null;
  /** Vuelve a leer la vista cuando se ha estabilizado: el Stage encuadra el artboard y recoloca el contenido al cambiar de tamaño. */
  const refreshGeometry = async () => {
    let previous = null;
    for (let attempt = 0; attempt < 20; attempt++) {
      await page.waitForTimeout(150);
      const current = await measureArtboard();
      if (previous && JSON.stringify(previous) === JSON.stringify(current)) break;
      previous = current;
    }
    geometry = previous;
    canvasBox = await page.locator('.stage canvas').boundingBox();
  };
  await refreshGeometry();
  /** Punto del artboard -> coordenadas de la página. */
  const screen = ([x, y]) => [canvasBox.x + geometry.left + x * geometry.scale, canvasBox.y + geometry.top + y * geometry.scale];
  const click = async (point, options = {}) => {
    const [x, y] = screen(point);
    await page.mouse.click(x, y, options);
    await tick();
  };
  const drag = async (from, to, options = {}) => {
    const [x0, y0] = options.screen ? from : screen(from);
    const [x1, y1] = options.screen ? to : screen(to);
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 5 });
    await page.mouse.move(x1, y1, { steps: 8 });
    await page.mouse.up();
    await tick();
  };
  const row = (name) => page.locator('.tree__row:not(.tree__row--artboard)', { has: page.locator('.tree__name', { hasText: new RegExp(`^${name}$`) }) });
  const rowNames = () => page.locator('.tree__row:not(.tree__row--artboard) .tree__name').allTextContents();
  const setFrame = async (frame) => {
    const input = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
    await input.fill(String(frame));
    await input.press('Enter');
    await page.waitForTimeout(200);
  };
  const field = (rowLabel, prefix) =>
    page.locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: new RegExp(`^${rowLabel}$`) }) }).locator('.number-field', { has: page.locator(`span:text-is("${prefix}")`) }).locator('input');
  const inspectorText = () => page.locator('.inspector').innerText();

  // ---------- 1. Pluma: cinta cerrada, y herramienta Bone ----------
  const RIBBON = [[45, 276], [145, 276], [245, 276], [345, 276], [345, 324], [245, 324], [145, 324], [45, 324]];
  await page.keyboard.press('p');
  for (const point of RIBBON) await click(point);
  await click(RIBBON[0]);
  let list = await nodes();
  const ribbon = list.find((n) => n.type === 'shape' && n.geometry.kind === 'path');
  check('1a. La Pluma crea la cinta: un trazado cerrado de 8 vértices', ribbon?.geometry.paths[0].vertices.length === 8 && ribbon.geometry.paths[0].closed === true, `${ribbon?.geometry.paths[0].vertices.length} vértices`);

  await page.keyboard.press('b');
  const boneTool = page.getByRole('button', { name: 'Bone', exact: true });
  check('1b. B activa la herramienta Bone', (await boneTool.getAttribute('aria-pressed')) === 'true');
  await click([45, 300]);
  check('1c. Un primer clic solo fija el origen: aún no hay hueso', (await nodes()).filter((n) => n.type === 'bone').length === 0);
  await click([145, 300]);
  await click([245, 300]);
  await click([345, 300]);
  await page.keyboard.press('Enter');
  await tick();
  list = await nodes();
  const bones = list.filter((n) => n.type === 'bone');
  check('1d. Tres clics más crean tres huesos', bones.length === 3, bones.map((b) => b.name).join(', '));
  const [b1, b2, b3] = ['Bone 1', 'Bone 2', 'Bone 3'].map((name) => byName(list, name));
  check('1e. Cadena: Bone 2 cuelga de Bone 1 y Bone 3 de Bone 2, cada uno con su padre, longitud y rotación', b1.children[0]?.id === b2.id && b2.children[0]?.id === b3.id, bones.map((b) => `${b.name} L=${b.length.toFixed(1)} r=${b.transform.rotation.toFixed(1)}`).join('; '));
  check('1f. Longitudes de unos 100 px y raíz en el primer clic', bones.every((b) => Math.abs(b.length - 100) < 4) && Math.abs(b1.transform.x - 45) < 4 && Math.abs(b1.transform.y - 300) < 4, `raíz (${b1.transform.x.toFixed(1)}, ${b1.transform.y.toFixed(1)})`);
  check('1g. Los hijos nacen en la punta del padre: x = longitud del padre, y = 0', Math.abs(b2.transform.x - b1.length) < 1e-6 && b2.transform.y === 0 && Math.abs(b3.transform.x - b2.length) < 1e-6);
  const names = await rowNames();
  check('1h. Hierarchy muestra la rama de huesos, con la cinta debajo', names.includes('Bone 1') && names.includes('Bone 2') && names.includes('Bone 3'), names.join(' > '));
  await page.keyboard.press('v');
  await shot('huesos-1-cadena.png');

  // ---------- 2. Selección de huesos: Stage y Hierarchy ----------
  await click([45, 100]);
  await click([195, 300]);
  check('2a. Clic en el Stage sobre un hueso lo selecciona', (await inspectorText()).includes('Bone 2'), (await page.locator('.inspector h3').first().textContent()));
  check('2b. El Inspector de un hueso hijo no tiene posición (solo la raíz) y sí rotación y longitud', (await page.locator('.inspector .field-row__label', { hasText: /^Position$/ }).count()) === 0 && (await page.locator('.inspector .field-row__label', { hasText: /^Length$/ }).count()) === 1);
  await row('Bone 1').click();
  check('2c. Clic en su fila de Hierarchy selecciona el hueso raíz y su Inspector sí tiene Position', (await page.locator('.inspector .field-row__label', { hasText: /^Position$/ }).count()) === 1);

  // ---------- 3. Bind y pesos ----------
  await row('Path').click();
  for (const name of ['Bone 1', 'Bone 2', 'Bone 3']) await row(name).click({ modifiers: ['Control'] });
  await tick();
  check('3a. Con la cinta y tres huesos seleccionados, el Inspector ofrece Bind', (await page.getByRole('button', { name: 'Bind', exact: true }).count()) === 1, (await inspectorText()).split('\n').slice(0, 4).join(' | '));
  await shot('huesos-2-antes-de-bind.png');
  await page.getByRole('button', { name: 'Bind', exact: true }).click();
  await tick();
  list = await nodes();
  const bound = list.find((n) => n.type === 'shape' && n.geometry.kind === 'path');
  const owners = bound.skin?.weights[0].map((vertex) => vertex[0].tendon);
  check('3b. Bind guarda 3 tendones y a cada vértice le da el 100 % del hueso más cercano', bound.skin?.tendons.length === 3 && JSON.stringify(owners) === JSON.stringify([0, 0, 1, 2, 2, 1, 0, 0]) && bound.skin.weights[0].every((v) => v.length === 1 && v[0].weight === 1), `huesos por vértice ${JSON.stringify(owners)}`);

  await page.keyboard.press('Control+z');
  await tick();
  const undone = !(await nodes()).find((n) => n.type === 'shape' && n.geometry.kind === 'path').skin;
  await row('Path').click();
  check('3c. Deshacer quita el Bind (el Inspector de la cinta dice «Sin enlazar»)', undone && (await inspectorText()).includes('Sin enlazar'));
  await page.keyboard.press('Control+Shift+z');
  await tick();
  check('3d. Rehacer lo devuelve', !!(await nodes()).find((n) => n.type === 'shape' && n.geometry.kind === 'path').skin);

  await row('Path').click();
  await tick();
  check('3e. El Inspector de la cinta enlazada dice a qué huesos sigue y ofrece Unbind', (await inspectorText()).includes('Enlazado a Bone 1, Bone 2, Bone 3') && (await page.getByRole('button', { name: 'Unbind' }).count()) === 1);
  // Vértice 4 (x = 245, arriba): lo tiene el hueso 2; se reparte 50/50 con el 3 escribiendo 50 en Bone 3.
  await page.getByLabel('Vertex', { exact: true }).selectOption({ label: 'Vertex 3' });
  await tick();
  const weightOf = (bone) => page.getByLabel(`Peso de ${bone}`);
  check('3f. El vértice 3 muestra sus pesos por hueso: Bone 2 al 100 %', (await weightOf('Bone 2').inputValue()) === '100' && (await weightOf('Bone 3').inputValue()) === '0' && (await weightOf('Bone 1').inputValue()) === '0');
  await weightOf('Bone 3').fill('50');
  await weightOf('Bone 3').press('Enter');
  await tick();
  check('3g. Escribir 50 en Bone 3 deja Bone 2 en 50 y la suma en 100 %', (await weightOf('Bone 2').inputValue()) === '50' && (await weightOf('Bone 3').inputValue()) === '50' && (await inspectorText()).includes('Total 100 %'));
  await weightOf('Bone 1').fill('20');
  await weightOf('Bone 1').press('Enter');
  await tick();
  const sum = ['Bone 1', 'Bone 2', 'Bone 3'].reduce(async (acc, bone) => (await acc) + Number(await weightOf(bone).inputValue()), Promise.resolve(0));
  check('3h. Con tres huesos repartidos la suma sigue siendo 100 %: Bone 1 20, el resto en proporción 40 y 40', (await sum) === 100 && (await weightOf('Bone 1').inputValue()) === '20' && (await weightOf('Bone 2').inputValue()) === '40', `${await weightOf('Bone 1').inputValue()} / ${await weightOf('Bone 2').inputValue()} / ${await weightOf('Bone 3').inputValue()}`);
  await shot('huesos-3-pesos.png');
  list = await nodes();
  const edited = list.find((n) => n.type === 'shape' && n.geometry.kind === 'path').skin.weights[0][2];
  check('3i. En el documento, esos pesos suman 1', Math.abs(edited.reduce((s, w) => s + w.weight, 0) - 1) < 1e-9 && edited.length === 3, JSON.stringify(edited.map((w) => [w.tendon, +w.weight.toFixed(3)])));

  // Solo se enlazan trazados.
  await page.keyboard.press('r');
  await drag([60, 450], [120, 510]);
  await page.keyboard.press('v');
  await tick();
  check('3j. Una forma procedural no se enlaza y el Inspector lo dice', (await inspectorText()).includes('Solo se enlazan trazados'), 'rectángulo');
  await page.getByRole('button', { name: 'Bind', exact: true }).count();
  await row('Bone 2').click({ modifiers: ['Control'] });
  await tick();
  check('3k. Con un rectángulo y un hueso seleccionados, Bind está desactivado', await page.getByRole('button', { name: 'Bind', exact: true }).isDisabled());
  await shot('huesos-4-solo-trazados.png');

  // ---------- 4. Animate: rotación con el anillo, posición de la raíz con las flechas, Play ----------
  const rectangleId = (await nodes()).find((n) => n.type === 'shape' && n.geometry.kind === 'rectangle').id;
  await row('Bone 2').click();
  await page.keyboard.press('Tab');
  await page.getByRole('region', { name: 'Timeline', exact: true }).getByRole('button', { name: '+ Timeline' }).click();
  await tick();
  await refreshGeometry();
  await page.getByRole('button', { name: 'Key rotation' }).click();
  await tick();
  await row('Bone 1').click();
  await page.getByRole('button', { name: 'Key x' }).click();
  await tick();
  await setFrame(30);
  await refreshGeometry();

  // Anillo de giro del Bone 2: se agarra en su radio (92 px) y se arrastra 60 grados hacia abajo.
  await row('Bone 2').click();
  await tick();
  const anchor = screen([145, 300]);
  const ring = 92;

  await drag([anchor[0] + ring, anchor[1]], [anchor[0] + ring * Math.cos(Math.PI / 3), anchor[1] + ring * Math.sin(Math.PI / 3)], { screen: true });
  const afterRing = await savedDocument();
  const animation = afterRing.artboards[0].animations[0];
  const trackOf = (name, property) => animation.tracks.find((t) => t.nodeId === byName(flatten(afterRing.artboards[0].children), name).id && t.property === property);
  const rotationKeys = trackOf('Bone 2', 'rotation')?.keyframes ?? [];
  const theta = rotationKeys.find((k) => k.frame === 30)?.value;
  check('4a. El anillo de giro de Bone 2 crea una key de rotación en el playhead (60 grados)', rotationKeys.length === 2 && Math.abs(theta - 60) < 3, `keys ${JSON.stringify(rotationKeys.map((k) => [k.frame, +k.value.toFixed(1)]))}`);

  // Flechas del hueso raíz: la X lo mueve 40 px (de pantalla) a la derecha.
  await row('Bone 1').click();
  await tick();
  const rootAnchor = screen([45, 300]);
  await drag([rootAnchor[0] + 45, rootAnchor[1]], [rootAnchor[0] + 45 + 40, rootAnchor[1]], { screen: true });
  const afterArrow = await savedDocument();
  const xTrack = afterArrow.artboards[0].animations[0].tracks.find((t) => t.nodeId === b1.id && t.property === 'x');
  const xAt30 = xTrack?.keyframes.find((k) => k.frame === 30)?.value;
  check('4b. La flecha X del hueso raíz crea una key de posición (x) y mueve el hueso', xTrack?.keyframes.length === 2 && Math.abs(xAt30 - 45 - 40 / geometry.scale) < 2, `x(30) = ${xAt30?.toFixed(1)}`);
  // Un hueso hijo no se puede mover: arrastrar su cuerpo no crea keys de posición.
  await row('Bone 2').click();
  const tracksBefore = afterArrow.artboards[0].animations[0].tracks.length;
  const bone2 = (await engineWorlds(30, ['Bone 2']))['Bone 2'];
  const bodyAt = place(bone2.matrix, [bone2.length * 0.4, 0]);
  await drag(bodyAt, [bodyAt[0] + 30, bodyAt[1] + 30]);
  const afterChild = await savedDocument();
  check('4c. Un hueso hijo no se puede mover con el ratón (su posición es la punta del padre)', afterChild.artboards[0].animations[0].tracks.length === tracksBefore && !afterChild.artboards[0].animations[0].tracks.some((t) => t.nodeId === b2.id && (t.property === 'x' || t.property === 'y')));

  // Medida en píxeles de la deformación: se esconde la rama de huesos (Hierarchy) para ver solo la cinta.
  await page.keyboard.press('Escape');
  await row('Bone 1').locator('button[aria-label="Ocultar"]').click();
  await page.locator('.stage canvas').click({ position: { x: 5, y: 5 } });
  await refreshGeometry();
  await shot('huesos-5-frame-30.png');

  /** Ángulo (grados) del centroide de la cinta lejos de la junta del hueso 2, respecto a esa junta; y su número de píxeles. */
  const measureFarEnd = (joint) =>
    page.evaluate(
      ({ left, top, scale, joint }) => {
        const canvas = document.querySelector('.stage canvas');
        const { width, height } = canvas;
        const data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;
        let sx = 0, sy = 0, n = 0;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            // Relleno de la cinta: azul por defecto, rgb(46, 120, 250).
            if (Math.abs(data[i] - 46) > 14 || Math.abs(data[i + 1] - 120) > 14 || Math.abs(data[i + 2] - 250) > 14) continue;
            const ax = (x - left) / scale;
            const ay = (y - top) / scale;
            if (Math.hypot(ax - joint[0], ay - joint[1]) < 150) continue;
            // El rectángulo suelto de la prueba (por debajo de y = 440 y a la izquierda) no cuenta.
            if (ay > 440 && ax < 200) continue;
            sx += ax;
            sy += ay;
            n++;
          }
        }
        const cx = sx / n;
        const cy = sy / n;
        return { angle: (Math.atan2(cy - joint[1], cx - joint[0]) * 180) / Math.PI, n };
      },
      { ...geometry, joint },
    );
  const jointAt30 = [xAt30 + 100, 300];
  const posed = await measureFarEnd(jointAt30);
  check('4d. En el frame 30 la cinta se ha doblado en píxeles: su extremo queda a la rotación del hueso 2 respecto a su junta', Math.abs(posed.angle - theta) < 4 && posed.n > 500, `medido ${posed.angle.toFixed(1)} grados (${posed.n} px), key ${theta.toFixed(1)}`);
  await setFrame(0);
  await refreshGeometry();
  const rest = await measureFarEnd([145, 300]);
  check('4e. En el frame 0 la cinta está recta (el extremo, a 0 grados)', Math.abs(rest.angle) < 3 && rest.n > 500, `medido ${rest.angle.toFixed(1)} grados (${rest.n} px)`);
  await shot('huesos-6-frame-0.png');

  // Play: la cinta se dobla y se estira en el tiempo.
  await setFrame(0);
  await page.getByRole('button', { name: 'Play' }).click();
  const seen = [];
  const currentFrame = async () => Number(await page.locator('.timeline__control', { hasText: 'Current' }).locator('input').inputValue());
  /** Rotación del hueso 2 y desplazamiento de la junta en un fotograma: lineal entre la key del frame 0 y la del 30, y quieta después. */
  const phaseOf = (frame) => Math.min(frame, 30) / 30;
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(110);
    const before = await currentFrame();
    const m = await measureFarEnd([145 + (xAt30 - 45) * phaseOf(before), 300]);
    const after = await currentFrame();
    // El fotograma avanza mientras se mide (y al llegar a 60 el bucle vuelve a 0): vale lo que el motor da en cualquiera de los dos.
    seen.push({ frame: before, angle: m.angle, expected: [theta * phaseOf(before), theta * phaseOf(after)] });
  }
  await page.getByRole('button', { name: 'Pause' }).click();
  const spread = Math.max(...seen.map((s) => s.angle)) - Math.min(...seen.map((s) => s.angle));
  check('4f. En Play la deformación cambia en el tiempo (ocho muestras de píxeles con más de 15 grados de recorrido)', spread > 15, seen.map((s) => `f${s.frame}:${s.angle.toFixed(0)}`).join(' '));
  check('4g. En Play, cada muestra coincide con la rotación que el motor da en ese fotograma (±8 grados: el fotograma avanza mientras se mide)', seen.every((s) => s.expected.some((e) => Math.abs(s.angle - e) < 8)), seen.map((s) => `${s.angle.toFixed(0)}/${s.expected.map((e) => e.toFixed(0)).join('-')}`).join(' '));

  // ---------- 5. Parenting rígido ----------
  await row('Bone 1').locator('button[aria-label="Mostrar"]').click();
  await setFrame(0);
  await page.keyboard.press('Tab');
  // El rectángulo se pone en (300, 420), lejos de la cinta incluso con el hueso 2 girado, para medirlo en píxeles.
  await row('Rectangle').click();
  await field('Position', 'X').fill('300');
  await field('Position', 'X').press('Enter');
  await field('Position', 'Y').fill('420');
  await field('Position', 'Y').press('Enter');
  await row('Rectangle').dragTo(row('Bone 3').locator('.tree__name'), { targetPosition: { x: 40, y: 10 } });
  await tick();
  list = await nodes();
  const bone3 = byName(list, 'Bone 3');
  const hung = bone3.children.find((c) => c.id === rectangleId);
  check('5a. Arrastrar el rectángulo sobre Bone 3 en Hierarchy lo cuelga de él', !!hung, bone3.children.map((c) => c.name).join(', '));
  const flat = await engineWorlds(0, ['Rectangle']);
  const restCentre = place(flat.Rectangle.matrix, [0, 0]);
  check('5b. Colgarlo de un hueso no lo mueve de donde estaba: sigue en (300, 420)', Math.hypot(restCentre[0] - 300, restCentre[1] - 420) < 0.5, `centro en (${restCentre.map((v) => v.toFixed(1))})`);
  await page.keyboard.press('Tab');
  await setFrame(30);
  await page.locator('.stage canvas').click({ position: { x: 5, y: 5 } });
  await refreshGeometry();
  const posedRect = (await engineWorlds(30, ['Rectangle'])).Rectangle.matrix;
  const movedTo = place(posedRect, [0, 0]);
  /** Color del píxel del Stage bajo un punto del artboard. */
  const pixelAt = (point) =>
    page.evaluate(
      ({ x, y }) => {
        const canvas = document.querySelector('.stage canvas');
        return [...canvas.getContext('2d', { willReadFrequently: true }).getImageData(Math.round(x), Math.round(y), 1, 1).data];
      },
      { x: geometry.left + point[0] * geometry.scale, y: geometry.top + point[1] * geometry.scale },
    );
  const isBlue = (p) => Math.abs(p[0] - 46) < 16 && Math.abs(p[1] - 120) < 16 && Math.abs(p[2] - 250) < 16;
  check('5c. En el frame 30 el rectángulo colgado del hueso se ha ido con él (el motor lo pone lejos del sitio de reposo)', Math.hypot(movedTo[0] - 300, movedTo[1] - 420) > 150, `(${movedTo.map((v) => v.toFixed(0))})`);
  check('5d. ...y en píxeles: hay rectángulo donde el motor dice y ya no hay nada en su sitio de reposo', isBlue(await pixelAt(movedTo)) && !isBlue(await pixelAt([300, 420])), `en destino ${await pixelAt(movedTo)}, en reposo ${await pixelAt([300, 420])}`);
  // Sin deformarse: sus cuatro esquinas conservan su distancia (la matriz solo gira y se desplaza).
  const side = Math.hypot(posedRect[0], posedRect[1]);
  check('5e. Sin deformarse: la escala de su matriz sigue siendo 1', Math.abs(side - 1) < 1e-6 && Math.abs(Math.hypot(posedRect[2], posedRect[3]) - 1) < 1e-6);
  await shot('huesos-7-parenting-rigido.png');
  await page.keyboard.press('Tab');

  // ---------- 6. Lottie, .riv y recargar ----------
  await page.getByRole('button', { name: 'Test Lottie' }).click();
  await page.getByTestId('lottie-comparison-status').waitFor({ timeout: 15000 });
  const warnings = await page.getByTestId('export-warning').allInnerTexts();
  check('6a. Test Lottie avisa de que la cinta enlazada se exporta sin deformar (y no avisa del rectángulo colgado de un hueso)', warnings.some((w) => w.includes('enlazado') && w.includes('sin deformar')) && !warnings.some((w) => w.includes('Rectangle')), warnings.join(' | '));
  await page.locator('.dialog__close').click();
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'File' }).click();
  await page.getByRole('button', { name: /Export \.riv/ }).click();
  const download = await waiting;
  const rivPath = path.join(DOWNLOADS, download.suggestedFilename());
  await download.saveAs(rivPath);
  const riv = await readFile(rivPath);
  const counts = await page.evaluate(async (bytes) => {
    const { decodeRiv } = await import('/src/export/riv/file.ts');
    const { RIV_CLASSES } = await import('/src/export/riv/defs.generated.ts');
    const names = new Map(Object.entries(RIV_CLASSES).map(([name, def]) => [def.typeKey, name]));
    const result = {};
    for (const object of decodeRiv(new Uint8Array(bytes)).objects) result[names.get(object.typeKey)] = (result[names.get(object.typeKey)] ?? 0) + 1;
    return result;
  }, [...riv]);
  check('6b. El .riv exportado lleva un RootBone, dos Bone, un Skin, tres Tendon y un Weight por vértice', counts.RootBone === 1 && counts.Bone === 2 && counts.Skin === 1 && counts.Tendon === 3 && counts.Weight === 8, JSON.stringify({ RootBone: counts.RootBone, Bone: counts.Bone, Skin: counts.Skin, Tendon: counts.Tendon, Weight: counts.Weight }));
  const notice = (await page.locator('.toast span').allInnerTexts()).join(' | ');
  check('6c. La exportación al .riv no avisa de nada raro', notice === '.riv exportado' && riv.subarray(0, 4).toString() === 'RIVE', `${riv.length} bytes; ${notice}`);

  await page.waitForTimeout(1200);
  await page.reload();
  await page.waitForSelector('.stage canvas');
  await page.waitForTimeout(600);
  const recoverButton = page.getByRole('button', { name: /Recuperar|Recover|Restaurar/i });
  if ((await recoverButton.count()) > 0) await recoverButton.first().click();
  await tick();
  const reloaded = await rowNames();
  check('6d. Tras recargar el documento vuelve con los huesos y sus hijos colgados', reloaded.includes('Bone 1') && reloaded.includes('Bone 3') && reloaded.includes('Rectangle'), reloaded.join(' > '));
  await row('Path').click();
  await tick();
  check('6e. ...y la cinta sigue enlazada con sus pesos', (await inspectorText()).includes('Enlazado a Bone 1, Bone 2, Bone 3'));
  check('6f. Sin errores en la consola de la página', errors.length === 0, errors.join(' | '));
  await context.close();
} finally {
  await browser.close();
}

console.log(failed ? `\n${failed} comprobaciones fallidas` : '\nTodo OK');
process.exit(failed ? 1 : 0);
