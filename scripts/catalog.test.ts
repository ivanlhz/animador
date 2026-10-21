// El catálogo de fuentes libres frente a los archivos del repositorio y a lo que registra
// scripts/fetch-catalog-fonts.mjs (URL y SHA-256 de cada archivo): todo coincide y toda familia es SIL OFL 1.1.
// Está en scripts/ porque lee el disco (node:fs) y src/ se compila para el navegador.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createText } from '../src/model/factory';
import type { TextGeometry } from '../src/model/types';
import { CATALOG, catalogFileName } from '../src/text/catalog';
import { CATALOG_FONTS, bundledFontBytes, readFontFile, resolveFont } from '../src/text/fonts';
import { textPaths } from '../src/text/layout';
import { fontLicense } from '../src/text/license';

const folder = path.resolve('src', 'text', 'fonts', 'catalog');
interface Sources {
  fontsource: string;
  googleFontsCommit: string;
  fonts: { family: string; weight: number; file: string; url: string; bytes: number; sha256: string }[];
  licenses: { family: string; file: string; url: string; sha256: string; copyright: string }[];
}
const sources: Sources = JSON.parse(readFileSync(path.join(folder, 'SOURCES.json'), 'utf8'));
const read = (file: string) => readFileSync(path.join(folder, file));
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

describe('catálogo de fuentes: archivos, rastro y licencia', () => {
  it.each(CATALOG_FONTS.map((f) => [f.file, f] as const))('%s: existe y coincide con SOURCES.json (URL de Fontsource fijado, tamaño y SHA-256)', (file, entry) => {
    expect(entry.file).toBe(catalogFileName(entry.family, entry.weight));
    expect(existsSync(path.join(folder, file))).toBe(true);
    const registered = sources.fonts.find((f) => f.file === file)!;
    expect(registered).toBeDefined();
    const bytes = read(file);
    expect(registered.sha256).toBe(sha256(bytes));
    expect(registered.bytes).toBe(bytes.length);
    expect(registered.url).toBe(`https://cdn.jsdelivr.net/npm/@fontsource/${file.replace(/-latin-\d+-normal\.woff$/, '')}@${sources.fontsource}/files/${file}`);
  });

  it('SOURCES.json no lista archivos que el catálogo no tenga', () => {
    expect(sources.fonts.map((f) => f.file).sort()).toEqual(CATALOG_FONTS.map((f) => f.file).sort());
  });

  it.each(CATALOG.map((c) => c.family))('%s: licencia SIL OFL 1.1 (OFL.txt de google/fonts) y su propia tabla name la declara', (family) => {
    const license = sources.licenses.find((l) => l.family === family)!;
    expect(license).toBeDefined();
    expect(license.url).toContain(`https://raw.githubusercontent.com/google/fonts/${sources.googleFontsCommit}/ofl/`);
    const text = read(license.file).toString('utf8');
    expect(sha256(Buffer.from(text))).toBe(license.sha256);
    expect(text).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/);
    expect(text).toMatch(/Copyright/);
    for (const entry of CATALOG_FONTS.filter((f) => f.family === family)) {
      expect(fontLicense(bundledFontBytes(entry.file)).ofl, `${entry.file} no declara la OFL`).toBe(true);
    }
  });

  it.each(CATALOG_FONTS.map((f) => [f.file, f] as const))('%s: se lee, tiene su familia y su peso y cubre el español', (file, entry) => {
    const info = readFontFile(bundledFontBytes(file));
    expect(info.family).toBe(entry.family);
    expect(info.weight).toBe(entry.weight);
    expect(resolveFont(entry.family, entry.weight).key).toBe(`bundled:${file}`);
    const geometry: TextGeometry = { ...(createText('¿Cómo está? ñÑ áéíóú ü ¡Hola!', {}).geometry as TextGeometry), fontFamily: entry.family, fontWeight: entry.weight };
    expect(textPaths(geometry).flat().length).toBeGreaterThan(10);
  });
});
