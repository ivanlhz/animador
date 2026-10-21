import { describe, expect, it } from 'vitest';
import packageJson from '../package.json?raw';
import readme from '../README.md?raw';
import { APP_VERSION, RIVE_DISCLAIMER } from './appInfo';

describe('aviso de marca y versión', () => {
  it('el README lleva el mismo aviso de Rive que el Acerca de', () => {
    expect(readme).toContain(RIVE_DISCLAIMER);
  });

  it('el aviso dice que no hay afiliación con Rive, Inc. y que el runtime es el abierto de Rive', () => {
    expect(RIVE_DISCLAIMER).toMatch(/no afiliado ni respaldado por Rive, Inc\./);
    expect(RIVE_DISCLAIMER).toMatch(/runtime abierto de Rive/);
  });

  it('la versión de la app es la de package.json', () => {
    expect(APP_VERSION).toBe((JSON.parse(packageJson) as { version: string }).version);
  });
});
