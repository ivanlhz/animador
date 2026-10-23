import { describe, expect, it } from 'vitest';
import { createShape } from '../../model/factory';
import type { ShapeNode, Vec2 } from '../../model/types';
import { EditorStore } from '../../store/editorStore';
import { buildVertexModel, handleDragPatch, hitSegment, hitVertexModel, selectionAfterClick, verticesInRect } from './vertexStage';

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
