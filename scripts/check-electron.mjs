// Prueba de humo de la app de escritorio (Playwright _electron.launch). Sale con código 1 si algo falla.
//   node scripts/check-electron.mjs                       contra Electron sin empaquetar (usa dist/ y dist-electron/: pnpm desktop:build)
//   node scripts/check-electron.mjs --exe <animador.exe>  contra la app empaquetada (instalada, portable o descomprimida)
//
// Comprueba: aislamiento del renderer (contextIsolation, sandbox) y origen app://animador; que el Stage pinta; crear una
// forma, guardar en un .animador temporal (y que el segundo Guardar escribe en el mismo archivo sin diálogo), abrirla de
// nuevo y abrir un .anim.json; el título con el nombre y el *; el menú nativo (atajos iguales a los del editor, Abrir
// reciente); exportar Lottie y .riv con el diálogo de guardar (mockeado) y validar el .riv con el runtime de Rive;
// la confirmación al cerrar con cambios (mockeada: Cancelar, y Guardar); el autoguardado tras una "actualización"
// (otra ruta y otra versión de la app con el mismo perfil); abrir con argumento y con una segunda instancia; Ctrl+C / Ctrl+V de keys.
// Los diálogos nativos se mockean en el proceso principal; el menú se acciona con su propio click().
import { _electron as electron, chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUNTIME_DIR = path.join(ROOT, 'node_modules', '@rive-app', 'canvas-advanced');
const exeIndex = process.argv.indexOf('--exe');
const EXE = exeIndex > 0 ? path.resolve(process.argv[exeIndex + 1]) : null;
const WORK = mkdtempSync(path.join(os.tmpdir(), 'animador-electron-'));

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitFor(what, fn, timeout = 15000) {
  const start = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error(`Tiempo agotado esperando: ${what}`);
    await sleep(100);
  }
}

/** Lanza la app (empaquetada o sin empaquetar) con un perfil propio, sin red de actualizaciones. */
async function launch({ userData, appDir = ROOT, args = [] }) {
  const started = Date.now();
  const env = { ...process.env, ANIMADOR_NO_UPDATE: '1', ANIMADOR_AUTOMATION: '1', ELECTRON_RENDERER_URL: '' };
  const app = await electron.launch(
    EXE ? { executablePath: EXE, args: [`--user-data-dir=${userData}`, ...args], env } : { args: [appDir, `--user-data-dir=${userData}`, ...args], cwd: appDir, env },
  );
  const page = await app.firstWindow();
  const problems = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => (m.type() === 'error' || /Content Security Policy/i.test(m.text())) && problems.push(`console: ${m.text()}`));
  await page.waitForSelector('.stage canvas');
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return { app, page, problems, startupMs: Date.now() - started };
}

const installDialogMocks = (app) =>
  app.evaluate(({ dialog }) => {
    globalThis.__dialogLog = [];
    globalThis.__mock = {};
    const last = (args) => args[args.length - 1];
    dialog.showSaveDialog = async (...args) => {
      globalThis.__dialogLog.push({ kind: 'save', title: last(args).title, defaultPath: last(args).defaultPath });
      const file = globalThis.__mock.save;
      return file ? { canceled: false, filePath: file } : { canceled: true };
    };
    dialog.showOpenDialog = async (...args) => {
      globalThis.__dialogLog.push({ kind: 'open', title: last(args).title });
      const files = globalThis.__mock.open;
      return files ? { canceled: false, filePaths: files } : { canceled: true, filePaths: [] };
    };
    dialog.showMessageBox = async (...args) => {
      globalThis.__dialogLog.push({ kind: 'message', message: last(args).message, buttons: last(args).buttons });
      return { response: globalThis.__mock.message ?? 2 };
    };
    dialog.showErrorBox = (title, content) => globalThis.__dialogLog.push({ kind: 'error', text: content });
  });
const setMock = (app, mock) => app.evaluate((_electron, value) => (globalThis.__mock = value), mock);
const dialogLog = (app) => app.evaluate(() => globalThis.__dialogLog);
const clearLog = (app) => app.evaluate(() => (globalThis.__dialogLog.length = 0));
const clickMenu = (app, id) =>
  app.evaluate(({ Menu }, itemId) => {
    const item = Menu.getApplicationMenu().getMenuItemById(itemId);
    if (!item) throw new Error(`No hay entrada de menú ${itemId}`);
    item.click();
  }, id);
const windowTitle = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getTitle() ?? null);

