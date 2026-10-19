import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, readThemePreference, resolveTheme, THEME_KEY, writeThemePreference } from './theme';

const memoryStorage = (initial: Record<string, string> = {}) => {
  const data = { ...initial };
  return {
    data,
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
};

const throwingStorage = {
  getItem: (): string | null => {
    throw new DOMException('bloqueado', 'SecurityError');
  },
  setItem: (): void => {
    throw new DOMException('cuota', 'QuotaExceededError');
  },
};

describe('tema', () => {
  it('el oscuro es el predeterminado', () => {
    expect(DEFAULT_THEME).toBe('dark');
    expect(readThemePreference(memoryStorage())).toBe('dark');
  });

  it('guarda y recupera la preferencia', () => {
    const storage = memoryStorage();
    expect(writeThemePreference('light', storage)).toBe(true);
    expect(storage.data[THEME_KEY]).toBe('light');
    expect(readThemePreference(storage)).toBe('light');
    writeThemePreference('system', storage);
    expect(readThemePreference(storage)).toBe('system');
  });

  it('un valor guardado que no vale se ignora', () => {
    expect(readThemePreference(memoryStorage({ [THEME_KEY]: 'azul' }))).toBe('dark');
  });

  it('si localStorage falla no lanza: lee el predeterminado y avisa de que no guardó', () => {
    expect(readThemePreference(throwingStorage)).toBe('dark');
    expect(writeThemePreference('light', throwingStorage)).toBe(false);
  });

  it('System sigue al sistema; Claro y Oscuro no', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});
