// @vitest-environment node
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isProjectPath, projectPathFromArgv } from './openArgs';

describe('projectPathFromArgv', () => {
  const cwd = path.resolve('/trabajo');

  it('encuentra el .animador entre los argumentos de la app empaquetada', () => {
    expect(projectPathFromArgv(['animador.exe', 'dibujo.animador'], cwd)).toBe(path.resolve(cwd, 'dibujo.animador'));
  });

  it('en desarrollo salta la ruta de la app (electron . archivo)', () => {
    expect(projectPathFromArgv(['electron', '.', 'dibujo.anim.json'], cwd)).toBe(path.resolve(cwd, 'dibujo.anim.json'));
  });

  it('ignora opciones, otros archivos y el propio ejecutable', () => {
    expect(projectPathFromArgv(['x', '--user-data-dir=y', 'notas.txt'], cwd)).toBeNull();
    expect(projectPathFromArgv(['x', '--flag=a.animador'], cwd)).toBeNull();
    expect(projectPathFromArgv(['a.animador'], cwd)).toBeNull();
    expect(projectPathFromArgv([], cwd)).toBeNull();
  });

  it('reconoce las dos extensiones sin distinguir mayúsculas', () => {
    expect(isProjectPath('A.ANIMADOR')).toBe(true);
    expect(isProjectPath('a.Anim.JSON')).toBe(true);
    expect(isProjectPath('a.json')).toBe(false);
  });
});
