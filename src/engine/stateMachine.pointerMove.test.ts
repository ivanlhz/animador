// Pointer Move y Align Target (F73): semántica de ListenerGroup::processEvent y ListenerAlignTarget::perform de Rive.
import { describe, expect, it } from 'vitest';
import { createArtboard, createGroup, createShape } from '../model/factory';
import { createStateMachine } from '../model/stateMachine';
import { findNode } from '../model/tree';
import type { ListenerEvent } from '../model/types';
import { worldMatrixOf } from '../render/scene';
import { StateMachineInstance } from './stateMachine';

/** Zona de 100 x 100 en (50, 50) y un grupo "Padre" girado 90º en (200, 100) con un nodo "Objetivo" dentro. */
function setup(event: ListenerEvent = 'pointerMove', preserveOffset = false) {
  const artboard = createArtboard('Test', 400, 400);
  const zone = createShape({ kind: 'rectangle', width: 100, height: 100, cornerRadius: 0 }, { x: 50, y: 50 }, 'Zona');
  const parent = createGroup([], { x: 200, y: 100, rotation: 90 }, 'Padre');
  const target = createShape({ kind: 'ellipse', width: 4, height: 4 }, { x: 7, y: 9 }, 'Objetivo');
  parent.children.push(target);
  artboard.children.push(zone, parent);
  const machine = createStateMachine('SM');
  machine.listeners.push({ id: 'move', name: 'Move', targetId: zone.id, event, actions: [{ id: 'align', type: 'alignTarget', targetId: target.id, preserveOffset }] });
  artboard.stateMachines.push(machine);
  const instance = new StateMachineInstance(artboard, machine);
  instance.advance(0);
  const local = (of = instance) => findNode(of.pose(), target.id)!.transform;
  return { artboard, machine, zone, parent, target, instance, local };
}

describe('Pointer Move', () => {
  it('se dispara en cada movimiento con el puntero dentro del target, y no fuera ni con otros eventos', () => {
    const { instance } = setup();
    expect(instance.pointer('move', [300, 300])).toEqual([]);
    expect(instance.pointer('move', [60, 60])).toEqual(['move']);
    expect(instance.pointer('move', [61, 60])).toEqual(['move']);
    expect(instance.pointer('move', [300, 300])).toEqual([]);
    expect(instance.pointer('down', [60, 60])).toEqual([]);
    expect(instance.pointer('up', [60, 60])).toEqual([]);
  });

  it('con el artboard de target cuenta todo el artboard y nada fuera de él', () => {
    const { artboard, machine, target } = setup();
    machine.listeners[0].targetId = artboard.id;
    const instance = new StateMachineInstance(artboard, machine);
    instance.advance(0);
    expect(instance.pointer('move', [399, 399])).toEqual(['move']);
    expect(instance.pointer('move', [401, 10])).toEqual([]);
    expect(findNode(instance.pose(), target.id)!.transform.x).toBeCloseTo(299, 9);
  });
});

describe('Align Target', () => {
  it('lleva el nodo al puntero en el espacio de su padre (girado 90º en (200, 100))', () => {
    const { instance, local } = setup();
    instance.pointer('move', [60, 80]);
    // padre: x' = 200 - y, y' = 100 + x; el inverso de (60, 80) es (x, y) = (-20, 140).
    expect(local().x).toBeCloseTo(-20, 9);
    expect(local().y).toBeCloseTo(140, 9);
  });

  it('con el padre escalado y movido sigue al puntero', () => {
    const { artboard, machine, parent, target, local } = setup();
    parent.transform = { ...parent.transform, rotation: 0, scaleX: 2, scaleY: 4, x: 10, y: 20 };
    const scaled = new StateMachineInstance(artboard, machine);
    scaled.advance(0);
    scaled.pointer('move', [60, 80]);
    expect(findNode(scaled.pose(), target.id)!.transform).toMatchObject({ x: 25, y: 15 });
    expect(local().x).toBe(7);
  });

  it('también va con otros eventos de puntero, con la posición del evento', () => {
    const { instance, local } = setup('pointerDown');
    instance.pointer('move', [70, 70]);
    expect(local().x).toBe(7);
    instance.pointer('down', [60, 80]);
    expect(local().x).toBeCloseTo(-20, 9);
  });

  it('con preserveOffset suma lo que se mueve el puntero, y al entrar en la zona no salta', () => {
    const { instance, local } = setup('pointerMove', true);
    instance.pointer('move', [60, 60]);
    expect(local()).toMatchObject({ x: 7, y: 9 });
    // Padre girado 90º: un desplazamiento (+10, +5) del puntero es (+5, -10) en su espacio.
    instance.pointer('move', [70, 65]);
    expect(local().x).toBeCloseTo(12, 9);
    expect(local().y).toBeCloseTo(-1, 9);
    instance.pointer('move', [70, 65]);
    expect(local().x).toBeCloseTo(12, 9);
    // Fuera de la zona no actúa; al volver a entrar la posición anterior se reinicia y no hay salto.
    instance.pointer('move', [300, 300]);
    instance.pointer('move', [60, 60]);
    expect(local().x).toBeCloseTo(12, 9);
    expect(local().y).toBeCloseTo(-1, 9);
  });

  it('sin target no hace nada', () => {
    const { artboard, machine, target } = setup();
    const action = machine.listeners[0].actions[0];
    if (action.type === 'alignTarget') action.targetId = null;
    const instance = new StateMachineInstance(artboard, machine);
    instance.advance(0);
    expect(instance.pointer('move', [60, 60])).toEqual(['move']);
    expect(findNode(instance.pose(), target.id)!.transform.x).toBe(7);
  });

  it('no muta el artboard de diseño', () => {
    const { artboard, instance } = setup();
    const before = structuredClone(artboard);
    instance.pointer('move', [60, 60]);
    expect(artboard).toEqual(before);
  });
});

describe('ojos que siguen al puntero: Align Target + Distance Constraint Closer', () => {
  it('la pupila va bajo el puntero dentro del radio y se queda en el borde, hacia él, fuera', () => {
    const artboard = createArtboard('Ojo', 400, 400);
    const eye = createGroup([], { x: 200, y: 200 }, 'Ojo');
    const centre = createGroup([], {}, 'Centro');
    const pupil = createShape({ kind: 'ellipse', width: 10, height: 10 }, {}, 'Pupila');
    pupil.constraints = [{ id: 'c', kind: 'distance', targetId: centre.id, distance: 10, mode: 'closer', strength: 1 }];
    eye.children.push(centre, pupil);
    artboard.children.push(eye);
    const machine = createStateMachine('SM');
    machine.listeners.push({ id: 'move', name: 'Move', targetId: artboard.id, event: 'pointerMove', actions: [{ id: 'align', type: 'alignTarget', targetId: pupil.id, preserveOffset: false }] });
    artboard.stateMachines.push(machine);
    const instance = new StateMachineInstance(artboard, machine);
    instance.advance(0);
    const world = () => worldMatrixOf(instance.pose(), pupil.id)!;
    instance.pointer('move', [203, 204]);
    expect([world()[4], world()[5]]).toEqual([203, 204]);
    instance.pointer('move', [200, 100]);
    expect(world()[4]).toBeCloseTo(200, 9);
    expect(world()[5]).toBeCloseTo(190, 9);
    // El diseño no cambia: la restricción se evalúa sobre la pose.
    expect(pupil.transform.x).toBe(0);
  });
});
