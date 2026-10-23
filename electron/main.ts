// Proceso principal de la app de escritorio. Carga el build con app://animador/, expone al renderer lo mínimo
// (diálogos y disco) por el preload, y se encarga de lo que solo puede hacer el sistema: menú, ventana única,
// abrir archivos con doble clic, confirmar el cierre y las actualizaciones.
import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session, shell, type IpcMainInvokeEvent, type OpenDialogOptions } from 'electron';
import { autoUpdater } from 'electron-updater';
import { readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { APP_REPOSITORY_URL } from '../src/appInfo';
import type { DesktopCommand, DesktopFile, DesktopSaved, FileFilter, PickedBytes, WindowCapture } from '../src/platform/desktopApi';
import { APP_ORIGIN, APP_SCHEME, APP_URL, CONTENT_SECURITY_POLICY, mimeFor, resolveAppFile } from './appProtocol';
import { automaticResponse, isAutomation } from './automation';
import { buildMenu } from './menu';
import { isProjectPath, projectPathFromArgv } from './openArgs';
import { RecentFiles } from './recent';
import { updateMode } from './updater';

const CHANNEL = {
  command: 'animador:command',
  openFile: 'animador:open-file',
} as const;

// El esquema se registra antes de `ready`: sin esto no cuenta como origen seguro y IndexedDB no persiste.
protocol.registerSchemesAsPrivileged([{ scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

const devUrl = (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) || undefined;

if (isAutomation(process.env)) {
  dialog.showMessageBox = (async (...args: unknown[]) => {
    const options = args[args.length - 1] as Electron.MessageBoxOptions;
    return { response: automaticResponse(options), checkboxChecked: false };
  }) as typeof dialog.showMessageBox;
}
const distRoot = path.join(app.getAppPath(), 'dist');

let mainWindow: BrowserWindow | null = null;
let recent: RecentFiles;
let rendererReady = false;
let pendingOpen: DesktopFile | null = null;
let documentDirty = false;
let documentPath: string | null = null;
let allowClose = false;
let askingToClose = false;
/** Rutas que el usuario eligió con un diálogo (o que llegaron como archivo a abrir): las únicas donde el renderer puede guardar. */
const approvedPaths = new Set<string>();

// ---- una sola instancia ----
const gotLock = app.requestSingleInstanceLock();
/** Un archivo que macOS entregó antes de que la app estuviera lista. */
let earlyOpen: string | null = null;
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv, cwd) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    const file = projectPathFromArgv(argv, cwd);
    if (file) void openProjectPath(file);
  });
}

// macOS entrega los archivos con `open-file` (también antes de `ready`).
app.on('open-file', (event, file) => {
  event.preventDefault();
  if (!isProjectPath(file)) return;
  if (app.isReady()) void openProjectPath(file);
  else earlyOpen = file;
});

// ---- ventana ----
function isTrustedSender(event: IpcMainInvokeEvent | Electron.IpcMainEvent): boolean {
  const url = event.senderFrame?.url ?? '';
  return url.startsWith(APP_ORIGIN) || (devUrl !== undefined && url.startsWith(devUrl));
}

function send(channel: string, ...args: unknown[]): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, ...args);
}

function sendCommand(command: DesktopCommand): void {
  send(CHANNEL.command, command);
}

function refreshMenu(): void {
  Menu.setApplicationMenu(
    buildMenu({
      platform: process.platform,
      packaged: app.isPackaged,
      recent: recent.list(),
      run: sendCommand,
      openRecent: (file) => void openProjectPath(file),
      clearRecent: () => {
        recent.clear();
        app.clearRecentDocuments();
        refreshMenu();
      },
      openNotices: () => void openNotices(),
    }),
  );
}

function noticesPath(): string {
  return app.isPackaged ? path.join(process.resourcesPath, 'THIRD_PARTY_NOTICES.md') : path.join(app.getAppPath(), 'THIRD_PARTY_NOTICES.md');
}

async function openNotices(): Promise<void> {
  const failure = await shell.openPath(noticesPath());
  if (failure) dialog.showErrorBox('animador', `No se pudo abrir los avisos de terceros: ${failure}`);
}

