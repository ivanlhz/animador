// Edit Vertices desde el store (F76): entrar y salir, mover, tipos, añadir y borrar, keys en Animate, Bind y deshacer.
import { describe, expect, it } from 'vitest';
import { resolveArtboard } from '../engine/evaluate';
import { vertexType } from '../geometry/vertexEdit';
import { createShape } from '../model/factory';
import { findNode } from '../model/tree';
import type { BezierPath, ShapeNode, Vec2 } from '../model/types';
import { buildVertexModel } from '../features/stage/vertexStage';
import { EditorStore } from './editorStore';

const zero: Vec2 = [0, 0];

function setup(extra: Partial<BezierPath> = {}) {
  const store = new EditorStore();
  const shape = createShape(
    { kind: 'path', paths: [{ vertices: [[-100, 0], [0, -50], [100, 0]], inTangents: [zero, [-30, 0], zero], outTangents: [zero, [30, 0], zero], closed: false, ...extra }] },
    { x: 200, y: 150 },
  );
  store.insertNode(shape);
  return { store, id: shape.id };
}

const shapeOf = (store: EditorStore, id: string) => findNode(store.getState().history.present.artboards[0], id) as ShapeNode;
const pathOf = (store: EditorStore, id: string): BezierPath => {
  const geometry = shapeOf(store, id).geometry;
  if (geometry.kind !== 'path') throw new Error('no es un trazado');
  return geometry.paths[0];
};
const undoDepth = (store: EditorStore) => store.getState().history.past.length;

describe('entrar y salir', () => {
  it('entra con el trazado seleccionado y sale', () => {
    const { store, id } = setup();
    expect(store.enterVertexEdit()).toBe(true);
    expect(store.getState().vertexEdit).toEqual({ nodeId: id, selected: [] });
    store.exitVertexEdit();
    expect(store.getState().vertexEdit).toBeNull();
  });

  it('Enter alterna: entra y sale', () => {
    const { store } = setup();
    store.toggleVertexEdit();
    expect(store.getState().vertexEdit).not.toBeNull();
    store.toggleVertexEdit();
    expect(store.getState().vertexEdit).toBeNull();
  });

  it('no entra en una forma que no es un trazado y lo avisa', () => {
    const store = new EditorStore();
    store.addShape({ kind: 'rectangle', width: 50, height: 50, cornerRadius: 0 }, {});
    expect(store.enterVertexEdit()).toBe(false);
    expect(store.getState().notice?.text).toMatch(/trazado/);
  });

  it('no entra en un trazado bloqueado', () => {
    const { store, id } = setup();
    store.toggleLock(id);
    expect(store.enterVertexEdit(id)).toBe(false);
  });

  it('sale solo al cambiar la selección o si el trazado desaparece', () => {
    const { store, id } = setup();
    store.enterVertexEdit();
    store.select([]);
    expect(store.getState().vertexEdit).toBeNull();
    store.select([id]);
    store.enterVertexEdit();
    store.undo();
    expect(store.getState().vertexEdit).toBeNull();
  });

  it('el estado del modo no entra en el historial', () => {
    const { store } = setup();
    const before = undoDepth(store);
    store.enterVertexEdit();
    store.selectVertices([{ path: 0, index: 1 }]);
    store.exitVertexEdit();
    expect(undoDepth(store)).toBe(before);
  });
});

describe('selección de vértices', () => {
  it('selecciona y alterna', () => {
    const { store } = setup();
    store.enterVertexEdit();
    store.selectVertices([{ path: 0, index: 0 }]);
    store.toggleVertexSelection({ path: 0, index: 2 });
    expect(store.getState().vertexEdit?.selected).toEqual([{ path: 0, index: 0 }, { path: 0, index: 2 }]);
    store.toggleVertexSelection({ path: 0, index: 0 });
    expect(store.getState().vertexEdit?.selected).toEqual([{ path: 0, index: 2 }]);
  });
});

