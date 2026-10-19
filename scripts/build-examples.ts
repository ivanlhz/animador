// Genera examples/*.anim.json y su Lottie exportado (uno por animación).
// Uso: pnpm examples
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { EXAMPLES } from '../src/examples/exampleDocuments';
import { exportLottie } from '../src/export/lottie';
import { serializeProject } from '../src/persistence/projectFile';

// El importador de SVG usa DOMParser, que Node no trae.
globalThis.DOMParser = new JSDOM().window.DOMParser;

const outDir = path.resolve('examples');
mkdirSync(outDir, { recursive: true });

const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

for (const example of EXAMPLES) {
  const document = example.build();
  writeFileSync(path.join(outDir, `${example.file}.anim.json`), serializeProject(document));
  console.log(`examples/${example.file}.anim.json`);
  for (const artboard of document.artboards) {
    for (const animation of artboard.animations) {
      const file = `${example.file}-${slug(animation.name)}.lottie.json`;
      writeFileSync(path.join(outDir, file), JSON.stringify(exportLottie(artboard, animation)));
      console.log(`examples/${file}`);
    }
  }
}