async function confirmClose(window: BrowserWindow): Promise<void> {
  if (askingToClose) return;
  askingToClose = true;
  try {
    const { response } = await dialog.showMessageBox(window, {
      type: 'warning',
      title: 'animador',
      message: 'Hay cambios sin guardar',
      detail: 'Si cierras sin guardar, los cambios solo quedan en la copia de autoguardado (File > Recuperar).',
      buttons: ['Guardar', 'No guardar', 'Cancelar'],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    });
    if (response === 0) sendCommand('saveThenClose');
    else if (response === 1) {
      allowClose = true;
      window.close();
    }
  } finally {
    askingToClose = false;
  }
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    show: false,
    backgroundColor: '#1c1d21',
    title: 'animador',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
    },
  });
  mainWindow = window;
  rendererReady = false;
  window.once('ready-to-show', () => window.show());
  window.on('close', (event) => {
    if (!documentDirty || allowClose) return;
    event.preventDefault();
    void confirmClose(window);
  });
  window.on('closed', () => {
    mainWindow = null;
    allowClose = false;
    documentDirty = false;
  });
  // La app no navega ni abre ventanas: lo que sea de la web va al navegador del sistema.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(APP_ORIGIN) && !(devUrl && url.startsWith(devUrl))) {
      event.preventDefault();
      if (/^https:\/\//i.test(url)) void shell.openExternal(url);
    }
  });
  void window.loadURL(devUrl ?? APP_URL);
}

// ---- abrir proyectos ----
async function readProject(file: string): Promise<DesktopFile> {
  approvedPaths.add(file);
  return { path: file, name: path.basename(file), text: await readFile(file, 'utf8') };
}

function rememberRecent(file: string): void {
  recent.add(file);
  app.addRecentDocument(file);
  refreshMenu();
}