async function drawRectangle(page, offset = 0) {
  const box = await page.locator('.stage canvas').boundingBox();
  const c = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.keyboard.press('KeyR');
  await page.mouse.move(c.x - 80 + offset, c.y - 60 + offset);
  await page.mouse.down();
  await page.mouse.move(c.x + 20 + offset, c.y + 10 + offset, { steps: 6 });
  await page.mouse.move(c.x + 80 + offset, c.y + 60 + offset, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press('KeyV');
}
const rectangles = (page) => page.locator('.tree__row', { hasText: 'Rectangle' }).count();
const readProject = (file) => JSON.parse(readFileSync(file, 'utf8'));
const countShapes = (project) => project.document.artboards[0].children.length;

/** Un mismo origen app://animador entre la primera ejecución y la "actualizada". */
function relocatedCopy(version) {
  const dir = path.join(WORK, `app-${version}`);
  mkdirSync(dir, { recursive: true });
  cpSync(path.join(ROOT, 'dist'), path.join(dir, 'dist'), { recursive: true });
  cpSync(path.join(ROOT, 'dist-electron'), path.join(dir, 'dist-electron'), { recursive: true });
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ ...pkg, version }));
  symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
  return dir;
}

if (!EXE && !(existsSync(path.join(ROOT, 'dist', 'index.html')) && existsSync(path.join(ROOT, 'dist-electron', 'main.cjs')))) {
  console.error('Falta el build: ejecuta `pnpm desktop:build` (o pasa --exe <animador.exe>).');
  process.exit(1);
}

const projectFile = path.join(WORK, 'prueba.animador');
const rivFile = path.join(WORK, 'prueba.riv');
const lottieFile = path.join(WORK, 'prueba.json');
const legacyFile = path.join(ROOT, 'examples', 'boton.anim.json');
const startups = [];

