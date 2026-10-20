import { describe, expect, it } from 'vitest';
import { createAnimation, createArtboard, createId, createShape } from '../../model/factory';
import { addTransition, createAnimationState, createInput, createLayer, createStateMachine, defaultCondition, fixedState } from '../../model/stateMachine';
import type { AnimDocument, ConditionOperator, Interpolation, ListenerEvent, StateMachine, StateTransition } from '../../model/types';
import { classDef, findProperty, type RivClassName } from './defs';
import { RIV_CLASSES } from './defs.generated';
import { decodeRiv } from './file';
import { exportRiv } from './serialize';

const typeName = new Map<number, string>();
for (const name of Object.keys(RIV_CLASSES) as RivClassName[]) typeName.set(classDef(name).typeKey, name);

interface Decoded {
  type: string;
  get: (cls: RivClassName, property: string) => number | string | undefined;
}

/** Artboard con una forma, dos animaciones y una máquina que el test completa. */
function setup(build: (machine: StateMachine, ids: { shape: string; a: string; b: string; layer: ReturnType<typeof createLayer> }) => void) {
  const artboard = createArtboard('A', 400, 300);
  const shape = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {}, 'Caja');
  artboard.children.push(shape);
  const a = createAnimation('Uno');
  const b = createAnimation('Dos');
  artboard.animations.push(a, b);
  const machine = createStateMachine('SM');
  artboard.stateMachines.push(machine);
  build(machine, { shape: shape.id, a: a.id, b: b.id, layer: machine.layers[0] });
  const document: AnimDocument = { version: 1, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
  const { bytes, warnings } = exportRiv(document);
  const objects: Decoded[] = decodeRiv(bytes).objects.map((o) => ({ type: typeName.get(o.typeKey)!, get: (cls, property) => o.properties.get(findProperty(cls, property).key) }));
  return { objects, warnings, types: objects.map((o) => o.type) };
}

const ofType = (objects: Decoded[], type: string) => objects.filter((o) => o.type === type);

describe('layers y estados', () => {
  it('cada layer lleva sus estados y transiciones detrás, y el estado vacío no tiene animación', () => {
    const { types, objects } = setup((machine, { a, layer }) => {
      const state = createAnimationState(a, 'Uno', [0, 0]);
      const empty = createAnimationState(null, 'Vacio', [0, 0]);
      layer.states.push(state, empty);
      addTransition(layer, fixedState(layer, 'entry').id, state.id);
      addTransition(layer, state.id, empty.id);
      const second = createLayer('Layer 2');
      machine.layers.push(second);
      addTransition(second, fixedState(second, 'entry').id, fixedState(second, 'exit').id);
    });
    expect(types.slice(types.indexOf('StateMachine'))).toEqual([
      'StateMachine',
      'StateMachineLayer', 'EntryState', 'StateTransition', 'AnyState', 'ExitState', 'AnimationState', 'StateTransition', 'AnimationState',
      'StateMachineLayer', 'EntryState', 'StateTransition', 'AnyState', 'ExitState',
    ]);
    const [first, empty] = ofType(objects, 'AnimationState');
    expect(first.get('AnimationState', 'animationId')).toBe(0);
    expect(empty.get('AnimationState', 'animationId')).toBeUndefined();
  });

  it('la velocidad del estado y el destino de cada transición (índice del estado en su layer)', () => {
    const { objects } = setup((_machine, { a, b, layer }) => {
      const one = createAnimationState(a, 'Uno', [0, 0]);
      const two = createAnimationState(b, 'Dos', [0, 0]);
      one.speed = -1.5;
      layer.states.push(one, two);
      addTransition(layer, one.id, two.id);
      addTransition(layer, two.id, fixedState(layer, 'exit').id);
    });
    const states = ofType(objects, 'AnimationState');
    expect(states.map((s) => s.get('AnimationState', 'speed'))).toEqual([-1.5, 1]);
    // Estados de la layer: Entry 0, Any 1, Exit 2, Uno 3, Dos 4.
    expect(ofType(objects, 'StateTransition').map((t) => t.get('StateTransition', 'stateToId'))).toEqual([4, 2]);
  });
});

