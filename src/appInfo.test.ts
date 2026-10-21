import { describe, expect, it } from 'vitest';
import packageJson from '../package.json?raw';
import readme from '../README.md?raw';
import readmeEs from '../README.es.md?raw';
import { APP_VERSION, RIVE_DISCLAIMER, RIVE_DISCLAIMER_EN } from './appInfo';

describe('aviso de marca y versión', () => {
  it('el README en español lleva el mismo aviso de Rive que el Acerca de', () => {
    expect(readmeEs).toContain(RIVE_DISCLAIMER);
  });

  it('el README en inglés lleva el aviso de Rive en inglés', () => {
    expect(readme).toContain(RIVE_DISCLAIMER_EN);
  });

  it('el aviso dice que no hay afiliación con Rive, Inc. y que el runtime es el abierto de Rive', () => {
    expect(RIVE_DISCLAIMER).toMatch(/no afiliado ni respaldado por Rive, Inc\./);
    expect(RIVE_DISCLAIMER).toMatch(/runtime abierto de Rive/);
  });

  it('el aviso en inglés dice que no hay afiliación con Rive, Inc. y que el runtime es de código abierto', () => {
    expect(RIVE_DISCLAIMER_EN).toMatch(/not affiliated with or endorsed by Rive, Inc\./);
    expect(RIVE_DISCLAIMER_EN).toMatch(/open-source runtime/);
  });

  it('ningún README llama a animador una versión o un clon de Rive', () => {
    expect(readme).not.toMatch(/version of Rive|Rive clone/i);
    expect(readmeEs).not.toMatch(/versi[oó]n de Rive|clon de Rive/i);
  });

  it('la versión de la app es la de package.json', () => {
    expect(APP_VERSION).toBe((JSON.parse(packageJson) as { version: string }).version);
  });
});
