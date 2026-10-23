import { describe, expect, it } from 'vitest';
import { applyToPoint } from '../../geometry/matrix';
import { worldMatrixOf } from '../../render/scene';
import { createShape } from '../../model/factory';
import type { ShapeNode, Vec2 } from '../../model/types';
import { EditorStore } from '../../store/editorStore';
import { buildVertexModel, handleDragPatch, hitAnyVertex, hitSegment, hitVertexModel, selectedPathModels, selectionAfterClick, vertexHover, verticesInRect } from './vertexStage';

const zero: Vec2 = [0, 0];

function model() {
  const store = new EditorStore();
  const shape: ShapeNode = createShape(
    { kind: 'path', paths: [{ vertices: [[-100, 0], [0, -50], [100, 0]], inTangents: [zero, [-30, 0], zero], outTangents: [zero, [30, 0], zero], closed: false }] },
    { x: 200, y: 150, scaleX: 2 },
  );
  store.insertNode(shape);
  return buildVertexModel(store.artboard, shape)!;
}

describe('modelo de vértices en el Stage', () => {
  it('coloca vértices y asas en coordenadas del artboard, con la transformación de la forma', () => {
    const m = model();
    expect(m.markers.map((marker) => marker.point)).toEqual([[0, 150], [200, 100], [400, 150]]);
    expect(m.markers[1].outHandle).toEqual([260, 100]);
    expect(m.markers[1].inHandle).toEqual([140, 100]);
    expect(m.markers[0].outHandle).toBeNull();
    expect(m.markers.map((marker) => marker.type)).toEqual(['straight', 'mirrored', 'straight']);
  });

  it('la puntería depende del zoom', () => {
    const m = model();
    expect(hitVertexModel(m, [], [203, 100], 1)).toEqual({ kind: 'vertex', ref: { path: 0, index: 1 } });
    expect(hitVertexModel(m, [], [203, 100], 8)).toBeNull();
    expect(hitVertexModel(m, [], [100, 100], 1)).toBeNull();
  });

  it('las asas solo se pillan en los vértices seleccionados y ganan al vértice', () => {
    const m = model();
    expect(hitVertexModel(m, [], [260, 100], 1)).toBeNull();
    expect(hitVertexModel(m, [{ path: 0, index: 1 }], [260, 100], 1)).toEqual({ kind: 'handle', ref: { path: 0, index: 1 }, side: 'out' });
    expect(hitVertexModel(m, [{ path: 0, index: 1 }], [141, 101], 1)).toEqual({ kind: 'handle', ref: { path: 0, index: 1 }, side: 'in' });
  });

  it('encuentra el tramo bajo el puntero', () => {
    const m = model();
    const hit = hitSegment(m, [77.5, 126], 1)!;
    expect(hit.path).toBe(0);
    expect(hit.segment).toBe(0);
    expect(hitSegment(m, [100, 400], 1)).toBeNull();
  });

  it('vertexHover: con la pluma un tramo libre ofrece añadir, un vértice se agarra y con otra herramienta un tramo no ofrece nada', () => {
    const m = model();
    expect(vertexHover(m, [], 'pen', [77.5, 126], 1)).toBe('add');
    expect(vertexHover(m, [], 'select', [77.5, 126], 1)).toBeNull();
    expect(vertexHover(m, [], 'pen', [201, 101], 1)).toBe('grab');
    expect(vertexHover(m, [], 'pen', [100, 400], 1)).toBeNull();
  });

  it('el rectángulo elige los vértices que cubre', () => {
    const m = model();
    expect(verticesInRect(m, { minX: -10, minY: 90, maxX: 210, maxY: 160 })).toEqual([{ path: 0, index: 0 }, { path: 0, index: 1 }]);
  });

  it('handleDragPatch respeta el tipo de diseño aunque las tangentes que se ven no concuerden', () => {
    const shown = { vertices: [[0, 0], [10, 0]] as Vec2[], inTangents: [zero, [-5, 0]] as Vec2[], outTangents: [zero, [7, 0]] as Vec2[], closed: false };
    const design = { ...shown, inTangents: [zero, [-5, 0]] as Vec2[], outTangents: [zero, [5, 0]] as Vec2[], types: ['straight', 'mirrored'] as never };
    const patch = handleDragPatch(shown, design, { path: 0, index: 1 }, 'out', [0, 9]);
    expect(patch.outTangent).toEqual([0, 9]);
    expect(patch.inTangent).toEqual([0, -9]);
  });

  it('selectionAfterClick: Shift alterna, un clic suelto conserva el grupo si el vértice ya estaba', () => {
    const a = { path: 0, index: 0 };
    const b = { path: 0, index: 1 };
    expect(selectionAfterClick([a], b, true)).toEqual([a, b]);
    expect(selectionAfterClick([a, b], b, true)).toEqual([a]);
    expect(selectionAfterClick([a, b], b, false)).toEqual([a, b]);
    expect(selectionAfterClick([a, b], { path: 0, index: 2 }, false)).toEqual([{ path: 0, index: 2 }]);
  });
});

describe('trazados seleccionados fuera del modo', () => {
  function scene() {
    const store = new EditorStore();
    const path = createShape({ kind: 'path', paths: [{ vertices: [[-100, 0], [0, -50], [100, 0]], inTangents: [zero, [-30, 0], zero], outTangents: [zero, [30, 0], zero], closed: false }] }, { x: 200, y: 150 });
    const ellipse = createShape({ kind: 'ellipse', width: 40, height: 40 }, { x: 10, y: 10 });
    store.insertNode(path);
    store.insertNode(ellipse);
    return { store, path, ellipse };
  }

  it('da el modelo de cada trazado seleccionado y salta formas procedurales, el que se edita, los bloqueados y los ocultos', () => {
    const { store, path, ellipse } = scene();
    const ids = [path.id, ellipse.id];
    expect(selectedPathModels(store.artboard, ids, null, new Set()).map((m) => m.nodeId)).toEqual([path.id]);
    expect(selectedPathModels(store.artboard, ids, path.id, new Set())).toEqual([]);
    expect(selectedPathModels(store.artboard, ids, null, new Set([path.id]))).toEqual([]);
    store.updateNode(path.id, (node) => (node.visible = false));
    expect(selectedPathModels(store.artboard, ids, null, new Set())).toEqual([]);
  });

  it('un trazado dentro de un grupo girado lleva sus vértices a coordenadas del artboard', () => {
    const { store, path } = scene();
    store.select([path.id]);
    store.groupSelection();
    const group = store.artboard.children.find((n) => n.type === 'group')!;
    store.updateNode(group.id, (node) => (node.transform.rotation = 90));
    const [model] = selectedPathModels(store.artboard, [path.id], null, new Set());
    const [first] = model.markers;
    const expected = applyToPoint(worldMatrixOf(store.artboard, path.id)!, [-100, 0]);
    expect(first.point[0]).toBeCloseTo(expected[0], 6);
    expect(first.point[1]).toBeCloseTo(expected[1], 6);
    expect(Math.abs(first.point[0] - 100)).toBeGreaterThan(1);
  });

  it('hitAnyVertex encuentra el vértice bajo el puntero según el zoom', () => {
    const { store, path } = scene();
    const models = selectedPathModels(store.artboard, [path.id], null, new Set());
    expect(hitAnyVertex(models, [201, 101], 1)?.nodeId).toBe(path.id);
    expect(hitAnyVertex(models, [201, 101], 8)).toBeNull();
    expect(hitAnyVertex(models, [200, 130], 1)).toBeNull();
  });
});