describe('mover en Design', () => {
  it('cambia la geometría', () => {
    const { store, id } = setup();
    store.enterVertexEdit();
    store.setVertices([{ path: 0, index: 0, position: [-90, 5] }]);
    expect(pathOf(store, id).vertices[0]).toEqual([-90, 5]);
  });

  it('un arrastre en transacción es un solo paso de deshacer', () => {
    const { store, id } = setup();
    store.enterVertexEdit();
    const before = undoDepth(store);
    store.beginTransaction();
    for (let i = 1; i <= 5; i++) store.setVertices([{ path: 0, index: 2, position: [100 + i * 10, 0] }]);
    store.endTransaction();
    expect(undoDepth(store)).toBe(before + 1);
    expect(pathOf(store, id).vertices[2]).toEqual([150, 0]);
    store.undo();
    expect(pathOf(store, id).vertices[2]).toEqual([100, 0]);
  });

  it('las flechas empujan los vértices seleccionados en píxeles del artboard', () => {
    const { store, id } = setup();
    store.enterVertexEdit();
    store.selectVertices([{ path: 0, index: 0 }, { path: 0, index: 1 }]);
    store.nudgeSelection(1, 0);
    store.nudgeSelection(0, 10);
    expect(pathOf(store, id).vertices[0]).toEqual([-99, 10]);
    expect(pathOf(store, id).vertices[1]).toEqual([1, -40]);
    expect(pathOf(store, id).vertices[2]).toEqual([100, 0]);
    expect(shapeOf(store, id).transform.x).toBe(200);
  });

  it('las flechas respetan el giro y la escala del trazado', () => {
    const { store, id } = setup();
    store.setProperties(id, { rotation: 90, scaleX: 2 });
    store.enterVertexEdit();
    store.selectVertices([{ path: 0, index: 2 }]);
    store.nudgeSelection(0, 10);
    // Girado 90 grados horario con escala X 2: bajar 10 px en pantalla es avanzar 5 en la x local (10 / 2).
    const [x, y] = pathOf(store, id).vertices[2];
    expect(x).toBeCloseTo(105);
    expect(y).toBeCloseTo(0);
  });
});

describe('tipos y estructura (Design)', () => {
  it('cambia el tipo del vértice seleccionado en un solo paso', () => {
    const { store, id } = setup();
    store.enterVertexEdit();
    store.selectVertices([{ path: 0, index: 1 }]);
    const before = undoDepth(store);
    store.setSelectedVertexType('detached');
    expect(vertexType(pathOf(store, id), 1)).toBe('detached');
    expect(undoDepth(store)).toBe(before + 1);
    store.setSelectedVertexType('straight');
    expect(pathOf(store, id).outTangents[1]).toEqual([0, 0]);
  });

  it('Ctrl+clic alterna Mirrored y Straight', () => {
    const { store, id } = setup();
    store.enterVertexEdit();
    store.toggleVertexStraight({ path: 0, index: 0 });
    expect(vertexType(pathOf(store, id), 0)).toBe('mirrored');
    store.toggleVertexStraight({ path: 0, index: 0 });
    expect(vertexType(pathOf(store, id), 0)).toBe('straight');
  });

  it('añade un vértice en un tramo, lo selecciona y se deshace de una vez', () => {
    const { store, id } = setup();
    store.enterVertexEdit();
    const before = undoDepth(store);
    store.addVertexAt(0, 0, 0.5);
    expect(pathOf(store, id).vertices).toHaveLength(4);
    expect(store.getState().vertexEdit?.selected).toEqual([{ path: 0, index: 1 }]);
    expect(undoDepth(store)).toBe(before + 1);
    store.undo();
    expect(pathOf(store, id).vertices).toHaveLength(3);
  });

  it('borra los seleccionados y respeta el mínimo de 2', () => {
    const { store, id } = setup();
    store.enterVertexEdit();
    store.selectVertices([{ path: 0, index: 1 }]);
    store.deleteSelectedVertices();
    expect(pathOf(store, id).vertices).toHaveLength(2);
    expect(store.getState().vertexEdit?.selected).toEqual([]);
    store.selectVertices([{ path: 0, index: 0 }]);
    store.deleteSelectedVertices();
    expect(pathOf(store, id).vertices).toHaveLength(2);
    expect(store.getState().notice?.text).toMatch(/al menos 2/);
  });

  it('abre y cierra el trazado', () => {
    const { store, id } = setup();
    store.enterVertexEdit();
    store.toggleVertexPathClosed(0);
    expect(pathOf(store, id).closed).toBe(true);
    store.toggleVertexPathClosed(0);
    expect(pathOf(store, id).closed).toBe(false);
  });

  it('en Animate no se cambia la estructura y se avisa', () => {
    const { store, id } = setup();
    store.enterVertexEdit();
    store.setMode('animate');
    store.addVertexAt(0, 0, 0.5);
    store.setSelectedVertexType('detached');
    expect(pathOf(store, id).vertices).toHaveLength(3);
    expect(store.getState().notice?.text).toMatch(/Design/);
  });

  it('los radios de esquina siguen en su sitio al añadir un vértice', () => {
    const { store, id } = setup({ closed: true, radii: [10, 0, 6] });
    store.enterVertexEdit();
    store.addVertexAt(0, 2, 0.5);
    expect(pathOf(store, id).radii).toEqual([10, 0, 6, 0]);
  });
});

