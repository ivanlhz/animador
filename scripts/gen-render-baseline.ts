// Genera src/persistence/renderBaselineV1.json: el hash del registro de canvas de cada ejemplo v1 y del archivo sintético.
// Solo vale si se ejecuta con el código ANTERIOR a F85 (master bcd3edb), que es la referencia de "se ve igual".
// Procedimiento (también en la cabecera de src/persistence/paintsMigration.test.ts):
//   1. git worktree add --detach <dir> bcd3edb
//   2. enlazar su node_modules al del repositorio (junction) y copiar dentro de <dir>:
//      scripts/gen-render-baseline.ts, src/render/testing/recordingContext.ts y src/persistence/fixtures/
//   3. en <dir>: node_modules\.bin\vite-node scripts/gen-render-baseline.ts
//   4. copiar <dir>/src/persistence/renderBaselineV1.json al repositorio
//   5. quitar la junction con `cmd /c rmdir <dir>\node_modules` ANTES de `git worktree remove --force <dir>`
import './register-fonts-node';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseProject } from '../src/persistence/projectFile';
import { renderLog, sampleFrames } from '../src/render/testing/recordingContext';

const files = [...readdirSync('examples').filter((name) => name.endsWith('.anim.json')).map((name) => `examples/${name}`), 'src/persistence/fixtures/sintetico-v1.animador'];
const baseline: Record<string, Record<string, { hash: string; calls: number }>> = {};
for (const file of files) {
  baseline[file] = {};
  for (const artboard of parseProject(readFileSync(file, 'utf8')).artboards) {
    for (const { animationIndex, frame } of sampleFrames(artboard)) {
      const log = renderLog(artboard, animationIndex, frame);
      baseline[file][`${artboard.name}|${animationIndex}|${frame}`] = { hash: createHash('sha1').update(log.join('\n')).digest('hex').slice(0, 16), calls: log.length };
    }
  }
}
writeFileSync('src/persistence/renderBaselineV1.json', JSON.stringify(baseline, null, 1));
