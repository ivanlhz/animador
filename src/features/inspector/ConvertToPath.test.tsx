import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findNode } from '../../model/tree';
import type { ShapeNode } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import { ConvertToPath } from './ConvertToPath';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('ConvertToPath en el Inspector', () => {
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
  const shapeOf = (id: string) => findNode(editorStore.artboard, id) as ShapeNode;

  it('el botón convierte la elipse en trazado y deja una pista de uso', () => {
    const id = editorStore.addShape({ kind: 'ellipse', width: 60, height: 40 }, {});
    act(() => root.render(<ConvertToPath shape={shapeOf(id)} />));
    const button = host.querySelector('button')!;
    expect(button.textContent).toBe('Convertir en trazado');
    expect(host.textContent).toMatch(/Enter/);
    act(() => button.click());
    expect(shapeOf(id).geometry.kind).toBe('path');
  });

  it('un trazado no muestra el botón', () => {
    const id = editorStore.addShape({ kind: 'path', paths: [{ vertices: [[0, 0], [9, 0]], inTangents: [[0, 0], [0, 0]], outTangents: [[0, 0], [0, 0]], closed: false }] }, {});
    act(() => root.render(<ConvertToPath shape={shapeOf(id)} />));
    expect(host.querySelector('button')).toBeNull();
  });
});
