// Escribe los .riv a mano del spike de F85 (scripts/riv/raw-fills-strokes.ts) en una carpeta y un manifest.json con
// su tamaño y sus etiquetas. scripts/spike-fills-strokes.mjs los carga en el runtime oficial y los mide.
// Uso: pnpm exec vite-node scripts/build-riv-fills-strokes-spike.ts <carpeta de salida>
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { encodeRiv, rivObject } from '../src/export/riv/file';
import { rawFillsStrokesScenes } from './riv/raw-fills-strokes';

const out = process.argv[2];
if (!out) throw new Error('Uso: build-riv-fills-strokes-spike.ts <carpeta de salida>');
mkdirSync(out, { recursive: true });

const manifest = rawFillsStrokesScenes().map((scene) => {
  const bytes = encodeRiv([rivObject('Backboard'), ...scene.objects]);
  writeFileSync(path.join(out, `${scene.name}.riv`), bytes);
  return { name: scene.name, riv: `${scene.name}.riv`, description: scene.description, size: [scene.width, scene.height], labels: scene.labels, bytes: bytes.length };
});
writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`${manifest.length} escenas -> ${out}`);
