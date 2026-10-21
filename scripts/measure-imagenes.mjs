// Mide el coste de las imágenes grandes (F60) en Chrome real: decodificación (cuánto bloquea el hilo principal),
// memoria del alfa del hit-test, autoguardado y tamaño en el almacenamiento del navegador. Repetible:
//   pnpm dev (en otra terminal)  y después  node scripts/measure-imagenes.mjs
// Con otro puerto: $env:ANIMADOR_URL='http://127.0.0.1:5281/'. Opcional: $env:SIDE=2048 (lado del PNG, por defecto 4096).
// El PNG se genera en la página con un canvas (no hay imágenes versionadas). Imprime una tabla en JSON.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';

const APP_URL = process.env.ANIMADOR_URL ?? 'http://127.0.0.1:5280/';
const SIDE = Number(process.env.SIDE ?? 4096);
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));

const browser = await chromium.launch({ executablePath, headless: true, args: ['--enable-precise-memory-info'] });
try {
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(APP_URL);
  await page.evaluate(async () => {
    localStorage.clear();
    for (const db of (await indexedDB.databases?.()) ?? []) indexedDB.deleteDatabase(db.name);
  });
  await page.reload();
  await page.waitForSelector('.stage canvas');

  const result = await page.evaluate(async (side) => {
    // Vite sirve los módulos con ?t=... tras un cambio en caliente: se importa la URL exacta que cargó la app,
    // para compartir su instancia (si no, serían copias distintas del store).
    const load = (path) => import(performance.getEntriesByType('resource').map((e) => e.name).find((name) => name.includes(path)) ?? path);
    const { editorStore } = await load('/src/store/useEditor.ts');
    const store = await load('/src/render/imageStore.ts');
    const project = await load('/src/persistence/projectFile.ts');
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const heapMB = () => Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576);

    // PNG de side x side con alfa: degradado diagonal que se desvanece, un disco opaco y ruido para que no comprima del todo.
    const canvas = new OffscreenCanvas(side, side);
    const g = canvas.getContext('2d');
    const gradient = g.createLinearGradient(0, 0, side, side);
    gradient.addColorStop(0, 'rgba(230,40,40,1)');
    gradient.addColorStop(0.6, 'rgba(30,90,230,0.5)');
    gradient.addColorStop(1, 'rgba(20,170,80,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, side, side);
    g.fillStyle = 'rgba(255,255,255,1)';
    g.beginPath();
    g.arc(side / 2, side / 2, side / 5, 0, Math.PI * 2);
    g.fill();
    const noise = g.getImageData(0, 0, 256, 256);
    for (let i = 0; i < noise.data.length; i += 4) noise.data[i] = (i * 2654435761) >>> 24;
    g.putImageData(noise, 0, 0);
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());

    // Sonda del hilo principal: un temporizador de 4 ms; el hueco máximo entre dos disparos es lo que se bloqueó.
    let last = performance.now();
    let maxGap = 0;
    const probe = setInterval(() => {
      const now = performance.now();
      maxGap = Math.max(maxGap, now - last - 4);
      last = now;
    }, 4);
    const longTasks = [];
    new PerformanceObserver((list) => list.getEntries().forEach((e) => longTasks.push(Math.round(e.duration)))).observe({ entryTypes: ['longtask'] });
    await sleep(100);
    maxGap = 0;

    const heapBefore = heapMB();
    const t0 = performance.now();
    const ids = editorStore.addImages([{ name: 'grande.png', bytes }]);
    const tAdd = performance.now() - t0;
    const assetId = editorStore.document.images.at(-1).id;
    while (!store.getDecodedImage(assetId)) {
      await sleep(5);
      if (performance.now() - t0 > 30000) throw new Error('la imagen no se decodificó en 30 s');
    }
    const tDecoded = performance.now() - t0;
    const blockedByImport = Math.round(maxGap);
    await sleep(100);
    const longTasksDuringImport = [...longTasks];
    const decoded = store.getDecodedImage(assetId);
    const heapAfter = heapMB();

    // Corrección: la máscara de bits (leída por franjas) tiene que coincidir píxel a píxel con alfa >= 10 de la imagen entera.
    let maskMismatches = null;
    if (decoded.solid) {
      const full = document.createElement('canvas');
      full.width = decoded.width;
      full.height = decoded.height;
      const fullContext = full.getContext('2d', { willReadFrequently: true });
      fullContext.drawImage(decoded.source, 0, 0);
      const rgba = fullContext.getImageData(0, 0, full.width, full.height).data;
      maskMismatches = 0;
      for (let i = 0; i < decoded.width * decoded.height; i++) if (((decoded.solid[i >> 3] >> (i & 7)) & 1) !== (rgba[i * 4 + 3] >= 10 ? 1 : 0)) maskMismatches++;
    }

    // Autoguardado explícito.
    let ta = performance.now();
    const text = project.serializeProject(editorStore.document);
    const tSerialize = performance.now() - ta;
    ta = performance.now();
    let localStorageOk = true;
    try {
      localStorage.setItem('animador:medida', text);
    } catch {
      localStorageOk = false;
    }
    const tSet = performance.now() - ta;
    localStorage.removeItem('animador:medida');

    // El autoguardado de la propia app (a los 800 ms del cambio) y qué quedó guardado donde.
    await sleep(2500);
    const keys = Object.keys(localStorage);
    const idb = await new Promise((resolve) => {
      const open = indexedDB.open('animador');
      open.onerror = () => resolve(null);
      open.onsuccess = () => {
        const db = open.result;
        if (!db.objectStoreNames.length) return resolve(0);
        const req = db.transaction(db.objectStoreNames[0]).objectStore(db.objectStoreNames[0]).getAll();
        req.onsuccess = () => resolve(req.result.reduce((sum, v) => sum + (typeof v === 'string' ? v.length : (v?.text?.length ?? 0)), 0));
        req.onerror = () => resolve(null);
      };
    });
    // Autoguardado y recuperación de punta a punta con el módulo de la app (solo existe desde que hay respaldo en IndexedDB).
    let saveMs = null;
    let loadMs = null;
    let where = null;
    try {
      const autosave = await load('/src/persistence/autosave.ts');
      let t1 = performance.now();
      where = (await autosave.saveAutosave(editorStore.document)).where;
      saveMs = Math.round(performance.now() - t1);
      t1 = performance.now();
      await autosave.loadAutosave();
      loadMs = Math.round(performance.now() - t1);
    } catch {
      // Versión anterior: solo localStorage.
    }
    clearInterval(probe);
    const notice = document.querySelector('[role="status"], [role="alert"], .notice')?.textContent ?? null;

    return {
      side,
      pngMB: +(bytes.length / 1048576).toFixed(2),
      addImagesMs: Math.round(tAdd),
      decodeTotalMs: Math.round(tDecoded),
      mainThreadBlockedMs: blockedByImport,
      longTasksMs: longTasksDuringImport,
      // Antes de la máscara de bits, el hit-test guardaba un byte de alfa por píxel (alpha); ahora, un bit (solid).
      hitMaskMB: +(((decoded.solid ?? decoded.alpha).byteLength) / 1048576).toFixed(2),
      dims: [decoded.width, decoded.height],
      maskMismatchesVsFullAlpha: maskMismatches,
      heapMBBeforeAfter: [heapBefore, heapAfter],
      serializeMs: Math.round(tSerialize),
      jsonMB: +(text.length / 1048576).toFixed(2),
      localStorageSetItemMs: Math.round(tSet),
      localStorageFits: localStorageOk,
      appAutosaveLocalStorageKeys: keys,
      appAutosaveLocalStorageMB: +((localStorage.getItem('animador:autosave')?.length ?? 0) / 1048576).toFixed(2),
      appAutosaveIndexedDbMB: idb === null ? null : +(idb / 1048576).toFixed(2),
      saveAutosaveMs: saveMs,
      saveAutosaveWhere: where,
      loadAutosaveMs: loadMs,
      noticeAfterAutosave: notice,
      nodes: ids.length,
    };
  }, SIDE);
  console.log(JSON.stringify(result, null, 2));
  if (errors.length) console.log('Errores de página:', errors);
} finally {
  await browser.close();
}
