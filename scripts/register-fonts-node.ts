// En Node (Vitest y los scripts con vite-node) no hay fetch de las URLs de Vite:
// las fuentes incluidas se leen del disco y se registran antes del primer layout.
// Como los demás scripts, se ejecuta desde la raíz del repositorio.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BUNDLED_FONTS, registerBundledFont } from '../src/text/fonts';

for (const { file } of BUNDLED_FONTS) {
  const bytes = readFileSync(path.resolve('src', 'text', 'fonts', file));
  registerBundledFont(file, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}