// ---------------------------------------------------------------------------------------------------- 1. Sesión principal
{
  const userData = path.join(WORK, 'perfil-1');
  const { app, page, problems, startupMs } = await launch({ userData });
  startups.push(startupMs);
  try {
    await installDialogMocks(app);

    // Aislamiento y origen
    const isolation = await page.evaluate(() => ({
      origin: location.origin,
      require: typeof require,
      process: typeof process,
      api: Object.keys(window.animadorDesktop ?? {}).sort(),
      electronGlobal: typeof window.electron,
    }));
    check('el renderer carga con el origen fijo app://animador', isolation.origin === 'app://animador', isolation.origin);
    check('sin require ni process en el renderer (nodeIntegration apagado, sandbox)', isolation.require === 'undefined' && isolation.process === 'undefined');
    check('el preload expone solo window.animadorDesktop', isolation.api.includes('saveProject') && isolation.electronGlobal === 'undefined', isolation.api.join(','));
    const webPrefs = await app.evaluate(({ BrowserWindow }) => {
      const prefs = BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();
      return { contextIsolation: prefs.contextIsolation, sandbox: prefs.sandbox, nodeIntegration: prefs.nodeIntegration, webSecurity: prefs.webSecurity };
    });
    check('contextIsolation, sandbox y webSecurity activos, nodeIntegration apagado', webPrefs.contextIsolation && webPrefs.sandbox && webPrefs.webSecurity && !webPrefs.nodeIntegration, JSON.stringify(webPrefs));
    const csp = await page.evaluate(async () => (await fetch('/')).headers.get('content-security-policy'));
    check('la respuesta lleva una CSP estricta (default-src none, sin unsafe-eval ni unsafe-inline en scripts)', !!csp && csp.includes("default-src 'none'") && !/script-src[^;]*unsafe/.test(csp), csp ?? 'sin CSP');
    const blocked = await page.evaluate(async () => {
      try {
        await fetch('https://example.com/', { mode: 'no-cors' });
        return false;
      } catch {
        return true;
      }
    });
    check('la CSP corta las peticiones a la red', blocked);
    problems.length = 0; // esa petición bloqueada era a propósito

    // El Stage pinta
    const painted = await page.evaluate(() => {
      const canvas = document.querySelector('.stage canvas');
      const context = canvas.getContext('2d');
      const sample = (x, y) => Array.from(context.getImageData(Math.floor(x), Math.floor(y), 1, 1).data).join(',');
      const centre = sample(canvas.width / 2, canvas.height / 2);
      const corner = sample(2, 2);
      return { centre, corner, size: [canvas.width, canvas.height] };
    });
    check('el Stage pinta (el artboard se distingue del fondo)', painted.centre !== painted.corner && painted.size[0] > 100, JSON.stringify(painted));
    // Cuentagotas (F75): EyeDropper existe y abre con la configuración actual (permisos negados, sandbox). La llamada
    // va con gesto de usuario (executeJavaScript con userGesture) y se aborta por señal: debe acabar en AbortError,
    // no en NotAllowedError ni SecurityError.
    const eyedropper = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(
        `(async () => {
          if (typeof window.EyeDropper !== 'function') return 'sin EyeDropper';
          const controller = new AbortController();
          const opening = new window.EyeDropper().open({ signal: controller.signal });
          setTimeout(() => controller.abort(), 300);
          try { await opening; return 'abrió y devolvió un color'; } catch (error) { return error.name; }
        })()`,
        true,
      ),
    );
    check('EyeDropper está disponible en Electron y abre (se aborta por señal)', eyedropper === 'AbortError', eyedropper);

    check('título inicial "Sin título - animador"', (await page.title()) === 'Sin título - animador' && (await windowTitle(app)) === 'Sin título - animador', await page.title());

    // Menú nativo
    const menu = await app.evaluate(({ Menu }) => {
      const top = Menu.getApplicationMenu().items.map((i) => i.label);
      const items = [];
      const walk = (menuItems) => menuItems.forEach((i) => { if (i.accelerator) items.push({ id: i.id, accelerator: i.accelerator, label: i.label }); if (i.submenu) walk(i.submenu.items); });
      walk(Menu.getApplicationMenu().items);
      return { top, items };
    });
    const menuTop = process.platform === 'darwin' ? menu.top.slice(1, 5) : menu.top;
    check('menú nativo con File, Edit, View y Help', JSON.stringify(menuTop) === JSON.stringify(['File', 'Edit', 'View', 'Help']), menu.top.join(', '));
    const accel = Object.fromEntries(menu.items.map((i) => [i.id, i.accelerator]));
    check('atajos del menú: Ctrl+S, Ctrl+Shift+S, Ctrl+O, Ctrl+Z, Ctrl+Shift+Z, Ctrl+D, Ctrl+G', accel['cmd:save'] === 'CommandOrControl+S' && accel['cmd:saveAs'] === 'CommandOrControl+Shift+S' && accel['cmd:open'] === 'CommandOrControl+O' && accel['cmd:undo'] === 'CommandOrControl+Z' && accel['cmd:redo'] === 'CommandOrControl+Shift+Z' && accel['cmd:duplicate'] === 'CommandOrControl+D' && accel['cmd:group'] === 'CommandOrControl+G', JSON.stringify(accel));
    check('en la ventana no hay menú File duplicado (el de la barra del editor se oculta)', (await page.getByRole('button', { name: /^File$/ }).count()) === 0);

    // Crear una forma: el documento pasa a tener cambios sin guardar
    await drawRectangle(page);
    check('R + arrastrar crea un rectángulo', (await waitFor('rectángulo', () => rectangles(page))) === 1);
    await waitFor('título con *', async () => (await windowTitle(app)) === '*Sin título - animador');
    check('con cambios el título lleva * delante', (await windowTitle(app)) === '*Sin título - animador', String(await windowTitle(app)));

    // Guardar: abre el diálogo la primera vez y escribe en el mismo archivo la segunda
    await setMock(app, { save: projectFile });
    await clickMenu(app, 'cmd:save');
    await waitFor('archivo guardado', () => existsSync(projectFile));
    const firstSave = readProject(projectFile);
    check('Guardar escribe un .animador con format animador y la forma', firstSave.format === 'animador' && countShapes(firstSave) === 1, `${countShapes(firstSave)} formas`);
    await waitFor('título con el nombre', async () => (await windowTitle(app)) === 'prueba.animador - animador');
    check('el título pasa a "prueba.animador - animador" sin *', (await windowTitle(app)) === 'prueba.animador - animador', String(await windowTitle(app)));
    const logAfterFirst = await dialogLog(app);
    check('el primer Guardar abrió el diálogo de guardar una vez, con extensión .animador sugerida', logAfterFirst.filter((d) => d.kind === 'save').length === 1 && /\.animador$/.test(logAfterFirst.find((d) => d.kind === 'save').defaultPath), JSON.stringify(logAfterFirst));

    await drawRectangle(page, 30);
    await waitFor('2 rectángulos', async () => (await rectangles(page)) === 2);
    await waitFor('título con *', async () => (await windowTitle(app)) === '*prueba.animador - animador');
    await setMock(app, {});
    await clickMenu(app, 'cmd:save');
    await waitFor('segundo guardado', () => countShapes(readProject(projectFile)) === 2);
    const logAfterSecond = await dialogLog(app);
    check('el segundo Guardar escribe en el mismo archivo sin abrir otro diálogo', logAfterSecond.filter((d) => d.kind === 'save').length === 1 && countShapes(readProject(projectFile)) === 2);
    await waitFor('sin * tras guardar', async () => (await windowTitle(app)) === 'prueba.animador - animador');

    // Guardar como: diálogo siempre
    const otherFile = path.join(WORK, 'otra.animador');
    await setMock(app, { save: otherFile });
    await clickMenu(app, 'cmd:saveAs');
    await waitFor('guardar como', () => existsSync(otherFile));
    check('Guardar como abre el diálogo aunque el archivo ya tenga nombre', (await dialogLog(app)).filter((d) => d.kind === 'save').length === 2);
    await setMock(app, { save: projectFile });
    await clickMenu(app, 'cmd:saveAs');
    await waitFor('volver a prueba.animador', async () => (await windowTitle(app)) === 'prueba.animador - animador');

    // Nuevo + Abrir (.animador) y Abrir un .anim.json
    await clickMenu(app, 'cmd:new');
    await waitFor('documento nuevo', async () => (await rectangles(page)) === 0 && (await windowTitle(app)) === 'Sin título - animador');
    check('New sobre un documento guardado no pregunta y deja un documento sin título', (await dialogLog(app)).filter((d) => d.kind === 'message').length === 0);
    await setMock(app, { open: [projectFile] });
    await clickMenu(app, 'cmd:open');
    await waitFor('abrir', async () => (await rectangles(page)) === 2);
    check('Abrir carga el .animador guardado (2 rectángulos) y pone su nombre en el título', (await rectangles(page)) === 2 && (await windowTitle(app)) === 'prueba.animador - animador', String(await windowTitle(app)));
    await setMock(app, { open: [legacyFile] });
    await clickMenu(app, 'cmd:open');
    await waitFor('abrir .anim.json', async () => (await windowTitle(app)) === 'boton.anim.json - animador');
    check('Abrir también abre un .anim.json (mismo formato)', (await windowTitle(app)) === 'boton.anim.json - animador');
    await setMock(app, { open: [projectFile] });
    await clickMenu(app, 'cmd:open');
    await waitFor('de vuelta', async () => (await windowTitle(app)) === 'prueba.animador - animador');

    // Abrir reciente
    const recents = await app.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('recent').submenu.items.map((i) => i.sublabel || i.label));
    check('File > Open Recent lista los proyectos abiertos y guardados', recents.includes(projectFile) && recents.includes(legacyFile) && recents.includes(otherFile), recents.join(' | '));
    check('la lista de recientes se guarda en userData', existsSync(path.join(userData, 'recent.json')) && JSON.parse(readFileSync(path.join(userData, 'recent.json'), 'utf8')).includes(projectFile));

    // About
    await clickMenu(app, 'cmd:about');
    const about = await page.locator('.dialog').innerText();
    check('Help > About muestra versión, licencia MIT y el aviso de Rive', /animador\s+\d+\.\d+\.\d+/.test(about) && /MIT/.test(about) && /no afiliado ni respaldado por Rive, Inc\./.test(about) && /Avisos de terceros/.test(about), about.replace(/\s+/g, ' ').slice(0, 160));
    await page.locator('.dialog__close').click();

    // Test Lottie (lottie-web bajo la CSP)
    await clickMenu(app, 'cmd:testLottie');
    await page.waitForSelector('.dialog');
    await sleep(600);
    await page.locator('.dialog__close').click();

    // Exports con el diálogo de guardar
    await clearLog(app);
    await setMock(app, { save: lottieFile });
    await clickMenu(app, 'cmd:exportLottie');
    await waitFor('Lottie exportado', () => existsSync(lottieFile));
    const lottie = JSON.parse(readFileSync(lottieFile, 'utf8'));
    check('Export Lottie abre el diálogo de guardar del sistema y escribe un Lottie válido', (await dialogLog(app)).some((d) => d.kind === 'save') && Array.isArray(lottie.layers) && lottie.layers.length >= 2 && lottie.w > 0, `${lottie.layers?.length} capas`);
    await setMock(app, { save: rivFile });
    await clickMenu(app, 'cmd:exportRiv');
    await waitFor('.riv exportado', () => existsSync(rivFile));
    const rivBytes = readFileSync(rivFile);
    check('Export .riv abre el diálogo de guardar y escribe un .riv (cabecera RIVE)', rivBytes.subarray(0, 4).toString('ascii') === 'RIVE', `${rivBytes.length} bytes`);
    await setMock(app, {});
    await clickMenu(app, 'cmd:exportRiv');
    await sleep(500);
    check('cancelar el diálogo de un export no escribe ni avisa de error', (await page.locator('.notice--error, .toast--error').count()) === 0);

    // Cerrar con cambios: Cancelar se queda, Guardar guarda y cierra
    await drawRectangle(page, -40);
    await waitFor('3 rectángulos', async () => (await rectangles(page)) === 3);
    await waitFor('título con *', async () => (await windowTitle(app)) === '*prueba.animador - animador');
    await clearLog(app);
    await setMock(app, { message: 2 });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await waitFor('diálogo de cierre', async () => (await dialogLog(app)).some((d) => d.kind === 'message'));
    const closeDialog = (await dialogLog(app)).find((d) => d.kind === 'message');
    check('cerrar con cambios sin guardar muestra la confirmación nativa (Guardar / No guardar / Cancelar)', closeDialog.message === 'Hay cambios sin guardar' && closeDialog.buttons.join('|') === 'Guardar|No guardar|Cancelar', JSON.stringify(closeDialog));
    await sleep(300);
    check('Cancelar deja la ventana abierta con sus cambios', (await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)) === 1 && (await rectangles(page)) === 3);

    await setMock(app, { message: 0 });
    const closed = new Promise((resolve) => app.once('close', resolve));
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await Promise.race([closed, sleep(15000)]);
    check('Guardar en la confirmación escribe el mismo archivo y cierra la app', countShapes(readProject(projectFile)) === 3);
    check('el renderer no dio errores ni violaciones de la CSP', problems.length === 0, problems.slice(0, 3).join(' | '));
  } finally {
    await app.close().catch(() => undefined);
  }
}

