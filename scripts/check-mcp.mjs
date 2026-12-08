// Comprobación del servidor MCP de animador de punta a punta, con el servidor REAL por stdio (mcp/launch.mjs):
// importa un SVG con pivotes, pone keys, pinta PNG en Chrome sin ventana y comprueba los píxeles (opacos dentro de la caja
// de cada pieza; sin la pieza cuando su opacidad es 0), exporta Lottie y .riv y abre el .animador en el editor real
// sin errores de consola. Sale con código 1 si algo falla.
// Uso: pnpm dev (en otra terminal; ANIMADOR_URL si no es http://127.0.0.1:5280/) y después pnpm check:mcp
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { chromium } from 'playwright-core';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDITOR_URL = process.env.ANIMADOR_URL ?? 'http://127.0.0.1:5280/';
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
const work = mkdtempSync(path.join(os.tmpdir(), 'animador-check-mcp-'));
const evidence = path.join(ROOT, 'evidence');
mkdirSync(evidence, { recursive: true });
copyFileSync(path.join(ROOT, 'mcp', 'testing', 'robot.svg'), path.join(work, 'robot.svg'));

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const transport = new StdioClientTransport({ command: process.execPath, args: [path.join(ROOT, 'mcp', 'launch.mjs')], env: { ...process.env, ANIMADOR_MCP_ROOTS: work }, stderr: 'inherit' });
const client = new Client({ name: 'check-mcp', version: '0' });
const call = async (name, args = {}) => {
  const result = await client.callTool({ name, arguments: args });
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  if (result.isError) throw new Error(`${name}: ${text}`);
  return { data: JSON.parse(text), image: result.content.find((c) => c.type === 'image') };
};