describe('Animate', () => {
  function animated() {
    const context = setup();
    context.store.addAnimation();
    context.store.setMode('animate');
    context.store.enterVertexEdit();
    return context;
  }

  it('mover un vértice crea las keys de x e y en el playhead y no toca el diseño', () => {
    const { store, id } = animated();
    store.setPlayhead(10);
    store.setVertices([{ path: 0, index: 0, position: [-80, 20] }]);
    const tracks = store.animation!.tracks.map((t) => t.property).sort();
    expect(tracks).toEqual(['vertex:0:0:x', 'vertex:0:0:y']);
    expect(pathOf(store, id).vertices[0]).toEqual([-100, 0]);
    const pose = resolveArtboard(store.artboard, store.animation, 10).children[0] as ShapeNode;
    expect(pose.geometry.kind === 'path' && pose.geometry.paths[0].vertices[0]).toEqual([-80, 20]);
  });

  it('mover un asa crea las keys de rotación y distancia de ese lado', () => {
    const { store } = animated();
    store.setVertices([{ path: 0, index: 1, outTangent: [0, 40] }]);
    const tracks = store.animation!.tracks.map((t) => t.property).sort();
    expect(tracks).toEqual(['vertex:0:1:outDistance', 'vertex:0:1:outRotation']);
    const distance = store.animation!.tracks.find((t) => t.property === 'vertex:0:1:outDistance')!;
    expect(distance.keyframes[0].value).toBeCloseTo(40);
  });

  it('un vértice recto no admite keys de asas', () => {
    const { store } = animated();
    store.setVertices([{ path: 0, index: 0, outTangent: [0, 40] }]);
    expect(store.animation!.tracks).toHaveLength(0);
  });

  it('las flechas crean keys', () => {
    const { store } = animated();
    store.selectVertices([{ path: 0, index: 2 }]);
    store.nudgeSelection(0, 10);
    expect(store.animation!.tracks.map((t) => t.property).sort()).toEqual(['vertex:0:2:x', 'vertex:0:2:y']);
  });

  it('Shift+K pone key a todos los vértices: x e y de los rectos y seis canales del curvo', () => {
    const { store } = animated();
    store.keyAllVertices();
    const properties = store.animation!.tracks.map((t) => t.property);
    expect(properties).toHaveLength(2 + 6 + 2);
    expect(properties).toContain('vertex:0:1:inRotation');
  });

  it('Shift+K crea la animación y pasa a Animate si hacía falta', () => {
    const { store } = setup();
    store.keyAllVertices();
    expect(store.getState().mode).toBe('animate');
    expect(store.animation?.tracks.length).toBeGreaterThan(0);
  });

  it('Shift+K sin un trazado seleccionado avisa', () => {
    const store = new EditorStore();
    store.keyAllVertices();
    expect(store.getState().notice?.text).toMatch(/Shift\+K/);
  });

  it('borrar un vértice en Design arrastra la numeración de sus pistas', () => {
    const { store } = animated();
    store.keyAllVertices();
    store.setMode('design');
    store.selectVertices([{ path: 0, index: 0 }]);
    store.deleteSelectedVertices();
    const properties = store.animation!.tracks.map((t) => t.property);
    expect(properties).not.toContain('vertex:0:2:x');
    expect(properties).toContain('vertex:0:1:x');
    expect(properties).toContain('vertex:0:0:outRotation');
  });
});