// ----------------------------------------------------------------------- 2. Autoguardado tras actualizar + argumentos
{
  const userData = path.join(WORK, 'perfil-2');
  const first = await launch({ userData });
  startups.push(first.startupMs);
  try {
    await installDialogMocks(first.app);
    await drawRectangle(first.page);
    check('perfil nuevo: se dibuja una forma sin guardar', (await waitFor('rect', () => rectangles(first.page))) === 1);
    await sleep(2500);
    await setMock(first.app, { message: 1 });
    const closed = new Promise((resolve) => first.app.once('close', resolve));
    await first.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await Promise.race([closed, sleep(15000)]);
  } finally {
    await first.app.close().catch(() => undefined);
  }

  const appDir = EXE ? undefined : relocatedCopy('9.9.9');
  const second = await launch({ userData, appDir });
  startups.push(second.startupMs);
  try {
    const where = EXE ? 'la misma instalación' : `otra ruta (${path.basename(appDir)}) y versión 9.9.9`;
    const version = await second.app.evaluate(({ app }) => app.getVersion());
    check(`tras cerrar y abrir ${where} la copia autoguardada sigue ahí`, (await waitFor('rect restaurado', () => rectangles(second.page))) === 1, `versión ${version}`);
    check('el origen sigue siendo app://animador', (await second.page.evaluate(() => location.origin)) === 'app://animador');
  } finally {
    await second.app.close().catch(() => undefined);
  }
}

