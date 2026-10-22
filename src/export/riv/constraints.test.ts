// .riv de F73: listener Pointer Move, acción Align Target y Distance Constraint. El runtime oficial los verifica en check:ojos.
import { describe, expect, it } from 'vitest';
import { createArtboard, createGroup, createId, createShape } from '../../model/factory';
import { createStateMachine } from '../../model/stateMachine';
import type { AnimDocument, ListenerEvent, SceneNode, StateMachineListener } from '../../model/types';
import { classDef, findProperty, type RivClassName } from './defs';
import { RIV_CLASSES } from './defs.generated';
import { decodeRiv } from './file';
import { exportRiv } from './serialize';

const typeName = new Map<number, string>();
for (const name of Object.keys(RIV_CLASSES) as RivClassName[]) typeName.set(classDef(name).typeKey, name);

/** Ojo con pupila (restringida al centro) y una zona; el test completa el listener. */
function setup(configure?: (ctx: { artboardId: string; zone: SceneNode; pupil: SceneNode; centre: SceneNode }) => StateMachineListener[]) {
  const artboard = createArtboard('Gato', 400, 400);
  const zone = createShape({ kind: 'rectangle', width: 400, height: 400, cornerRadius: 0 }, { x: 200, y: 200 }, 'Zona');
  const centre = createGroup([], {}, 'Centro');
  const pupil = createShape({ kind: 'ellipse', width: 10, height: 10 }, {}, 'Pupila');
  pupil.constraints = [{ id: 'c1', kind: 'distance', targetId: centre.id, distance: 14, mode: 'further', strength: 0.5 }];
  const eye = createGroup([centre, pupil], { x: 100, y: 100 }, 'Ojo');
  artboard.children.push(zone, eye);
  const machine = createStateMachine('SM');
  machine.listeners.push(...(configure ? configure({ artboardId: artboard.id, zone, pupil, centre }) : []));
  artboard.stateMachines.push(machine);
  const document: AnimDocument = { version: 1, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
  const { bytes, warnings } = exportRiv(document);
  const objects = decodeRiv(bytes).objects.map((o) => ({ type: typeName.get(o.typeKey)!, get: (cls: RivClassName, property: string) => o.properties.get(findProperty(cls, property).key) }));
  return { objects, warnings, artboard };
}

/** Índice en el artboard (el Artboard es el 0) de los componentes de un tipo, en orden. */
const indexes = (objects: { type: string }[], type: string) => {
  const base = objects.findIndex((o) => o.type === 'Artboard');
  return objects.flatMap((o, i) => (o.type === type ? [i - base] : []));
};

const listener = (targetId: string | null, event: ListenerEvent, actions: StateMachineListener['actions'], name = 'Mover'): StateMachineListener => ({ id: createId('listener'), name, targetId, event, actions });

describe('listener Pointer Move y acción Align Target', () => {
  it('Pointer Move es el ListenerType 4 y Align Target apunta al índice del nodo con preserveOffset', () => {
    const { objects } = setup(({ zone, pupil }) => [
      listener(zone.id, 'pointerMove', [
        { id: 'a1', type: 'alignTarget', targetId: pupil.id, preserveOffset: false },
        { id: 'a2', type: 'alignTarget', targetId: pupil.id, preserveOffset: true },
      ]),
    ]);
    const types = objects.map((o) => o.type);
    const [single] = objects.filter((o) => o.type === 'StateMachineListenerSingle');
    expect(single.get('StateMachineListenerSingle', 'listenerTypeValue')).toBe(4);
    const aligns = objects.filter((o) => o.type === 'ListenerAlignTarget');
    expect(aligns).toHaveLength(2);
    // Las acciones van justo detrás de su listener (ListenerAction::import toma el último).
    expect(types.slice(types.indexOf('StateMachineListenerSingle'))).toEqual(['StateMachineListenerSingle', 'ListenerAlignTarget', 'ListenerAlignTarget']);
    // Rive pinta encima lo primero: los hijos se escriben al revés, así que la Pupila es la primera forma y la Zona la última.
    const pupilIndex = indexes(objects, 'Shape')[0];
    expect(aligns.map((a) => a.get('ListenerAlignTarget', 'targetId'))).toEqual([pupilIndex, pupilIndex]);
    expect(aligns[1].get('ListenerAlignTarget', 'preserveOffset')).toBe(1);
    // flags de ListenerAction no se escriben: 0 = la acción es del listener.
    expect(aligns[0].get('ListenerAction', 'flags')).toBeUndefined();
  });

  it('el artboard puede ser el target del listener: es el objeto 0', () => {
    const { objects } = setup(({ artboardId, pupil }) => [listener(artboardId, 'pointerMove', [{ id: 'a1', type: 'alignTarget', targetId: pupil.id, preserveOffset: false }])]);
    const [single] = objects.filter((o) => o.type === 'StateMachineListenerSingle');
    expect(single.get('StateMachineListenerSingle', 'targetId')).toBe(0);
  });

  it('un Align Target sin target exportado se omite con aviso, y el listener se exporta', () => {
    const { objects, warnings } = setup(({ zone }) => [listener(zone.id, 'pointerMove', [{ id: 'a1', type: 'alignTarget', targetId: null, preserveOffset: false }])]);
    expect(objects.filter((o) => o.type === 'ListenerAlignTarget')).toHaveLength(0);
    expect(objects.filter((o) => o.type === 'StateMachineListenerSingle')).toHaveLength(1);
    expect(warnings).toEqual(['Gato: SM: la acción Align Target de Mover no tiene un nodo exportado como target; se omite']);
  });
});

describe('Distance Constraint', () => {
  it('es un componente del artboard que cuelga del nodo restringido y apunta a su target, tras todos los nodos', () => {
    const { objects, warnings } = setup();
    expect(warnings).toEqual([]);
    const constraintIndex = objects.findIndex((o) => o.type === 'DistanceConstraint');
    const constraint = objects[constraintIndex];
    // Los hijos se escriben al revés: la Pupila es el primer Shape y el Centro, el segundo Node (el primero es el Ojo).
    const pupilIndex = indexes(objects, 'Shape')[0];
    const centreIndex = indexes(objects, 'Node')[1];
    expect(constraint.get('Component', 'parentId')).toBe(pupilIndex);
    expect(constraint.get('TargetedConstraint', 'targetId')).toBe(centreIndex);
    expect(constraint.get('DistanceConstraint', 'distance')).toBe(14);
    expect(constraint.get('DistanceConstraint', 'modeValue')).toBe(1);
    expect(constraint.get('Constraint', 'strength')).toBeCloseTo(0.5, 6);
    // Detrás de todos los componentes (nodos, trazados y rellenos) y antes de las animaciones y la máquina.
    expect(indexes(objects, 'DistanceConstraint')[0]).toBeGreaterThan(pupilIndex);
    expect(objects.slice(0, constraintIndex).some((o) => o.type === 'StateMachine')).toBe(false);
  });

  it('Closer, Further y Exact son 0, 1 y 2', () => {
    for (const [mode, value] of [['closer', 0], ['further', 1], ['exact', 2]] as const) {
      const { objects } = setup(({ pupil }) => {
        if (pupil.constraints) pupil.constraints[0].mode = mode;
        return [];
      });
      expect(objects.find((o) => o.type === 'DistanceConstraint')!.get('DistanceConstraint', 'modeValue')).toBe(value);
    }
  });

  it('una restricción sin target se omite con aviso', () => {
    const { objects, warnings } = setup(({ pupil }) => {
      pupil.constraints![0].targetId = null;
      return [];
    });
    expect(objects.some((o) => o.type === 'DistanceConstraint')).toBe(false);
    expect(warnings).toEqual(['Gato: Pupila: la restricción de distancia no tiene un target exportado; se omite']);
  });
});
