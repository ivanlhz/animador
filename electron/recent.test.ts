// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RecentFiles } from './recent';

let dir: string;
const touch = (name: string) => {
  const file = path.join(dir, name);
  writeFileSync(file, '{}');
  return file;
};

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'animador-recent-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('RecentFiles', () => {
  it('guarda el más nuevo primero, sin repetir, y sobrevive a un reinicio', () => {
    const storage = path.join(dir, 'datos', 'recent.json');
    const [a, b] = [touch('a.animador'), touch('b.animador')];
    const recent = new RecentFiles(storage);
    recent.add(a);
    recent.add(b);
    recent.add(a);
    expect(recent.list()).toEqual([a, b]);
    expect(new RecentFiles(storage).list()).toEqual([a, b]);
  });

  it('respeta el tope y se salta los archivos que ya no existen', () => {
    const recent = new RecentFiles(path.join(dir, 'recent.json'), 2);
    const [a, b, c] = ['a', 'b', 'c'].map((n) => touch(`${n}.animador`));
    [a, b, c].forEach((f) => recent.add(f));
    expect(recent.list()).toEqual([c, b]);
    rmSync(c);
    expect(recent.list()).toEqual([b]);
  });

  it('una lista ilegible no rompe el arranque y borrar la deja vacía', () => {
    const storage = path.join(dir, 'recent.json');
    writeFileSync(storage, 'esto no es json');
    const recent = new RecentFiles(storage);
    expect(recent.list()).toEqual([]);
    recent.add(touch('a.animador'));
    recent.clear();
    expect(new RecentFiles(storage).list()).toEqual([]);
  });
});
