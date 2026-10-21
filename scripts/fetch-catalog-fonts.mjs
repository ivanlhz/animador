// Descarga el catálogo de fuentes libres a src/text/fonts/catalog/ y deja SOURCES.json con la URL, el tamaño y el
// SHA-256 de cada archivo.
//
//   node scripts/fetch-catalog-fonts.mjs            descarga lo que falta y comprueba que los hashes no cambian
//   node scripts/fetch-catalog-fonts.mjs --update   acepta los hashes nuevos (tras subir de versión)
//
// Fuentes:
// - Las fuentes: @fontsource/<id> 5.3.0 (el mismo paquete y versión de Inter y Space Grotesk), subconjunto latino
//   (español completo) y un archivo estático .woff por peso. Fontsource instancia las fuentes variables de
//   google/fonts en pesos fijos: animador y el .riv necesitan un archivo por peso, no ejes.
// - La licencia: OFL.txt de google/fonts en el commit fijado abajo (ofl/<carpeta>/OFL.txt). Solo entra una familia si
//   ese archivo es la SIL Open Font License 1.1 y METADATA.pb dice license: "OFL".
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FONTSOURCE_VERSION = '5.3.0';
const GOOGLE_FONTS_COMMIT = '47d54ca1ebb14fd864695f1d39dc734f39017c33';
const WEIGHTS = [400, 700];

/** id de Fontsource, carpeta de google/fonts/ofl y nombre de la familia. */
const FAMILIES = [
  ['nunito', 'nunito', 'Nunito'],
  ['fredoka', 'fredoka', 'Fredoka'],
  ['poppins', 'poppins', 'Poppins'],
  ['montserrat', 'montserrat', 'Montserrat'],
  ['open-sans', 'opensans', 'Open Sans'],
  ['lato', 'lato', 'Lato'],
  ['roboto', 'roboto', 'Roboto'],
  ['raleway', 'raleway', 'Raleway'],
  ['quicksand', 'quicksand', 'Quicksand'],
  ['baloo-2', 'baloo2', 'Baloo 2'],
  ['dm-sans', 'dmsans', 'DM Sans'],
  ['outfit', 'outfit', 'Outfit'],
  ['oswald', 'oswald', 'Oswald'],
  ['bebas-neue', 'bebasneue', 'Bebas Neue'],
  ['comfortaa', 'comfortaa', 'Comfortaa'],
  ['playfair-display', 'playfairdisplay', 'Playfair Display'],
  ['merriweather', 'merriweather', 'Merriweather'],
  ['lobster', 'lobster', 'Lobster'],
  ['pacifico', 'pacifico', 'Pacifico'],
  ['press-start-2p', 'pressstart2p', 'Press Start 2P'],
  ['jetbrains-mono', 'jetbrainsmono', 'JetBrains Mono'],
];

const update = process.argv.includes('--update');
const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'text', 'fonts', 'catalog');
const sourcesFile = path.join(outDir, 'SOURCES.json');
mkdirSync(outDir, { recursive: true });
const previous = existsSync(sourcesFile) ? JSON.parse(readFileSync(sourcesFile, 'utf8')) : { fonts: [], licenses: [] };
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function download(url) {
  const response = await fetch(url);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

let failed = false;
const fonts = [];
const licenses = [];
for (const [id, folder, family] of FAMILIES) {
  const base = `https://raw.githubusercontent.com/google/fonts/${GOOGLE_FONTS_COMMIT}/ofl/${folder}`;
  const text = (await download(`${base}/OFL.txt`))?.toString('utf8');
  const metadata = (await download(`${base}/METADATA.pb`))?.toString('utf8') ?? '';
  const isOfl = text && /SIL OPEN FONT LICENSE Version 1\.1/i.test(text) && /^license:\s*"OFL"/m.test(metadata);
  if (!isOfl) {
    console.error(`NO SE INCLUYE ${family}: google/fonts ofl/${folder} no es la SIL OFL 1.1 verificable`);
    failed = true;
    continue;
  }
  const licenseFile = `OFL-${family.replace(/\s+/g, '')}.txt`;
  writeFileSync(path.join(outDir, licenseFile), text);
  licenses.push({ family, file: licenseFile, url: `${base}/OFL.txt`, sha256: sha256(Buffer.from(text)), copyright: text.split(/\r?\n/)[0].replace(/^﻿/, '').trim() });

  for (const weight of WEIGHTS) {
    const file = `${id}-latin-${weight}-normal.woff`;
    const url = `https://cdn.jsdelivr.net/npm/@fontsource/${id}@${FONTSOURCE_VERSION}/files/${file}`;
    const bytes = await download(url);
    if (!bytes) {
      console.log(`  ${family} ${weight}: no existe en Fontsource, se omite`);
      continue;
    }
    const hash = sha256(bytes);
    const known = previous.fonts.find((f) => f.file === file);
    if (known && known.sha256 !== hash && !update) {
      console.error(`CAMBIÓ ${file}: ${known.sha256} -> ${hash} (usa --update si es intencionado)`);
      failed = true;
      continue;
    }
    writeFileSync(path.join(outDir, file), bytes);
    fonts.push({ family, weight, file, url, bytes: bytes.length, sha256: hash });
    console.log(`  ${family} ${weight}: ${bytes.length} bytes ${hash.slice(0, 12)}`);
  }
}
writeFileSync(sourcesFile, JSON.stringify({ fontsource: FONTSOURCE_VERSION, googleFontsCommit: GOOGLE_FONTS_COMMIT, fonts, licenses }, null, 2) + '\n');
console.log(`${fonts.length} archivos de ${licenses.length} familias en ${outDir}`);
process.exit(failed ? 1 : 0);
