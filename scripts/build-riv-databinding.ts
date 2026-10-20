// Exporta a .riv examples/boton-rive101.anim.json (un documento con View Models)
// para que scripts/check-riv.mjs lo cargue en el runtime de Rive. Escribe el .riv
// en la ruta dada y, en la salida estándar, los avisos del exportador como JSON.
// Uso: pnpm exec vite-node scripts/build-riv-databinding.ts <salida.riv>
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import './register-fonts-node';
import { exportRiv } from '../src/export/riv/serialize';
import { parseProject } from '../src/persistence/projectFile';

const out = process.argv[2];
if (!out) throw new Error('Uso: vite-node scripts/build-riv-databinding.ts <salida.riv>');
const document = parseProject(readFileSync(path.resolve('examples', 'boton-rive101.anim.json'), 'utf8'));
const { bytes, warnings, notes } = exportRiv(document);
writeFileSync(out, bytes);
console.log(JSON.stringify({ warnings, notes, animations: document.artboards[0].animations.map((a) => a.name) }));