describe('transiciones', () => {
  const exportWith = (patch: Partial<StateTransition>) =>
    setup((_machine, { a, b, layer }) => {
      const one = createAnimationState(a, 'Uno', [0, 0]);
      const two = createAnimationState(b, 'Dos', [0, 0]);
      layer.states.push(one, two);
      Object.assign(addTransition(layer, one.id, two.id)!, patch);
    });
  const transition = (patch: Partial<StateTransition>) => ofType(exportWith(patch).objects, 'StateTransition')[0];

  it('duración, exit time y Allow Exit se codifican en los flags de StateTransition', () => {
    const plain = transition({ duration: { value: 250, unit: 'ms' } });
    expect([plain.get('StateTransition', 'flags'), plain.get('StateTransition', 'duration'), plain.get('StateTransition', 'exitTime')]).toEqual([0, 250, 0]);
    // durationIsPercentage 2, enableExitTime 4, exitTimeIsPercentage 8, enableEarlyExit 32.
    const full = transition({ duration: { value: 40, unit: 'percent' }, exitTime: { value: 75, unit: 'percent' }, allowExitDuringTransition: true });
    expect([full.get('StateTransition', 'flags'), full.get('StateTransition', 'duration'), full.get('StateTransition', 'exitTime')]).toEqual([2 + 4 + 8 + 32, 40, 75]);
    const msExit = transition({ exitTime: { value: 300, unit: 'ms' } });
    expect(msExit.get('StateTransition', 'flags')).toBe(4);
  });

  it('una curva cúbica crea un interpolador compartido y lo enlaza', () => {
    const cubic: Interpolation = { type: 'cubic', x1: 0.42, y1: 0, x2: 0.58, y2: 1 };
    const { objects } = exportWith({ interpolation: cubic });
    const [curve] = ofType(objects, 'CubicEaseInterpolator');
    expect([curve.get('CubicEaseInterpolator', 'x1'), curve.get('CubicEaseInterpolator', 'x2')]).toEqual([expect.closeTo(0.42, 6), expect.closeTo(0.58, 6)]);
    const [t] = ofType(objects, 'StateTransition');
    expect(t.get('StateTransition', 'interpolationType')).toBe(2);
    // El interpolador va detrás de los componentes del artboard (Artboard, Fill, SolidColor, Shape, Rectangle, Fill, SolidColor, Stroke, SolidColor).
    expect(t.get('StateTransition', 'interpolatorId')).toBe(9);
  });

  it('Hold no existe en una transición de Rive: se aproxima con una curva casi escalonada y se avisa', () => {
    const { objects, warnings } = exportWith({ interpolation: { type: 'hold' } });
    expect(warnings).toEqual(['A: SM: una transición con interpolación Hold no existe en Rive; se aproxima con una curva casi escalonada']);
    const [curve] = ofType(objects, 'CubicEaseInterpolator');
    expect([curve.get('CubicEaseInterpolator', 'x1'), curve.get('CubicEaseInterpolator', 'y1'), curve.get('CubicEaseInterpolator', 'x2'), curve.get('CubicEaseInterpolator', 'y2')]).toEqual([1, 0, 1, 0]);
  });

  it('duración y exit time fraccionarios se redondean con aviso (son uint en el .riv)', () => {
    const { objects, warnings } = exportWith({ duration: { value: 33.4, unit: 'percent' }, exitTime: { value: 120.6, unit: 'ms' } });
    expect(warnings).toEqual(['A: SM: la duración de 33.4 % redondeado a 33', 'A: SM: el exit time de 120.6 ms redondeado a 121']);
    expect([ofType(objects, 'StateTransition')[0].get('StateTransition', 'duration'), ofType(objects, 'StateTransition')[0].get('StateTransition', 'exitTime')]).toEqual([33, 121]);
  });
});

