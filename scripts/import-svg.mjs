// Importa uno o varios SVG en animador por la interfaz real (File > Import SVG) y dice si el importador los acepta.
// Pensado para que un agente (o una persona) compruebe un SVG animable sin abrir el editor a mano.
//
// Uso:
//   pnpm dev --port 5280                      (en otra terminal; ANIMADOR_URL si usas otro puerto)
//   node scripts/import-svg.mjs <carpeta> <nombre> [<nombre> ...]
//
// Por cada <carpeta>/<nombre>.svg imprime las filas del árbol (Hierarchy) y los errores de consola,
// y guarda junto al SVG <nombre>.animador (el documento importado) y <nombre>-animador-editor.png (captura).
// Sale con código 1 si hay errores de consola o si ningún grupo con nombre llega al árbol.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import path from 'node:path';

const [outDir, ...names] = process.argv.slice(2);
if (!outDir || names.length === 0) {
  console.error('Uso: node scripts/import-svg.mjs <carpeta> <nombre> [<nombre> ...]');
  process.exit(2);
}
const url = process.env.ANIMADOR_URL ?? 'http://127.0.0.1:5280/';
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe']
  .filter(Boolean)
  .find((p) => existsSync(p));

const browser = await chromium.launch({ executablePath, headless: true });
let failed = false;
try {
  for (const name of names) {
    const svg = path.resolve(outDir, `${name}.svg`);
    if (!existsSync(svg)) {
      console.error(`${name}: no existe ${svg}`);
      failed = true;
      continue;
    }
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

    await page.goto(url);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForSelector('.stage canvas');

    const rowsBefore = await page.locator('.tree__row').count();
    await page.getByRole('button', { name: 'File' }).click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: /Import SVG/ }).click();
    await (await chooser).setFiles(svg);
    await page.waitForFunction((n) => document.querySelectorAll('.tree__row').length > n, rowsBefore);

    const rows = (await page.locator('.tree__row .tree__name').allTextContents()).map((r) => r.trim());
    console.log(`${name}: ${rows.length} filas | ${rows.slice(0, 20).join(' | ')}`);

    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'File' }).click();
    await page.getByRole('button', { name: /^Save(?! As)/ }).click();
    await (await download).saveAs(path.resolve(outDir, `${name}.animador`));
    await page.screenshot({ path: path.resolve(outDir, `${name}-animador-editor.png`) });

    console.log(`${name}: errores ${JSON.stringify(errors)}`);
    if (errors.length > 0 || rows.length < 2) failed = true;
    await ctx.close();
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
