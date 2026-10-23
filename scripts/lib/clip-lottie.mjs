// Reproduce con lottie-web (canvas y SVG) el Lottie exportado de cada escena de recortes y lo compara, píxel a píxel,
// con lo que pinta el Stage (nuestro renderer) en varios fotogramas. Lo usa scripts/check-clip.mjs.
import { readFileSync } from 'node:fs';
import path from 'node:path';

/** Un píxel cuenta como distinto si algún canal difiere más que esto (de 255). */
const PIXEL_THRESHOLD = 40;

export async function compareLottieClips({ context, root, bundleCode, entries, check, tolerance = {} }) {
  const origin = 'http://clip-lottie.local';
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const served = { '/': '<!doctype html><div id="lottie"></div><div id="svg"></div><canvas id="ours"></canvas><canvas id="rasterized"></canvas>' };
  await page.route(`${origin}/**`, (route) => {
    const body = served[new URL(route.request().url()).pathname];
    return body ? route.fulfill({ status: 200, contentType: 'text/html', body }) : route.fulfill({ status: 404, body: '' });
  });
  await page.goto(`${origin}/`);
  await page.addScriptTag({ content: bundleCode });
  await page.addScriptTag({ path: path.join(root, 'node_modules', 'lottie-web', 'build', 'player', 'lottie.min.js') });
  const results = [];
  for (const entry of entries) {
    const rows = await page.evaluate(
      async ({ document: doc, lottie, animation, frames, threshold }) => {
        const { width, height } = doc.artboards[0];
        await window.animador.prepare(doc.fonts ?? [], [], doc.images ?? []);
        const ours = document.getElementById('ours');
        const raster = document.getElementById('rasterized');
        for (const canvas of [ours, raster]) {
          canvas.width = width;
          canvas.height = height;
        }
        const pixels = (canvas) => canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;
        const measure = (a, b) => {
          let bad = 0;
          let max = 0;
          for (let i = 0; i < a.length; i += 4) {
            let d = 0;
            for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(a[i + c] - b[i + c]));
            if (d > max) max = d;
            if (d > threshold) bad++;
          }
          return { bad: bad / (a.length / 4), max };
        };
        const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const host = document.getElementById('svg');
        host.innerHTML = '';
        host.style.cssText = `width:${width}px;height:${height}px`;
        const player = window.lottie.loadAnimation({ container: host, renderer: 'svg', loop: false, autoplay: false, animationData: JSON.parse(JSON.stringify(lottie)) });
        await new Promise((resolve) => (player.isLoaded ? resolve() : player.addEventListener('DOMLoaded', resolve)));
        const out = [];
        for (const frame of frames) {
          window.animador.draw(ours, window.animador.pose(doc, animation, frame));
          player.goToAndStop(frame, true);
          await wait(30);
          // El SVG de lottie-web se rasteriza en el mismo Chrome para medirlo.
          const svg = host.querySelector('svg');
          const clone = svg.cloneNode(true);
          clone.setAttribute('width', String(width));
          clone.setAttribute('height', String(height));
          clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
          const image = new Image();
          const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
          await new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = () => reject(new Error('El SVG de lottie-web no se pudo rasterizar'));
            image.src = url;
          });
          const g = raster.getContext('2d', { willReadFrequently: true });
          g.clearRect(0, 0, width, height);
          g.drawImage(image, 0, 0, width, height);
          out.push({ frame, ...measure(pixels(ours), pixels(raster)) });
        }
        player.destroy();
        return out;
      },
      { document: entry.document, lottie: entry.lottie, animation: entry.animation, frames: entry.frames, threshold: PIXEL_THRESHOLD },
    );
    const limit = tolerance[entry.name] ?? 0.0006;
    for (const row of rows) {
      check(`Lottie ${entry.name}, frame ${row.frame.toFixed(1)}: píxeles del Stage y de lottie-web (SVG)`, row.bad <= limit, `${(row.bad * 100).toFixed(3)} % distintos (máx. canal ${row.max}), límite ${limit * 100} %`);
    }
    results.push({ name: entry.name, rows });
  }
  check('Lottie: sin errores en la página de lottie-web', errors.length === 0, errors.join(' | '));
  await page.close();
  return results;
}

export function readEntries(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}
