// En Vitest scripts/register-fonts-node.ts registra el catálogo entero al arrancar, así que ninguna familia "falta".
// Para reproducir el navegador (el catálogo se descarga al usarlo) se carga un grafo de módulos nuevo, que arranca
// sin ese registro, se le devuelven solo las fuentes incluidas y fetch sirve los archivos del catálogo desde el
// registro original cuando la prueba abre la compuerta. Misma técnica que la carga perezosa de src/text/catalog.test.ts.
import { vi } from 'vitest';
import { BUNDLED_FONTS, bundledFontBytes } from '../fonts';

type FontsModule = typeof import('../fonts');

export interface EmptyCatalog<T> {
  /** Lo que la prueba importó dentro del grafo nuevo. */
  modules: T;
  /** El módulo de fuentes de ese grafo (el que ven los módulos importados). */
  fonts: FontsModule;
  /** Deja terminar las descargas pendientes del catálogo. */
  release: () => void;
}

/**
 * Reinicia los módulos, importa `load` en el grafo nuevo y deja el catálogo sin descargar hasta `release()`.
 * Quien la use limpia con vi.unstubAllGlobals() y vi.resetModules() en afterEach.
 */
export async function withEmptyCatalog<T>(load: () => Promise<T>): Promise<EmptyCatalog<T>> {
  vi.resetModules();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  vi.stubGlobal('fetch', async (url: string) => {
    await gate;
    const file = /[a-z0-9-]+-latin-\d+-normal\.woff/.exec(url)?.[0];
    if (!file) throw new Error(`fetch de prueba: URL inesperada ${url}`);
    const bytes = bundledFontBytes(file);
    return { ok: true, status: 200, arrayBuffer: async () => bytes.slice(0) };
  });
  const fonts = await import('../fonts');
  for (const entry of BUNDLED_FONTS) fonts.registerBundledFont(entry.file, bundledFontBytes(entry.file));
  const modules = await load();
  return { modules, fonts, release };
}