describe('inputs y condiciones', () => {
  it('Boolean, Number y Trigger con sus valores por defecto', () => {
    const { objects } = setup((machine) => {
      const flag = createInput('boolean', 'flag');
      if (flag.type === 'boolean') flag.defaultValue = true;
      const amount = createInput('number', 'amount');
      if (amount.type === 'number') amount.defaultValue = 2.5;
      machine.inputs.push(flag, amount, createInput('trigger', 'go'));
    });
    expect(ofType(objects, 'StateMachineBool')[0].get('StateMachineBool', 'value')).toBe(1);
    expect(ofType(objects, 'StateMachineNumber')[0].get('StateMachineNumber', 'value')).toBe(2.5);
    expect(ofType(objects, 'StateMachineTrigger')).toHaveLength(1);
  });

  it('los seis operadores de Number y la codificación de Boolean (== false es notEqual)', () => {
    const operators: ConditionOperator[] = ['==', '!=', '<=', '>=', '<', '>'];
    const { objects } = setup((machine, { a, b, layer }) => {
      const amount = createInput('number', 'amount');
      const flag = createInput('boolean', 'flag');
      const go = createInput('trigger', 'go');
      machine.inputs.push(amount, flag, go);
      const one = createAnimationState(a, 'Uno', [0, 0]);
      const two = createAnimationState(b, 'Dos', [0, 0]);
      layer.states.push(one, two);
      const t = addTransition(layer, one.id, two.id)!;
      t.conditions = operators.map((op) => ({ ...defaultCondition(amount), id: createId('cond'), op, value: 5 }));
      t.conditions.push({ ...defaultCondition(flag), op: '==', value: false }, { ...defaultCondition(flag), op: '!=', value: false }, defaultCondition(go));
    });
    const numbers = ofType(objects, 'TransitionNumberCondition');
    // opValue de rive::TransitionConditionOp: ==0, !=1, <=2, >=3, <4, >5.
    expect(numbers.map((c) => c.get('TransitionNumberCondition', 'opValue'))).toEqual([0, 1, 2, 3, 4, 5]);
    expect(numbers.every((c) => c.get('TransitionNumberCondition', 'value') === 5)).toBe(true);
    expect(ofType(objects, 'TransitionBoolCondition').map((c) => c.get('TransitionBoolCondition', 'opValue'))).toEqual([1, 0]);
    expect(ofType(objects, 'TransitionTriggerCondition')).toHaveLength(1);
  });
});

describe('listeners', () => {
  const events: ListenerEvent[] = ['pointerEnter', 'pointerExit', 'pointerDown', 'pointerUp', 'click'];

  it('los cinco eventos y las cuatro acciones de Input Change, en orden y con el índice del input', () => {
    const { objects } = setup((machine, { shape }) => {
      const flag = createInput('boolean', 'flag');
      const amount = createInput('number', 'amount');
      const go = createInput('trigger', 'go');
      machine.inputs.push(flag, amount, go);
      events.forEach((event, i) => {
        machine.listeners.push({
          id: createId('listener'),
          name: event,
          targetId: shape,
          event,
          actions: i === 4
            ? [
                { id: createId('action'), inputId: flag.id, type: 'setBoolean', value: true },
                { id: createId('action'), inputId: flag.id, type: 'toggleBoolean' },
                { id: createId('action'), inputId: amount.id, type: 'setNumber', value: 7 },
                { id: createId('action'), inputId: go.id, type: 'fireTrigger' },
              ]
            : [],
        });
      });
    });
    expect(ofType(objects, 'StateMachineListenerSingle').map((l) => l.get('StateMachineListenerSingle', 'listenerTypeValue'))).toEqual([0, 1, 2, 3, 6]);
    const clickActions = objects.slice(objects.map((o) => o.type).lastIndexOf('StateMachineListenerSingle') + 1);
    expect(clickActions.map((o) => o.type)).toEqual(['ListenerBoolChange', 'ListenerBoolChange', 'ListenerNumberChange', 'ListenerTriggerChange']);
    expect(clickActions.map((o) => (o.type === 'ListenerBoolChange' ? o.get('ListenerBoolChange', 'value') : undefined))).toEqual([1, 2, undefined, undefined]);
    expect(clickActions.map((o) => o.get('ListenerInputChange', 'inputId'))).toEqual([0, 0, 1, 2]);
  });

  it('un listener sin target exportado se omite con aviso', () => {
    const { objects, warnings } = setup((machine) => {
      machine.listeners.push({ id: createId('listener'), name: 'Huérfano', targetId: null, event: 'click', actions: [] });
    });
    expect(ofType(objects, 'StateMachineListenerSingle')).toHaveLength(0);
    expect(warnings).toEqual(['A: SM: listener Huérfano sin target exportado; se omite']);
  });
});