describe('Huesos (F61)', () => {
  function bound() {
    const store = new EditorStore();
    const bone = store.addBone(null, [100, 100], [300, 100])!;
    const vertices: Vec2[] = [[100, 90], [200, 90], [300, 90], [350, 120]];
    const id = store.addShape({ kind: 'path', paths: [{ vertices, inTangents: vertices.map(() => [0, 0] as Vec2), outTangents: vertices.map(() => [0, 0] as Vec2), closed: false }] }, { x: 0, y: 0 });
    store.select([id, bone]);
    store.bindSelection();
    store.select([id]);
    store.enterVertexEdit();
    return { store, id };
  }

  it('con el hueso girado 90 grados, el vértice deformado sigue al ratón (arrastre y flechas)', () => {
    const { store, id } = bound();
    const boneId = store.artboard.children.find((n) => n.type === 'bone')!.id;
    store.updateNode(boneId, (n) => (n.transform.rotation = 90));
    const place = () => buildVertexModel(store.artboard, shapeOf(store, id))!.markers[1].point;
    const start = place();
    // Arrastre: el delta del ratón pasa por la matriz mezclada del vértice.
    const model = buildVertexModel(store.artboard, shapeOf(store, id))!;
    const local = model.toLocalDelta({ path: 0, index: 1 }, [10, 0]);
    const at = pathOf(store, id).vertices[1];
    store.setVertices([{ path: 0, index: 1, position: [at[0] + local[0], at[1] + local[1]] }]);
    const moved = place();
    expect(moved[0] - start[0]).toBeCloseTo(10, 6);
    expect(moved[1] - start[1]).toBeCloseTo(0, 6);
    store.selectVertices([{ path: 0, index: 1 }]);
    store.nudgeSelection(0, 10);
    const nudged = place();
    expect(nudged[0] - moved[0]).toBeCloseTo(0, 6);
    expect(nudged[1] - moved[1]).toBeCloseTo(10, 6);
  });

  it('mover vértices conserva el Bind y sus pesos', () => {
    const { store, id } = bound();
    const weights = structuredClone(shapeOf(store, id).skin!.weights);
    store.beginTransaction();
    store.setVertices([{ path: 0, index: 1, position: [210, 70] }]);
    store.endTransaction();
    expect(shapeOf(store, id).skin).toBeDefined();
    expect(shapeOf(store, id).skin!.weights).toEqual(weights);
  });

  it('cambiar un tipo (mismos vértices) conserva el Bind', () => {
    const { store, id } = bound();
    store.selectVertices([{ path: 0, index: 1 }]);
    store.setSelectedVertexType('mirrored');
    expect(shapeOf(store, id).skin).toBeDefined();
  });

  it('añadir un vértice quita el Bind y lo avisa; deshacer lo devuelve', () => {
    const { store, id } = bound();
    store.addVertexAt(0, 0, 0.5);
    expect(shapeOf(store, id).skin).toBeUndefined();
    expect(store.getState().notice?.text).toMatch(/Bind/);
    store.undo();
    expect(shapeOf(store, id).skin).toBeDefined();
  });

  it('borrar un vértice quita el Bind', () => {
    const { store, id } = bound();
    store.selectVertices([{ path: 0, index: 3 }]);
    store.deleteSelectedVertices();
    expect(shapeOf(store, id).skin).toBeUndefined();
  });
});
