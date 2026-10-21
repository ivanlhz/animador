// Genera THIRD_PARTY_NOTICES.md: dependencias de producción (con sus dependencias transitivas), leídas de
// node_modules con su licencia y su texto, más las fuentes SIL OFL del repositorio.
// Es determinista (sin fechas): se puede ejecutar en CI y comparar con `--check`.
// Uso: node scripts/gen-third-party-notices.mjs [--check]
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FONT_DIRS = ['src/text/fonts', 'src/text/fonts/catalog'];
const OUT = path.join(ROOT, 'THIRD_PARTY_NOTICES.md');
const LICENSE_FILE = /^(licen[sc]e|copying|unlicense)(\.(md|txt))?$/i;

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const normalize = (text) => text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').trim();

/** Carpeta de un paquete visto desde otro (resolución de Node, también con los enlaces de pnpm). */
function locate(name, from) {
  let dir = from;
  for (;;) {
    const candidate = path.join(dir, 'node_modules', name);
    if (existsSync(path.join(candidate, 'package.json'))) return realpathSync(candidate);
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function collectProduction() {
  const found = new Map();
  const queue = Object.keys(readJson(path.join(ROOT, 'package.json')).dependencies ?? {}).map((name) => [name, ROOT]);
  while (queue.length) {
    const [name, from] = queue.shift();
    const dir = locate(name, from);
    if (!dir) throw new Error(`No encuentro ${name} en node_modules (¿pnpm install?)`);
    const pkg = readJson(path.join(dir, 'package.json'));
    const key = `${pkg.name}@${pkg.version}`;
    if (found.has(key)) continue;
    const licenseName = readdirSync(dir).find((f) => LICENSE_FILE.test(f));
    found.set(key, {
      name: pkg.name,
      version: pkg.version,
      license: typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type ?? pkg.licenses?.map((l) => l.type).join(' OR ') ?? 'SIN DECLARAR'),
      homepage: pkg.homepage ?? (typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url ?? ''),
      text: licenseName ? normalize(readFileSync(path.join(dir, licenseName), 'utf8')) : null,
    });
    for (const dep of Object.keys(pkg.dependencies ?? {})) queue.push([dep, dir]);
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}

function collectFonts() {
  const sources = readJson(path.join(ROOT, 'src/text/fonts/catalog/SOURCES.json'));
  const families = [];
  for (const dir of FONT_DIRS) {
    for (const file of readdirSync(path.join(ROOT, dir)).filter((f) => /^OFL-.*\.txt$/.test(f))) {
      const text = normalize(readFileSync(path.join(ROOT, dir, file), 'utf8'));
      const copyright = text.split('\n')[0];
      const reserved = [...text.matchAll(/Reserved Font Name\s+[“"]([^”"]+)[”"]/gi)].map((m) => m[1]);
      families.push({ file, dir, copyright, reserved: [...new Set(reserved)], catalog: dir.endsWith('catalog') });
    }
  }
  return { families: families.sort((a, b) => a.file.localeCompare(b.file)), fontsource: sources.fontsource };
}

function render() {
  const deps = collectProduction();
  const { families, fontsource } = collectFonts();
  const lines = [];
  lines.push('# Avisos de terceros', '');
  lines.push('Generado por `scripts/gen-third-party-notices.mjs` (`pnpm notices`). No lo edites a mano.', '');
  lines.push('animador es MIT (ver `LICENSE`). Lo siguiente se distribuye junto a él con sus propias licencias.', '');
  lines.push('## Dependencias de producción', '');
  lines.push('Las dependencias directas de `package.json` y las que arrastran, con la licencia que declara cada paquete.', '');
  lines.push('| Paquete | Versión | Licencia |', '|---|---|---|');
  for (const d of deps) lines.push(`| ${d.name} | ${d.version} | ${d.license} |`);
  lines.push('', '## Electron', '');
  lines.push('Las builds de escritorio incluyen [Electron](https://www.electronjs.org/) (MIT) y Chromium. Los avisos de Chromium y de sus componentes van en `LICENSES.chromium.html`, dentro de cada paquete de escritorio, junto al ejecutable.', '');
  lines.push('## Fuentes (SIL Open Font License 1.1)', '');
  lines.push(`Las fuentes incluidas son subconjuntos latinos (\`.woff\` de Fontsource ${fontsource}) de familias bajo la SIL OFL 1.1. El texto de cada licencia está en \`licenses/OFL-*.txt\` (en el repositorio, en \`src/text/fonts\`).`, '');
  lines.push('| Familia (archivo de licencia) | Copyright | Reserved Font Name |', '|---|---|---|');
  for (const f of families) lines.push(`| ${f.file.replace(/^OFL-|\.txt$/g, '')} | ${f.copyright.replace(/\|/g, '\|')} | ${f.reserved.length ? f.reserved.map((r) => `"${r}"`).join(', ') : '—'} |`);
  const withReserved = families.filter((f) => f.reserved.length);
  lines.push('', '### Reserved Font Names', '');
  lines.push(`${withReserved.length} de las ${families.length} familias declaran un Reserved Font Name (${withReserved.map((f) => f.reserved.join(', ')).join('; ')}). La OFL prohíbe usar ese nombre en una versión modificada de la fuente sin permiso del titular. Los \`.woff\` incluidos son subconjuntos (solo caracteres latinos) y por tanto técnicamente versiones modificadas, aunque conservan el nombre original y no se les cambió el diseño. Se tratan igual que los distribuye Fontsource, con la licencia y el copyright intactos.`, '');
  lines.push('## Textos de licencia de las dependencias', '');
  for (const d of deps) {
    lines.push(`### ${d.name} ${d.version} (${d.license})`, '');
    lines.push(d.text ? ['```text', d.text, '```'].join('\n') : 'El paquete no incluye un archivo de licencia; consulta la que declara (arriba) en su repositorio.', '');
  }
  return `${lines.join('\n')}\n`;
}

const output = render();
if (process.argv.includes('--check')) {
  const current = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  if (current !== output) {
    console.error('THIRD_PARTY_NOTICES.md está desactualizado: ejecuta `pnpm notices`.');
    process.exit(1);
  }
  console.log('THIRD_PARTY_NOTICES.md al día');
} else {
  writeFileSync(OUT, output);
  console.log(`THIRD_PARTY_NOTICES.md escrito (${output.length} bytes)`);
}