{
  // Abrir con argumento de línea de comandos (doble clic en Windows y Linux) y con una segunda instancia
  const userData = path.join(WORK, 'perfil-3');
  const { app, page, startupMs } = await launch({ userData, args: [projectFile] });
  startups.push(startupMs);
  try {
    await waitFor('proyecto del argumento', async () => (await windowTitle(app)) === 'prueba.animador - animador');
    check('arrancar con un .animador como argumento lo abre', (await rectangles(page)) === 3, `${await rectangles(page)} rectángulos`);

    const second = spawn(EXE ?? createRequire(import.meta.url)('electron'), [...(EXE ? [] : [ROOT]), `--user-data-dir=${userData}`, legacyFile], { env: { ...process.env, ANIMADOR_NO_UPDATE: '1', ANIMADOR_AUTOMATION: '1', ELECTRON_RENDERER_URL: '' }, stdio: 'ignore' });
    const exitCode = await new Promise((resolve) => {
      second.on('exit', resolve);
      setTimeout(() => resolve('sigue vivo'), 20000);
    });
    if (exitCode === 'sigue vivo') second.kill();
    check('una segunda instancia sale enseguida (requestSingleInstanceLock)', exitCode !== 'sigue vivo', `código ${exitCode}`);
    await waitFor('archivo de la segunda instancia', async () => (await windowTitle(app)) === 'boton.anim.json - animador');
    check('y entrega su archivo a la ventana que ya está abierta', (await windowTitle(app)) === 'boton.anim.json - animador');
    check('sigue habiendo una sola ventana', (await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)) === 1);
  } finally {
    await app.close().catch(() => undefined);
  }
}

