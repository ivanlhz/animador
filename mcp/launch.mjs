// Lanzador del servidor MCP de animador por stdio:  node mcp/launch.mjs   (pnpm mcp)
//   claude mcp add animador -- node <repo>/mcp/launch.mjs
// Carpetas donde puede leer y escribir: ANIMADOR_MCP_ROOTS (separadas por ; en Windows y : en el resto);
// por defecto, la carpeta desde la que se lanza. CHROME_PATH apunta a otro Chrome para pintar PNG.
// stdout es solo del protocolo: Vite, console.log y cualquier aviso van a stderr.
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createServer, createServerModuleRunner } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const launchDir = process.cwd();

// Nada que escriba con console.* puede ensuciar el canal del protocolo.
for (const method of ['log', 'info', 'debug', 'warn']) console[method] = console.error;
const toStderr = (message) => console.error(message);
const logger = { hasWarned: false, info: toStderr, warn: toStderr, warnOnce: toStderr, error: toStderr, clearScreen() {}, hasErrorLogged: () => false };

// Las fuentes se leen del disco con rutas relativas a la raíz del repositorio (scripts/register-fonts-node.ts).
process.chdir(ROOT);
const vite = await createServer({
  root: ROOT,
  configFile: false,
  customLogger: logger,
  clearScreen: false,
  appType: 'spa',
  define: { __APP_VERSION__: JSON.stringify('mcp') },
  // Caché aparte del `pnpm dev`: dos servidores de Vite no deben pisarse las dependencias empaquetadas.
  cacheDir: path.join(ROOT, 'node_modules', '.vite-mcp'),
  optimizeDeps: { entries: ['mcp/render.html'] },
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
});
await vite.listen();
const address = vite.httpServer.address();
const baseUrl = `http://127.0.0.1:${address.port}`;
const runner = createServerModuleRunner(vite.environments.ssr, { hmr: false });

let code = 0;
try {
  const { serve } = await runner.import('/mcp/main.ts');
  await serve({ baseUrl, cwd: launchDir });
} catch (error) {
  console.error(error);
  code = 1;
} finally {
  await runner.close();
  await vite.close();
}
process.exit(code);