async function openProjectPath(file: string): Promise<void> {
  try {
    const opened = await readProject(file);
    rememberRecent(file);
    if (mainWindow && rendererReady) send(CHANNEL.openFile, opened);
    else {
      pendingOpen = opened;
      if (app.isReady() && !mainWindow) createWindow();
    }
  } catch (error) {
    recent.remove(file);
    refreshMenu();
    dialog.showErrorBox('animador', `No se pudo abrir ${path.basename(file)}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// ---- IPC: solo desde la propia app ----
function handle<A extends unknown[], R>(channel: string, listener: (event: IpcMainInvokeEvent, ...args: A) => R | Promise<R>): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedSender(event)) throw new Error('Origen no permitido');
    return listener(event, ...(args as A));
  });
}

const toDialogFilters = (filters: FileFilter[]) => filters.map(({ name, extensions }) => ({ name, extensions }));
const PROJECT_SAVE_FILTERS: FileFilter[] = [
  { name: 'Proyecto de animador', extensions: ['animador'] },
  { name: 'Proyecto antiguo (.anim.json)', extensions: ['json'] },
];

/** Escribe sin dejar el archivo a medias si el proceso muere: primero un temporal vecino y luego se renombra. */
async function writeAtomic(file: string, data: string | Uint8Array): Promise<void> {
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, data);
  await rename(temporary, file);
}

function registerIpc(): void {
  handle('animador:open-project', async (): Promise<DesktopFile | null> => {
    const options: OpenDialogOptions = {
      title: 'Abrir proyecto',
      properties: ['openFile'],
      filters: [{ name: 'Proyecto de animador', extensions: ['animador', 'json'] }, { name: 'Todos los archivos', extensions: ['*'] }],
    };
    const result = mainWindow ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options);
    const file = result.filePaths[0];
    if (result.canceled || !file) return null;
    const opened = await readProject(file);
    rememberRecent(file);
    return opened;
  });

  handle('animador:save-project', async (_event, request: { path: string | null; suggestedName: string; text: string; forceDialog: boolean }): Promise<DesktopSaved | null> => {
    let target = request.path && !request.forceDialog && approvedPaths.has(request.path) && isProjectPath(request.path) ? request.path : null;
    if (!target) {
      const defaultPath = request.path ? path.join(path.dirname(request.path), request.suggestedName) : request.suggestedName;
      const options = { title: 'Guardar proyecto', defaultPath, filters: toDialogFilters(PROJECT_SAVE_FILTERS) };
      const result = mainWindow ? await dialog.showSaveDialog(mainWindow, options) : await dialog.showSaveDialog(options);
      if (result.canceled || !result.filePath) return null;
      target = isProjectPath(result.filePath) ? result.filePath : `${result.filePath}.animador`;
      approvedPaths.add(target);
    }
    await writeAtomic(target, request.text);
    rememberRecent(target);
    return { path: target, name: path.basename(target) };
  });

  handle('animador:save-export', async (_event, request: { suggestedName: string; data: Uint8Array | string; filters: FileFilter[] }): Promise<DesktopSaved | null> => {
    const options = { title: 'Exportar', defaultPath: request.suggestedName, filters: toDialogFilters(request.filters) };
    const result = mainWindow ? await dialog.showSaveDialog(mainWindow, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return null;
    await writeAtomic(result.filePath, typeof request.data === 'string' ? request.data : Buffer.from(request.data));
    return { path: result.filePath, name: path.basename(result.filePath) };
  });

  handle('animador:pick-files', async (_event, request: { title: string; filters: FileFilter[]; multiple: boolean }): Promise<PickedBytes[]> => {
    const options: OpenDialogOptions = {
      title: request.title,
      properties: request.multiple ? ['openFile', 'multiSelections'] : ['openFile'],
      filters: toDialogFilters(request.filters),
    };
    const result = mainWindow ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options);
    if (result.canceled) return [];
    return Promise.all(result.filePaths.map(async (file) => ({ name: path.basename(file), bytes: new Uint8Array(await readFile(file)) })));
  });

  handle('animador:confirm-discard', async (): Promise<boolean> => {
    const options = {
      type: 'warning' as const,
      title: 'animador',
      message: 'Hay cambios sin guardar',
      detail: 'Si sigues, se perderán (quedan en la copia de autoguardado, File > Recuperar).',
      buttons: ['Descartar los cambios', 'Cancelar'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    };
    const { response } = mainWindow ? await dialog.showMessageBox(mainWindow, options) : await dialog.showMessageBox(options);
    return response === 0;
  });

  handle('animador:open-notices', () => openNotices());

  // Lupa del cuentagotas: solo la imagen de la ventana que lo pide, sin permisos de captura de pantalla.
  handle('animador:capture-window', async (event): Promise<WindowCapture | null> => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return null;
    const image = await mainWindow.webContents.capturePage();
    if (image.isEmpty()) return null;
    const { width, height } = image.getSize();
    return { png: new Uint8Array(image.toPNG()), width, height };
  });

  ipcMain.on('animador:version', (event) => {
    event.returnValue = isTrustedSender(event) ? app.getVersion() : '';
  });

  ipcMain.on('animador:document-state', (event, state: { dirty: boolean; path: string | null }) => {
    if (!isTrustedSender(event)) return;
    documentDirty = state.dirty === true;
    documentPath = typeof state.path === 'string' ? state.path : null;
    if (process.platform === 'darwin' && mainWindow) {
      mainWindow.setDocumentEdited(documentDirty);
      mainWindow.setRepresentedFilename(documentPath ?? '');
    }
  });

  ipcMain.on('animador:close-window', (event) => {
    if (!isTrustedSender(event)) return;
    allowClose = true;
    mainWindow?.close();
  });

  ipcMain.on('animador:ready', (event) => {
    if (!isTrustedSender(event)) return;
    rendererReady = true;
    if (pendingOpen) {
      send(CHANNEL.openFile, pendingOpen);
      pendingOpen = null;
    }
  });
}

// ---- protocolo ----
function registerAppProtocol(): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const file = resolveAppFile(distRoot, request.url);
    if (!file) return new Response('Not found', { status: 404 });
    try {
      const body = await readFile(file);
      return new Response(body, {
        headers: {
          'content-type': mimeFor(file),
          'content-security-policy': CONTENT_SECURITY_POLICY,
          'x-content-type-options': 'nosniff',
        },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

async function startUpdates(): Promise<void> {
  const mode = updateMode({ packaged: app.isPackaged, platform: process.platform, env: process.env });
  if (mode === 'off') return;
  autoUpdater.autoDownload = mode === 'auto';
  autoUpdater.autoInstallOnAppQuit = mode === 'auto';
  autoUpdater.on('error', (error) => console.error('Actualizaciones:', error.message));
  autoUpdater.on('update-downloaded', async (info) => {
    const { response } = await dialog.showMessageBox({
      type: 'info',
      title: 'animador',
      message: `La versión ${info.version} está lista`,
      detail: 'Se instalará al cerrar animador. Si prefieres, reinicia ahora.',
      buttons: ['Reiniciar ahora', 'Más tarde'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    if (response === 0) setImmediate(() => autoUpdater.quitAndInstall());
  });
  autoUpdater.on('update-available', async (info) => {
    if (mode !== 'notify') return;
    const { response } = await dialog.showMessageBox({
      type: 'info',
      title: 'animador',
      message: `Hay una versión nueva: ${info.version}`,
      detail: 'En este sistema la actualización no es automática: descárgala de la página de la versión.',
      buttons: ['Abrir la página de la versión', 'Ahora no'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    if (response === 0) void shell.openExternal(`${APP_REPOSITORY_URL}/releases/tag/v${info.version}`);
  });
  await autoUpdater.checkForUpdates();
}

app.whenReady().then(() => {
  if (!gotLock) return;
  recent = new RecentFiles(path.join(app.getPath('userData'), 'recent.json'));
  // La app no pide permisos (cámara, notificaciones, etc.): se niegan todos.
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  registerIpc();
  if (!devUrl) registerAppProtocol();
  refreshMenu();
  createWindow();
  const startupFile = earlyOpen ?? projectPathFromArgv(process.argv, process.cwd());
  if (startupFile) void openProjectPath(startupFile);
  startUpdates().catch((error: unknown) => console.error('Actualizaciones:', error instanceof Error ? error.message : error));
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
