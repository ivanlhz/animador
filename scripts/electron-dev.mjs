// App de escritorio en desarrollo: servidor de Vite con HMR en un puerto propio (no el 5280 de `pnpm dev`) y Electron
// apuntando a él (ELECTRON_RENDERER_URL, que main.ts solo respeta sin empaquetar). Se cierra todo con la ventana o Ctrl+C.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer, build } from 'vite';

const PORT = Number(process.env.ELECTRON_DEV_PORT ?? 5291);
const electronPath = createRequire(import.meta.url)('electron');

await build({ configFile: 'vite.electron.config.ts', logLevel: 'warn' });
const server = await createServer({ server: { port: PORT, strictPort: true, host: '127.0.0.1' } });
await server.listen();

const child = spawn(electronPath, ['.'], { stdio: 'inherit', env: { ...process.env, ELECTRON_RENDERER_URL: `http://127.0.0.1:${PORT}/` } });
const stop = async (code) => {
  await server.close();
  process.exit(code ?? 0);
};
child.on('exit', (code) => void stop(code));
process.on('SIGINT', () => child.kill());
