// Arranque del servidor por stdio. Lo carga mcp/launch.mjs con el module runner de Vite (src/text/fonts.ts usa import.meta.glob).
import '../scripts/register-fonts-node';
import path from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { BrowserRenderer } from './browserRenderer';
import { createAnimadorServer } from './server';
import { PathGuard } from './session';

/** Sirve por stdio hasta que el cliente cierra; devuelve entonces. */
export async function serve(options: { baseUrl: string; cwd: string }): Promise<void> {
  const configured = process.env.ANIMADOR_MCP_ROOTS?.split(path.delimiter).filter(Boolean);
  const roots = configured?.length ? configured : [options.cwd];
  const guard = new PathGuard(roots, options.cwd);
  const renderer = new BrowserRenderer(`${options.baseUrl}/mcp/render.html`);
  const server = createAnimadorServer({ roots, baseDir: options.cwd, renderer });
  const closed = new Promise<void>((resolve) => {
    const previous = server.server.onclose;
    server.server.onclose = () => {
      previous?.();
      resolve();
    };
  });
  await server.connect(new StdioServerTransport());
  console.error(`animador MCP listo (carpetas permitidas: ${guard.roots.join(', ')})`);
  await closed;
}
