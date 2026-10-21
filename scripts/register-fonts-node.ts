// En Node (Vitest y los scripts con vite-node) no hay fetch de las URLs de Vite:
// las fuentes incluidas y las del catálogo (que en el navegador se descargan al usarlas) se leen del disco y se registran antes del primer layout.
// Como los demás scripts, se ejecuta desde la raíz del repositorio.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BUNDLED_FONTS, CATALOG_FONTS, registerBundledFont } from '../src/text/fonts';

const sources = [...BUNDLED_FONTS.map(({ file }) => ({ file, folder: [] as string[] })), ...CATALOG_FONTS.map(({ file }) => ({ file, folder: ['catalog'] }))];
for (const { file, folder } of sources) {
  const bytes = readFileSync(path.resolve('src', 'text', 'fonts', ...folder, file));
  registerBundledFont(file, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}
