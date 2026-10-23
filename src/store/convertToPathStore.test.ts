// "Convertir en trazado" (F82) desde el store: misma geometría, mismo dibujo, un solo paso de deshacer y avisos.
import { describe, expect, it } from 'vitest';
import { geometryToPaths } from '../geometry/shapes';
import { findNode } from '../model/tree';
import type { Geometry, ShapeNode } from '../model/types';
import { EditorStore } from './editorStore';

import { fillOf, strokeOf } from '../model/testing/paintsTestkit';
function setup(geometry: Geometry) {
  const store = new EditorStore();
  const id = store.addShape(geometry, { x: 120, y: 90, rotation: 20, scaleX: 1.5 });
  store.updateNode(id, (node) => {
    if (node.type !== 'shape') return;
    fillOf(node).paint = { kind: 'solid', color: [1, 0.5, 0.2, 1] };
    strokeOf(node).enabled = true;
    strokeOf(node).width = 9;
    strokeOf(node).cap = 'round';
  });
  return { store, id };
}
const shapeOf = (store: EditorStore, id: string) => findNode(store.getState().history.present.artboards[0], id) as ShapeNode;
const undoDepth = (store: EditorStore) => store.getState().history.past.length;

describe('convertToPath', () => {
  it('convierte la elipse en un trazado con el mismo dibujo y conserva fill, stroke y transformación', () => {
    const geometry: Geometry = { kind: 'ellipse', width: 100, height: 60 };
    const { store, id } = setup(geometry);
    const before = shapeOf(store, id);
    expect(store.convertToPath(id)).toBe(true);
    const after = shapeOf(store, id);
    expect(after.geometry.kind).toBe('path');
    expect(geometryToPaths(after.geometry)).toEqual(geometryToPaths(geometry));
    expect(after.transform).toEqual(before.transform);
    expect(fillOf(after)).toEqual(fillOf(before));
    expect(strokeOf(after)).toEqual(strokeOf(before));
    expect(after.id).toBe(id);
    expect(after.name).toBe(before.name);
  });

  it('es un solo paso de deshacer y deshacer devuelve la forma procedural', () => {
    const { store, id } = setup({ kind: 'rectangle', width: 80, height: 40, cornerRadius: 10 });
    const depth = undoDepth(store);
    store.convertToPath(id);
    expect(undoDepth(store)).toBe(depth + 1);
    store.undo();
    expect(shapeOf(store, id).geometry.kind).toBe('rectangle');
  });

  it('conserva las pistas de la forma: la transformación y los colores siguen animándose', () => {
    const { store, id } = setup({ kind: 'polygon', points: 5, radius: 40, cornerRadius: 6 });
    store.addAnimation();
    store.setMode('animate');
    store.setProperty(id, 'x', 300);
    const tracks = () => store.animation!.tracks.filter((track) => track.nodeId === id).map((track) => track.property);
    const before = tracks();
    expect(before).toContain('x');
    store.convertToPath(id);
    expect(tracks()).toEqual(before);
  });

  it('el polígono redondeado conserva el radio por vértice', () => {
    const { store, id } = setup({ kind: 'polygon', points: 5, radius: 40, cornerRadius: 6 });
    store.convertToPath(id);
    const geometry = shapeOf(store, id).geometry;
    expect(geometry.kind === 'path' && geometry.paths[0].radii).toEqual([6, 6, 6, 6, 6]);
  });

  it('un trazado o una forma bloqueada no se convierten y se avisa', () => {
    const { store, id } = setup({ kind: 'ellipse', width: 40, height: 40 });
    store.toggleLock(id);
    expect(store.convertToPath(id)).toBe(false);
    expect(store.getState().notice?.text).toMatch(/bloquead/);
    const path = new EditorStore();
    const pathId = path.addShape({ kind: 'path', paths: [{ vertices: [[0, 0], [10, 0]], inTangents: [[0, 0], [0, 0]], outTangents: [[0, 0], [0, 0]], closed: false }] }, {});
    expect(path.convertToPath(pathId)).toBe(false);
  });

  it('sin id convierte la única forma seleccionada', () => {
    const { store } = setup({ kind: 'star', points: 5, outerRadius: 40, innerRadius: 18 });
    expect(store.convertToPath()).toBe(true);
  });
});

describe('Enter con una forma procedural', () => {
  it('explica que primero hay que convertirla', () => {
    const { store } = setup({ kind: 'ellipse', width: 40, height: 40 });
    expect(store.enterVertexEdit()).toBe(false);
    expect(store.getState().notice?.text).toMatch(/Convertir en trazado/);
  });

  it('tras convertirla, Enter entra en Edit Vertices', () => {
    const { store, id } = setup({ kind: 'ellipse', width: 40, height: 40 });
    store.convertToPath(id);
    expect(store.enterVertexEdit()).toBe(true);
  });

  it('con un grupo seleccionado explica que hay que bajar con doble clic al trazado', () => {
    const { store } = setup({ kind: 'ellipse', width: 40, height: 40 });
    store.groupSelection();
    expect(store.enterVertexEdit()).toBe(false);
    expect(store.getState().notice?.text).toMatch(/doble clic sobre el trazado/);
  });

  it('un texto sigue con el aviso de siempre', () => {
    const store = new EditorStore();
    store.addText([0, 0], null);
    store.enterVertexEdit();
    expect(store.getState().notice?.text).not.toMatch(/Convertir/);
  });
});
