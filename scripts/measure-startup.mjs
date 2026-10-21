// Mide el arranque del editor construido: bytes transferidos, peticiones de fuentes y tiempo hasta que
// el Stage está pintado, con la caché vacía en cada vuelta. No necesita servidor de desarrollo.
// Uso: node scripts/measure-startup.mjs <carpeta dist> [vueltas]
// Ejemplo: pnpm exec vite build --outDir C:\temp\dist-x; node scripts\measure-startup.mjs C:\temp\dist-x
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const [dist, laps = '7'] = process.argv.slice(2);
if (!dist) throw new Error('Uso: node scripts/measure-startup.mjs <carpeta dist> [vueltas]');
const root = path.resolve(dist);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff': 'font/woff', '.ttf': 'font/ttf' };

const server = createServer((request, response) => {
  const file = path.join(root, request.url === '/' ? 'index.html' : decodeURIComponent(request.url.split('?')[0]));
  if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
const browser = await chromium.launch({ executablePath, headless: true });
const runs = [];
for (let i = 0; i < Number(laps); i++) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await context.newPage();
  const files = [];
  page.on('response', async (response) => {
    const body = await response.body().catch(() => Buffer.alloc(0));
    files.push({ name: path.basename(new URL(response.url()).pathname), bytes: body.length });
  });
  await page.goto(url);
  await page.waitForSelector('.stage canvas');
  await page.waitForLoadState('networkidle');
  const ready = await page.evaluate(() => performance.now());
  await context.close();
  runs.push({ ready, files });
}
await browser.close();
server.close();
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const last = runs[runs.length - 1].files;
const fonts = last.filter((f) => /\.(woff|ttf)$/.test(f.name));
const js = last.filter((f) => f.name.endsWith('.js'));
console.log(
  JSON.stringify(
    {
      dist,
      vueltas: runs.length,
      tiempoHastaStageMs: { mediana: Math.round(median(runs.map((r) => r.ready))), min: Math.round(Math.min(...runs.map((r) => r.ready))), max: Math.round(Math.max(...runs.map((r) => r.ready))) },
      bytesTotales: last.reduce((sum, f) => sum + f.bytes, 0),
      bytesJs: js.reduce((sum, f) => sum + f.bytes, 0),
      peticionesFuentes: fonts.length,
      bytesFuentes: fonts.reduce((sum, f) => sum + f.bytes, 0),
    },
    null,
    2,
  ),
);
