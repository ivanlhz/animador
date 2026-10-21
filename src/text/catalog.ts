// Catálogo de fuentes libres destacadas: solo SIL OFL 1.1. Los archivos están en src/text/fonts/catalog/ y los baja
// scripts/fetch-catalog-fonts.mjs (SOURCES.json guarda la URL y el SHA-256 de cada uno; un test comprueba que
// esta lista y los archivos coinciden). A diferencia de Inter y Space Grotesk, que se cargan al arrancar, estas se
// descargan solo cuando un texto las usa o se elige su familia.

export type FontCategory = 'sans' | 'serif' | 'display' | 'rounded' | 'mono' | 'pixel';

export const FONT_CATEGORIES: readonly { id: FontCategory; label: string }[] = [
  { id: 'sans', label: 'Sans' },
  { id: 'serif', label: 'Serif' },
  { id: 'display', label: 'Display' },
  { id: 'rounded', label: 'Redondeadas' },
  { id: 'mono', label: 'Mono' },
  { id: 'pixel', label: 'Pixel' },
];

export interface CatalogFamily {
  family: string;
  category: FontCategory;
  /** Pesos con archivo estático (Regular y, si la familia lo tiene, Bold). */
  weights: readonly number[];
}

const both = [400, 700] as const;
const regular = [400] as const;

export const CATALOG: readonly CatalogFamily[] = [
  { family: 'Poppins', category: 'sans', weights: both },
  { family: 'Montserrat', category: 'sans', weights: both },
  { family: 'Open Sans', category: 'sans', weights: both },
  { family: 'Lato', category: 'sans', weights: both },
  { family: 'Roboto', category: 'sans', weights: both },
  { family: 'Raleway', category: 'sans', weights: both },
  { family: 'DM Sans', category: 'sans', weights: both },
  { family: 'Outfit', category: 'sans', weights: both },
  { family: 'Playfair Display', category: 'serif', weights: both },
  { family: 'Merriweather', category: 'serif', weights: both },
  { family: 'Oswald', category: 'display', weights: both },
  { family: 'Bebas Neue', category: 'display', weights: regular },
  { family: 'Lobster', category: 'display', weights: regular },
  { family: 'Pacifico', category: 'display', weights: regular },
  { family: 'Nunito', category: 'rounded', weights: both },
  { family: 'Fredoka', category: 'rounded', weights: both },
  { family: 'Quicksand', category: 'rounded', weights: both },
  { family: 'Baloo 2', category: 'rounded', weights: both },
  { family: 'Comfortaa', category: 'rounded', weights: both },
  { family: 'JetBrains Mono', category: 'mono', weights: both },
  { family: 'Press Start 2P', category: 'pixel', weights: regular },
];

/** Categoría de las fuentes incluidas que se cargan al arrancar. */
export const BUNDLED_CATEGORY: Record<string, FontCategory> = { Inter: 'sans', 'Space Grotesk': 'sans' };

/** Nombre de archivo de Fontsource: familia en minúsculas con guiones, subconjunto latino y estilo normal. */
export function catalogFileName(family: string, weight: number): string {
  return `${family.toLowerCase().replace(/\s+/g, '-')}-latin-${weight}-normal.woff`;
}

export const catalogFamily = (family: string): CatalogFamily | undefined => CATALOG.find((entry) => entry.family === family);