// ------------------------------------------------------------------ 3. El .riv exportado, con el runtime oficial de Rive
{
  const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const files = {
      '/': { body: '<!doctype html><canvas id="c"></canvas>', type: 'text/html' },
      '/canvas_advanced.mjs': { body: readFileSync(path.join(RUNTIME_DIR, 'canvas_advanced.mjs')), type: 'text/javascript' },
      '/rive.wasm': { body: readFileSync(path.join(RUNTIME_DIR, 'rive.wasm')), type: 'application/wasm' },
      '/prueba.riv': { body: readFileSync(rivFile), type: 'application/octet-stream' },
    };
    await page.route('http://riv.local/**', (route) => {
      const file = files[new URL(route.request().url()).pathname];
      return file ? route.fulfill({ status: 200, contentType: file.type, body: file.body }) : route.fulfill({ status: 404, body: '' });
    });
    await page.goto('http://riv.local/');
    const saved = readProject(projectFile).document.artboards[0];
    const fill = saved.children[0].paints.find((p) => p.kind === 'fill').paint.color;
    const expected = [fill[0], fill[1], fill[2]].map((v) => Math.round(v * 255));
    const result = await page.evaluate(async ({ width, height }) => {
      const { default: RiveCanvas } = await import('/canvas_advanced.mjs');
      const rive = await RiveCanvas({ locateFile: () => '/rive.wasm' });
      const file = await rive.load(new Uint8Array(await (await fetch('/prueba.riv')).arrayBuffer()));
      if (!file) return { loaded: false };
      const artboard = file.artboardByIndex(0);
      const canvas = document.getElementById('c');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      const renderer = rive.makeRenderer(canvas, false);
      artboard.advance(0);
      renderer.clear();
      renderer.save();
      renderer.align(rive.Fit.none, rive.Alignment.topLeft, { minX: 0, minY: 0, maxX: width, maxY: height }, artboard.bounds);
      artboard.draw(renderer);
      renderer.restore();
      renderer.flush();
      rive.resolveAnimationFrame();
      return { loaded: true, count: file.artboardCount(), size: [artboard.width, artboard.height], pixels: [...context.getImageData(0, 0, width, height).data] };
    }, { width: saved.width, height: saved.height });
    let matching = 0;
    for (let i = 0; i < (result.pixels?.length ?? 0); i += 4) if (expected.every((v, k) => Math.abs(v - result.pixels[i + k]) <= 2) && result.pixels[i + 3] === 255) matching++;
    check('el runtime de Rive carga el .riv exportado desde el escritorio', result.loaded && result.count === 1 && result.size[0] === saved.width && result.size[1] === saved.height, JSON.stringify({ count: result.count, size: result.size }));
    check('y pinta las formas con su color de relleno (más de 1000 píxeles de ese color)', matching > 1000, `color ${expected}, ${matching} píxeles, centro ${[...result.pixels.slice((Math.round(saved.height / 2) * saved.width + Math.round(saved.width / 2)) * 4, (Math.round(saved.height / 2) * saved.width + Math.round(saved.width / 2)) * 4 + 4)]}`);
    check('sin errores en la página del runtime', errors.length === 0, errors.join(' | '));
  } finally {
    await browser.close();
  }
}

// ------------------------------------------- 4. Copiar y pegar keys: el menú nativo (roles copy y paste) no se come el atajo
{
  const { app, page, problems } = await launch({ userData: path.join(WORK, 'perfil-keys') });
  try {
    await drawRectangle(page);
    await waitFor('rectángulo', () => rectangles(page));
    await page.keyboard.press('Tab');
    const addTimeline = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
    if (await addTimeline.count()) await addTimeline.click();
    await page.locator('.tree__row:not(.tree__row--artboard)').first().click();
    const current = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
    const setFrame = async (frame) => {
      await current.fill(String(frame));
      await current.press('Enter');
    };
    const positionX = page
      .locator('.inspector .field-row', { has: page.locator('.field-row__label', { hasText: /^Position$/ }) })
      .locator('.number-field', { has: page.locator('span:text-is("X")') })
      .locator('input');
    for (const [frame, x] of [[10, 300], [20, 400]]) {
      await setFrame(frame);
      await positionX.fill(String(x));
      await positionX.press('Enter');
    }
    const frames = async () =>
      (await page.locator('.timeline__row').nth(1).locator('.keyframe').evaluateAll((els) => els.map((e) => Number(/Frame (\d+)/.exec(e.title)[1])))).sort((a, b) => a - b).join();
    check('preparación: la pista X tiene keys en 10 y 20', (await frames()) === '10,20', await frames());
    await page.locator('.timeline__row').nth(1).locator('.keyframe').first().click();
    await page.locator('.timeline__row').nth(1).locator('.keyframe').nth(1).click({ modifiers: ['Shift'] });
    check('hay 2 keys seleccionadas', (await page.locator('.keyframe--selected:not(.keyframe--summary)').count()) === 2);
    await page.keyboard.press('Control+KeyC');
    await setFrame(40);
    await page.keyboard.press('Control+KeyV');
    await waitFor('keys pegadas', async () => (await frames()) === '10,20,40,50');
    check('en la app de escritorio Ctrl+C / Ctrl+V (roles del menú nativo) copian y pegan keys en el playhead', (await frames()) === '10,20,40,50', await frames());
    await page.keyboard.press('Control+KeyZ');
    check('y Ctrl+Z deshace el pegado entero', (await waitFor('deshecho', async () => (await frames()) === '10,20' && '10,20')) === '10,20');
    check('el renderer no dio errores ni violaciones de la CSP', problems.length === 0, problems.slice(0, 3).join(' | '));
  } finally {
    await app.close().catch(() => undefined);
  }
}

