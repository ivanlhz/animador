// Restricciones y Align Target desde el store (F73): edición, deshacer, borrar el target y Play SM con Pointer Move.
import { describe, expect, it } from 'vitest';
import { findNode } from '../model/tree';
import { worldMatrixOf } from '../render/scene';
import { EditorStore } from './editorStore';

/** Ojo: centro y pupila de 10 px en (100, 100), y una zona que cubre el artboard con un listener Pointer Move. */
function setup() {
  const store = new EditorStore();
  const centre = store.addShape({ kind: 'ellipse', width: 4, height: 4 }, { x: 100, y: 100 });
  const pupil = store.addShape({ kind: 'ellipse', width: 10, height: 10 }, { x: 100, y: 100 });
  const zone = store.addShape({ kind: 'rectangle', width: 400, height: 400, cornerRadius: 0 }, { x: 200, y: 200 });
  return { store, centre, pupil, zone };
}
const node = (store: EditorStore, id: string) => findNode(store.getState().history.present.artboards[0], id)!;

describe('restricciones desde el store', () => {
  it('añadir una Distance Constraint la crea sin target (Closer, 100 px, fuerza completa) y se edita y se quita', () => {
    const { store, centre, pupil } = setup();
    const id = store.addDistanceConstraint(pupil);
    expect(node(store, pupil).constraints).toEqual([{ id, kind: 'distance', targetId: null, distance: 100, mode: 'closer', strength: 1 }]);
    store.updateConstraint(pupil, id, { targetId: centre, distance: 14, mode: 'exact', strength: 0.5 });
    expect(node(store, pupil).constraints![0]).toMatchObject({ targetId: centre, distance: 14, mode: 'exact', strength: 0.5 });
    store.removeConstraint(pupil, id);
    expect(node(store, pupil).constraints).toBeUndefined();
  });

  it('cada cambio es un paso de deshacer', () => {
    const { store, pupil } = setup();
    const id = store.addDistanceConstraint(pupil);
    store.updateConstraint(pupil, id, { distance: 30 });
    store.undo();
    expect(node(store, pupil).constraints![0].distance).toBe(100);
    store.undo();
    expect(node(store, pupil).constraints).toBeUndefined();
    store.redo();
    expect(node(store, pupil).constraints).toHaveLength(1);
  });

  it('borrar el target deja la restricción sin target', () => {
    const { store, centre, pupil } = setup();
    const id = store.addDistanceConstraint(pupil);
    store.updateConstraint(pupil, id, { targetId: centre });
    store.select([centre]);
    store.deleteSelection();
    expect(node(store, pupil).constraints![0].targetId).toBeNull();
  });

  it('la restricción mueve el nodo en la lista de dibujo del artboard del store', () => {
    const { store, centre, pupil } = setup();
    const id = store.addDistanceConstraint(pupil);
    store.updateConstraint(pupil, id, { targetId: centre, distance: 10 });
    store.updateNode(pupil, (n) => {
      n.transform.x = 150;
    });
    const world = worldMatrixOf(store.getState().history.present.artboards[0], pupil)!;
    expect(world[4]).toBeCloseTo(110, 9);
    expect(world[5]).toBeCloseTo(100, 9);
  });
});

describe('Align Target y Pointer Move desde el store', () => {
  it('la acción nueva no tiene target ni preserveOffset y se edita', () => {
    const { store, pupil, zone } = setup();
    store.addStateMachine();
    store.select([zone]);
    const listener = store.addListener();
    store.updateListener(listener, { event: 'pointerMove' });
    store.addListenerAction(listener, 'alignTarget');
    const action = store.stateMachine!.listeners[0].actions[0];
    expect(action).toMatchObject({ type: 'alignTarget', targetId: null, preserveOffset: false });
    store.setListenerAction(listener, action.id, { type: 'alignTarget', targetId: pupil, preserveOffset: true });
    expect(store.stateMachine!.listeners[0].actions[0]).toEqual({ id: action.id, type: 'alignTarget', targetId: pupil, preserveOffset: true });
    expect(store.stateMachine!.listeners[0].event).toBe('pointerMove');
  });

  it('Play SM: mover el puntero lleva la pupila bajo él y la restricción la mantiene en el radio', () => {
    const { store, centre, pupil, zone } = setup();
    const constraint = store.addDistanceConstraint(pupil);
    store.updateConstraint(pupil, constraint, { targetId: centre, distance: 10 });
    store.addStateMachine();
    store.select([zone]);
    const listener = store.addListener();
    store.updateListener(listener, { event: 'pointerMove' });
    store.addListenerAction(listener, 'alignTarget');
    store.setListenerAction(listener, store.stateMachine!.listeners[0].actions[0].id, { type: 'alignTarget', targetId: pupil, preserveOffset: false });
    store.playStateMachine();
    store.advanceStateMachine(0);
    const world = () => worldMatrixOf(store.getState().smPlayback!.pose, pupil)!;
    store.stateMachinePointer('move', [104, 103]);
    expect([world()[4], world()[5]]).toEqual([104, 103]);
    store.stateMachinePointer('move', [100, 300]);
    expect(world()[4]).toBeCloseTo(100, 9);
    expect(world()[5]).toBeCloseTo(110, 9);
    // Sin Play SM el diseño no se ha tocado.
    expect(node(store, pupil).transform).toMatchObject({ x: 100, y: 100 });
    store.stopStateMachine();
    expect(store.getState().smPlayback).toBeNull();
  });
});