const browser = await chromium.launch({ executablePath, headless: true });
try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  check('el servidor expone las 11 herramientas', tools.length === 11, tools.map((t) => t.name).join(', '));

  // ---- 1. SVG con pivotes ----
  const { data: created } = await call('doc_new', { width: 200, height: 200, transparent: true });
  const doc = created.doc;
  const { data: imported } = await call('svg_import', { doc, path: path.join(work, 'robot.svg') });
  const piece = (name, pieces = imported.pieces) => pieces.find((p) => p.name === name);
  check('svg_import: pivotes de los comentarios (arm 120,110; head 100,95)', JSON.stringify(piece('arm').pivot) === '[120,110]' && JSON.stringify(piece('head').pivot) === '[100,95]', JSON.stringify([piece('arm').pivot, piece('head').pivot]));
  check('svg_import: la caja del brazo no se mueve con el pivote', JSON.stringify(piece('arm').bbox) === '[120,105,170,115]', JSON.stringify(piece('arm').bbox));

  // ---- 2. keys ----
  await call('animation_create', { doc, name: 'saludo', fps: 30, duration_frames: 30, loop: 'oneShot' });
  await call('keyframe_set', { doc, animation: 'saludo', node: 'arm', property: 'rotation', frame: 0, value: 0 });
  await call('keyframe_set', { doc, animation: 'saludo', node: 'arm', property: 'rotation', frame: 30, value: 90, interpolation: { type: 'cubic' } });
  await call('keyframe_set', { doc, animation: 'saludo', node: 'head', property: 'opacity', frame: 0, value: 1 });
  await call('keyframe_set', { doc, animation: 'saludo', node: 'head', property: 'opacity', frame: 30, value: 0 });
  const { data: end } = await call('state_at', { doc, animation: 'saludo', frame: 30, nodes: ['arm', 'head'] });
  check('state_at al final: brazo a 90 grados y cabeza a opacidad 0', end.nodes.find((n) => n.name === 'arm').values.rotation === 90 && end.nodes.find((n) => n.name === 'head').values.opacity === 0);

  // ---- 3. pintar y mirar píxeles ----
  const page = await browser.newPage();
  const frameAt = async (frame) => {
    const { image } = await call('render_frame', { doc, animation: 'saludo', frame, out: path.join(work, `frame-${frame}.png`) });
    copyFileSync(path.join(work, `frame-${frame}.png`), path.join(evidence, `mcp-frame-${frame}.png`));
    return image?.data;
  };
  const pixel = async (base64, [x, y]) =>
    page.evaluate(
      async ([data, px, py]) => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.drawImage(bitmap, 0, 0);
        return [...context.getImageData(Math.round(px), Math.round(py), 1, 1).data];
      },
      [base64, x, y],
    );
  const center = (bbox) => [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2];
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 12);
  const COLORS = { body: [51, 102, 204, 255], arm: [204, 51, 51, 255], head: [242, 201, 76, 255] };

  const first = await frameAt(0);
  const tree0 = (await call('tree_get', { doc, animation: 'saludo', frame: 0 })).data.nodes;
  for (const name of ['body', 'arm', 'head']) {
    const rgba = await pixel(first, center(tree0.find((n) => n.name === name).bbox));
    check(`fotograma 0: píxel opaco del color de ${name} dentro de su caja`, near(rgba, COLORS[name]), rgba.join(','));
  }
  const corner = await pixel(first, [4, 4]);
  check('fotograma 0: fuera de las piezas el fondo es transparente', corner[3] === 0, corner.join(','));

  const last = await frameAt(30);
  const tree30 = (await call('tree_get', { doc, animation: 'saludo', frame: 30 })).data.nodes;
  const armNow = await pixel(last, center(tree30.find((n) => n.name === 'arm').bbox));
  check('fotograma 30: el brazo girado está dentro de su nueva caja', near(armNow, COLORS.arm), armNow.join(','));
  const armBefore = await pixel(last, center(tree0.find((n) => n.name === 'arm').bbox));
  check('fotograma 30: donde estaba el brazo ya no hay nada', armBefore[3] === 0, armBefore.join(','));
  const headGone = await pixel(last, center(tree0.find((n) => n.name === 'head').bbox));
  check('fotograma 30: sin la cabeza (opacidad 0) su caja está vacía', headGone[3] === 0, headGone.join(','));
  const bodyStill = await pixel(last, center(tree0.find((n) => n.name === 'body').bbox));
  check('fotograma 30: el cuerpo sigue donde estaba', near(bodyStill, COLORS.body), bodyStill.join(','));

  // ---- 4. exportaciones ----
  const { data: lottie } = await call('export_lottie', { doc, animation: 'saludo', path: path.join(work, 'robot.lottie.json') });
  const lottieJson = JSON.parse(readFileSync(path.join(work, 'robot.lottie.json'), 'utf8'));
  check('export_lottie: JSON con capas, 30 fps y sin avisos', lottieJson.layers.length > 0 && lottieJson.fr === 30 && lottie.warnings.length === 0, `${lottieJson.layers.length} capas`);
  const { data: riv } = await call('export_riv', { doc, path: path.join(work, 'robot.riv') });
  const rivBytes = readFileSync(path.join(work, 'robot.riv'));
  check('export_riv: archivo con la cabecera RIVE', rivBytes.subarray(0, 4).toString('latin1') === 'RIVE' && rivBytes.length === riv.bytes, `${rivBytes.length} bytes`);

  // ---- 5. el .animador en el editor real ----
  const { data: saved } = await call('doc_save', { doc, path: path.join(work, 'robot.animador') });
  const editor = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errors = [];
  editor.on('pageerror', (e) => errors.push(e.message));
  editor.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await editor.goto(EDITOR_URL);
  await editor.evaluate(() => localStorage.clear());
  await editor.reload();
  await editor.waitForSelector('.stage canvas');
  await editor.getByRole('button', { name: 'File' }).click();
  const chooser = editor.waitForEvent('filechooser');
  await editor.getByRole('button', { name: /^Open/ }).click();
  await (await chooser).setFiles(saved.path);
  await editor.getByText('abierto').first().waitFor();
  const rows = (await editor.locator('.tree__row .tree__name').allTextContents()).map((r) => r.trim());
  check('el editor abre el .animador con las piezas del SVG', ['body', 'arm', 'head'].every((n) => rows.includes(n)), rows.join(' | '));
  await editor.screenshot({ path: path.join(evidence, 'mcp-editor.png') });
  check('el editor abre el .animador sin errores de consola', errors.length === 0, JSON.stringify(errors));
} catch (error) {
  failed++;
  console.log(`FALLO  ${error instanceof Error ? error.stack : error}`);
} finally {
  await client.close().catch(() => {});
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}
console.log(failed === 0 ? 'check-mcp: todo en orden' : `check-mcp: ${failed} comprobación(es) fallida(s)`);
process.exit(failed === 0 ? 0 : 1);
