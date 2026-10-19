// Tema Claro / Oscuro / Sistema. La preferencia vive en localStorage y se aplica
// como data-theme en <html>; los colores están en variables CSS (styles.css).
import { useSyncExternalStore } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_KEY = 'animador:theme';
/** Oscuro por defecto, como Rive. */
export const DEFAULT_THEME: ThemePreference = 'dark';
export const THEME_OPTIONS: { id: ThemePreference; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'System' },
];

const isPreference = (value: unknown): value is ThemePreference => value === 'light' || value === 'dark' || value === 'system';

export function readThemePreference(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): ThemePreference {
  try {
    const stored = storage?.getItem(THEME_KEY);
    return isPreference(stored) ? stored : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Devuelve false si el navegador no deja guardar (modo privado, cuota): el tema vale solo para la sesión. */
export function writeThemePreference(preference: ThemePreference, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): boolean {
  try {
    storage?.setItem(THEME_KEY, preference);
    return true;
  } catch {
    return false;
  }
}

export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): ResolvedTheme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}

const systemQuery = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null);

let preference: ThemePreference = DEFAULT_THEME;
let resolved: ResolvedTheme = 'dark';
const listeners = new Set<() => void>();

function apply(): void {
  resolved = resolveTheme(preference, systemQuery()?.matches ?? false);
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = resolved;
  listeners.forEach((listener) => listener());
}

/** Lee la preferencia, aplica el tema y sigue los cambios del sistema mientras la preferencia sea System. */
export function initTheme(): void {
  preference = readThemePreference();
  systemQuery()?.addEventListener('change', () => preference === 'system' && apply());
  apply();
}

/** Cambia el tema. Devuelve false si no se pudo guardar la preferencia (el cambio vale para la sesión). */
export function setThemePreference(next: ThemePreference): boolean {
  preference = next;
  const saved = writeThemePreference(next);
  apply();
  return saved;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useThemePreference = () => useSyncExternalStore(subscribe, () => preference);
export const useResolvedTheme = () => useSyncExternalStore(subscribe, () => resolved);

/** Colores del tema actual para lo que se pinta en canvas, que no puede usar variables CSS. */
export interface CanvasPalette {
  accent: string;
  animate: string;
  inkSoft: string;
  inkFaint: string;
  shadow: string;
}

let cachedPalette: { theme: ResolvedTheme; palette: CanvasPalette } | null = null;

export function canvasPalette(): CanvasPalette {
  if (cachedPalette?.theme === resolved) return cachedPalette.palette;
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  const palette: CanvasPalette = {
    accent: read('--accent'),
    animate: read('--animate'),
    inkSoft: read('--ink-soft'),
    inkFaint: read('--ink-faint'),
    shadow: resolved === 'dark' ? 'rgba(0, 0, 0, 0.55)' : 'rgba(17, 24, 39, 0.12)',
  };
  cachedPalette = { theme: resolved, palette };
  return palette;
}
