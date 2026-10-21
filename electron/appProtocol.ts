// El protocolo propio app://animador/: sirve el build (dist/) con un origen fijo. Con file:// el origen de
// IndexedDB depende de la ruta de la instalación y el autoguardado se perdería al actualizar; con app://animador
// es siempre el mismo. Este módulo es puro (sin Electron) para poder probarlo.
import path from 'node:path';

export const APP_SCHEME = 'app';
export const APP_HOST = 'animador';
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
export const APP_URL = `${APP_ORIGIN}/`;

/**
 * Política de contenido de la app empaquetada. Todo viene de app://animador; los estilos en línea los necesita React
 * (atributos style) y el <style> de index.html; las imágenes data: y blob: son los bitmaps del documento y las
 * previsualizaciones. No hay red: connect-src solo admite el propio origen y blob:/data: (fuentes y exports).
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  `script-src ${APP_ORIGIN}`,
  `style-src ${APP_ORIGIN} 'unsafe-inline'`,
  `img-src ${APP_ORIGIN} data: blob:`,
  `font-src ${APP_ORIGIN} data: blob:`,
  `connect-src ${APP_ORIGIN} data: blob:`,
  `worker-src ${APP_ORIGIN} blob:`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
};

export const mimeFor = (file: string): string => MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';

/**
 * Archivo de `root` que corresponde a una URL app://animador/…, o null si la URL es de otro host o se sale de `root`
 * (../ o %2e%2e). La raíz y las rutas sin extensión devuelven index.html.
 */
export function resolveAppFile(root: string, requestUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (url.protocol !== `${APP_SCHEME}:` || url.hostname !== APP_HOST) return null;
  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  if (pathname.includes('\0')) return null;
  const relative = pathname.replace(/^\/+/, '');
  const target = path.resolve(root, relative === '' || !path.extname(relative) ? 'index.html' : relative);
  const inside = path.relative(path.resolve(root), target);
  return inside.startsWith('..') || path.isAbsolute(inside) ? null : target;
}