// ------------------------------- 5. Cuentagotas con lupa (F77): capturePage devuelve los píxeles de la ventana y la lupa los usa
{
  const { app, page, problems } = await launch({ userData: path.join(WORK, 'perfil-cuentagotas') });
  try {
    const S_HEX = '#12AB34';
    const fillSwatch = () => page.locator('.inspector section', { has: page.locator('h3', { hasText: /^Fill$/ }) }).locator('.swatch').first();
    const fillHex = () => page.locator('.inspector section', { has: page.locator('h3', { hasText: /^Fill$/ }) }).locator('.color-field__hex').first().textContent();
    const box = await page.locator('.stage canvas').boundingBox();
    const c = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
    // Un punto de S sin gizmos encima (los flechas del gizmo de traslación salen hacia arriba y a la derecha del centro).
    const sPoint = { x: c.x - 50, y: c.y + 30 };

    await drawRectangle(page);
    await waitFor('rectángulo S', () => rectangles(page));
    await fillSwatch().click();
    await page.locator('.cp__hex').fill(S_HEX);
    await page.locator('.cp__hex').press('Enter');
    await page.keyboard.press('Escape');
    await waitFor('color de S aplicado', async () => (await fillHex()) === S_HEX && S_HEX);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

    // La captura: el PNG de la ventana, en píxeles físicos, con el color de S donde está S.
    const capture = await page.evaluate(async ([x, y]) => {
      const result = await window.animadorDesktop.captureWindow();
      const bitmap = await createImageBitmap(new Blob([result.png], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      const scale = bitmap.width / window.innerWidth;
      const [r, g, b, a] = ctx.getImageData(Math.floor(x * scale), Math.floor(y * scale), 1, 1).data;
      return { size: [bitmap.width, bitmap.height], declared: [result.width, result.height], inner: [window.innerWidth, window.innerHeight], dpr: window.devicePixelRatio, pixel: [r, g, b, a] };
    }, [sPoint.x, sPoint.y]);
    check('capturePage devuelve el PNG de la ventana con el tamaño declarado', capture.size.join() === capture.declared.join(), JSON.stringify(capture.size));
    check('y su escala es la de la ventana (píxeles físicos = CSS x DPR)', Math.abs(capture.size[0] - capture.inner[0] * capture.dpr) <= 1 && Math.abs(capture.size[1] - capture.inner[1] * capture.dpr) <= 1, `${capture.size} / ${capture.inner} x ${capture.dpr}`);
    check('y el píxel donde está la forma S tiene su color (18,171,52)', capture.pixel.join() === '18,171,52,255', capture.pixel.join());
    check('el preload expone captureWindow sin ningún parámetro (solo la propia ventana)', await page.evaluate(() => window.animadorDesktop.captureWindow.length === 0));

    // La lupa en la ventana real: segunda forma T cuyo relleno se coge de S.
    await drawRectangle(page, 150);
    await page.locator('.tree__row--selected:not(.tree__row--artboard)').first().waitFor();
    await fillSwatch().click();
    const dropper = page.locator('.cp button[aria-label="Eyedropper"]');
    const loupe = page.locator('[data-testid="color-loupe"]');
    const loupeHex = page.locator('[data-testid="color-loupe-hex"]');
    check('en Electron no hay botón de cuentagotas del navegador (su lupa nativa no sale)', (await page.locator('.cp button[aria-label="Screen eyedropper"]').count()) === 0);
    await dropper.click();
    await loupe.waitFor();
    await page.mouse.move(sPoint.x - 30, sPoint.y - 10);
    await page.mouse.move(sPoint.x, sPoint.y, { steps: 5 });
    await waitFor('HEX de la lupa', async () => (await loupeHex.textContent()) === S_HEX);
    check('la lupa de Electron muestra el HEX del píxel bajo el ratón', (await loupeHex.textContent()) === S_HEX, await loupeHex.textContent());
    check('el popover sigue abierto durante la selección', (await page.locator('.cp').count()) === 1);
    await page.screenshot({ path: path.join(ROOT, 'evidence', 'cuentagotas-electron-lupa.png') });
    await page.keyboard.press('Escape');
    await loupe.waitFor({ state: 'detached' });
    check('Esc cancela la lupa sin cerrar el popover ni cambiar el color', (await page.locator('.cp').count()) === 1 && (await fillHex()) !== S_HEX, await fillHex());
    await dropper.click();
    await loupe.waitFor();
    await page.mouse.move(sPoint.x, sPoint.y, { steps: 5 });
    await waitFor('HEX de la lupa', async () => (await loupeHex.textContent()) === S_HEX);
    await page.mouse.click(sPoint.x, sPoint.y);
    await loupe.waitFor({ state: 'detached' });
    check('el clic aplica el color a T', (await waitFor('color aplicado', async () => (await fillHex()) === S_HEX && S_HEX)) === S_HEX, await fillHex());
    await page.keyboard.press('Escape');

    // Artboard translúcido: sobre el Stage la lupa da el color del documento sobre blanco (render limpio), no el de la captura,
    // que lleva el tablero de cuadros. #3060C0 al 50 % sobre blanco es #97AFDF en cualquier celda; sin fondo, el blanco.
    await page.locator('.tree__row--artboard').first().click();
    await page.locator('.inspector .field-row', { hasText: 'Background' }).locator('.swatch').click();
    await page.locator('.cp__hex').fill('#3060C0');
    await page.locator('.cp__hex').press('Enter');
    await page.locator('.cp__fields .number-field input').last().fill('50');
    await page.locator('.cp__fields .number-field input').last().press('Enter');
    await page.keyboard.press('Escape');
    await page.locator('.tree__row:not(.tree__row--artboard)').first().click();
    await page.locator('.inspector:not([data-multi])').waitFor();
    const emptyPoint = (dx) => ({ x: c.x + 60 + dx, y: c.y - 200 });
    const sampleRow = async (expected) => {
      const seen = [];
      for (const dx of [0, 7, 13, 21, 28, 34, 41]) {
        await page.mouse.move(emptyPoint(dx).x, emptyPoint(dx).y);
        await sleep(150);
        seen.push(await loupeHex.textContent());
      }
      return seen;
    };
    await fillSwatch().click();
    await dropper.click();
    await loupe.waitFor();
    const translucentSeen = await sampleRow('#97AFDF');
    check('artboard translúcido (#3060C0 al 50 %): la misma lupa en todas las celdas del tablero, como en Chrome', translucentSeen.every((hex) => hex === '#97AFDF'), translucentSeen.join(' '));
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.locator('.tree__row--artboard').first().click();
    await page.getByRole('button', { name: 'Quitar el fondo' }).click();
    await page.locator('.tree__row:not(.tree__row--artboard)').first().click();
    await page.locator('.inspector:not([data-multi])').waitFor();
    await fillSwatch().click();
    await dropper.click();
    await loupe.waitFor();
    const removedSeen = await sampleRow('#FFFFFF');
    check('sin fondo en el artboard: blanco en todas las celdas, como en Chrome', removedSeen.every((hex) => hex === '#FFFFFF'), removedSeen.join(' '));
    // Fuera del Stage (el panel de la derecha) manda la captura de la ventana: ahí hay color.
    await page.mouse.move(10, 10);
    await sleep(150);
    check('fuera del Stage la lupa sigue dando el color de la captura de la ventana', /^#[0-9A-F]{6}$/.test(await loupeHex.textContent()), await loupeHex.textContent());
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    // Si la captura llega vacía hay un aviso con el motivo: no puede quedarse en silencio.
    await app.evaluate(({ BrowserWindow, nativeImage }) => {
      BrowserWindow.getAllWindows()[0].webContents.capturePage = async () => nativeImage.createEmpty();
    });
    await fillSwatch().click();
    await dropper.click();
    const toast = page.locator('.toast--error');
    await toast.waitFor();
    check('si capturePage llega vacío no se abre la lupa y se avisa con el motivo', (await loupe.count()) === 0 && /Cuentagotas: la captura de la ventana llegó vacía/.test(await toast.textContent()), await toast.textContent());
    check('el renderer no dio errores ni violaciones de la CSP', problems.length === 0, problems.slice(0, 3).join(' | '));
  } finally {
    await app.close().catch(() => undefined);
  }
}

console.log(`arranque (lanzar hasta Stage pintado): ${startups.map((ms) => `${ms} ms`).join(', ')}`);
rmSync(WORK, { recursive: true, force: true });
if (failed) {
  console.log(`\n${failed} comprobaciones fallaron`);
  process.exit(1);
}
console.log('\nTodo bien');
