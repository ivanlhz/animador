// El catálogo de fuentes libres: su lista, su agrupación en el selector y la carga perezosa. Los archivos, su
// rastro (SOURCES.json) y la licencia se comprueban en scripts/catalog.test.ts, que lee el disco.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUNDLED_CATEGORY, CATALOG, FONT_CATEGORIES } from './catalog';
import { BUNDLED_FONTS, CATALOG_FONTS, bundledFontBytes, fontFamilies } from './fonts';

/** Las que Fontsource solo tiene en un peso. */
const SINGLE_WEIGHT = ['Bebas Neue', 'Lobster', 'Pacifico', 'Press Start 2P'];

describe('catálogo de fuentes libres', () => {
  it('son las pedidas que son OFL, sin repetir', () => {
    expect(CATALOG.map((c) => c.family).sort()).toEqual(
      ['Baloo 2', 'Bebas Neue', 'Comfortaa', 'DM Sans', 'Fredoka', 'JetBrains Mono', 'Lato', 'Lobster', 'Merriweather', 'Montserrat', 'Nunito', 'Open Sans', 'Oswald', 'Outfit', 'Pacifico', 'Playfair Display', 'Poppins', 'Press Start 2P', 'Quicksand', 'Raleway', 'Roboto'].sort(),
    );
  });

  it('cada familia tiene Regular y, salvo las de un solo peso, Bold', () => {
    for (const entry of CATALOG) {
      expect(entry.weights).toContain(400);
      if (SINGLE_WEIGHT.includes(entry.family)) expect(entry.weights).toEqual([400]);
      else expect(entry.weights).toContain(700);
    }
  });

  it('todas tienen estilo y los seis grupos tienen al menos una', () => {
    const everyone = [...CATALOG, ...Object.entries(BUNDLED_CATEGORY).map(([family, category]) => ({ family, category }))];
    for (const category of FONT_CATEGORIES) expect(everyone.some((e) => e.category === category.id)).toBe(true);
    for (const entry of CATALOG) expect(FONT_CATEGORIES.map((c) => c.id)).toContain(entry.category);
  });

  it('el selector lista cada familia con su estilo y marca las del catálogo', () => {
    const families = fontFamilies(undefined);
    for (const entry of CATALOG) {
      const found = families.find((f) => f.family === entry.family)!;
      expect(found).toMatchObject({ category: entry.category, catalog: true, embedded: false });
      expect(found.weights).toEqual([...entry.weights]);
    }
    expect(families.find((f) => f.family === 'Inter')).toMatchObject({ category: 'sans' });
    expect(families.find((f) => f.family === 'Inter')!.catalog).toBeUndefined();
  });
});

describe('carga perezosa', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('una familia del catálogo no está en el arranque: se descarga al pedirla, una vez por archivo, y entonces se resuelve', async () => {
    // Un módulo recién cargado no tiene el registro de scripts/register-fonts-node.ts: solo lo que se descargue.
    vi.resetModules();
    const fonts = await import('./fonts');
    for (const entry of BUNDLED_FONTS) fonts.registerBundledFont(entry.file, bundledFontBytes(entry.file));
    expect(fonts.isFamilyLoaded('Roboto')).toBe(false);
    expect(fonts.isFamilyLoaded('Inter')).toBe(true);
    expect(fonts.resolveFont('Roboto', 400).family).toBe('Inter');
    const requested: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      requested.push(url);
      const file = /[a-z0-9-]+-latin-\d+-normal\.woff/.exec(url)![0];
      const bytes = bundledFontBytes(file);
      return { ok: true, status: 200, arrayBuffer: async () => bytes.slice(0) };
    });
    expect(CATALOG_FONTS.filter((f) => f.family === 'Roboto')).toHaveLength(2);
    await Promise.all([fonts.loadCatalogFamily('Roboto'), fonts.loadCatalogFamily('Roboto')]);
    expect(requested).toHaveLength(2);
    expect(fonts.isFamilyLoaded('Roboto')).toBe(true);
    expect(fonts.resolveFont('Roboto', 700).family).toBe('Roboto');
    expect(fonts.isFamilyLoaded('Lato')).toBe(false);
    expect(requested.some((r) => r.includes('lato'))).toBe(false);
  });

  it('documentFamilies recoge las familias de los textos, también dentro de grupos', async () => {
    const { documentFamilies } = await import('./fonts');
    const { createArtboard, createGroup, createText } = await import('../model/factory');
    const artboard = createArtboard('A');
    const a = createText('a', {});
    const b = createText('b', {});
    if (a.geometry.kind === 'text') a.geometry.fontFamily = 'Fredoka';
    if (b.geometry.kind === 'text') b.geometry.fontFamily = 'Lobster';
    artboard.children.push(a, createGroup([b], {}));
    expect(documentFamilies({ version: 1, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } }).sort()).toEqual(['Fredoka', 'Lobster']);
  });
});
