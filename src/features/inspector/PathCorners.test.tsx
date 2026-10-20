import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BezierPath, Geometry } from '../../model/types';
import { canRound, PathCorners, withRadius } from './PathCorners';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type PathGeometry = Extract<Geometry, { kind: 'path' }>;
const zero = (n: number): [number, number][] => Array.from({ length: n }, () => [0, 0]);
const path = (closed: boolean, radii?: number[]): BezierPath => ({ vertices: [[0, 0], [50, 0], [50, 50], [0, 50]], inTangents: zero(4), outTangents: zero(4), closed, radii });
const geometry = (closed = true, radii?: number[]): PathGeometry => ({ kind: 'path', paths: [path(closed, radii)] });

describe('radio por vértice', () => {
  it('solo se redondea un vértice recto que no sea extremo de un trazado abierto', () => {
    expect([0, 1, 2, 3].map((i) => canRound(path(true), i))).toEqual([true, true, true, true]);
    expect([0, 1, 2, 3].map((i) => canRound(path(false), i))).toEqual([false, true, true, false]);
    const curved = { ...path(true), outTangents: [[0, 0], [5, 0], [0, 0], [0, 0]] as [number, number][] };
    expect(canRound(curved, 1)).toBe(false);
  });

  it('withRadius fija un vértice o todos los que se puedan, y deja el trazado sin radii si todos valen 0', () => {
    expect(withRadius(geometry(), 0, 2, 9).paths[0].radii).toEqual([0, 0, 9, 0]);
    expect(withRadius(geometry(false), 0, 'all', 6).paths[0].radii).toEqual([0, 6, 6, 0]);
    expect(withRadius(geometry(true, [0, 0, 9, 0]), 0, 2, 0).paths[0].radii).toBeUndefined();
  });
});

describe('PathCorners en el Inspector', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
  });

  it('elige un vértice y escribe su radio; los extremos de un trazado abierto están desactivados', () => {
    const updates: Geometry[] = [];
    act(() => root.render(<PathCorners geometry={geometry(false)} update={(next) => updates.push(next)} />));
    const input = () => host.querySelector<HTMLInputElement>('input[aria-label="Vertex corner radius"]')!;
    expect(input().disabled).toBe(true);
    const select = host.querySelector<HTMLSelectElement>('select[aria-label="Vertex"]')!;
    expect([...select.options].map((o) => o.text)).toEqual(['Vertex 1', 'Vertex 2', 'Vertex 3', 'Vertex 4']);
    act(() => {
      select.value = '1';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(input().disabled).toBe(false);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      input().focus();
      setter.call(input(), '12');
      input().dispatchEvent(new Event('input', { bubbles: true }));
      input().blur();
    });
    expect((updates.at(-1) as PathGeometry).paths[0].radii).toEqual([0, 12, 0, 0]);
  });
});
