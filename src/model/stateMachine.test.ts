import { describe, expect, it } from 'vitest';
import { createAnimation, createArtboard, createShape } from './factory';
import {
  addTransition,
  canConnect,
  createAnimationState,
  createInput,
  createStateMachine,
  defaultCondition,
  fixedState,
  graphEdges,
  moveInList,
  operatorsFor,
  removeAnimationReferences,
  removeInput,
  removeNodeReferences,
  removeState,
} from './stateMachine';

describe('createStateMachine', () => {
  it('nace con una layer que tiene Entry, Any State y Exit', () => {
    const machine = createStateMachine('State Machine 1');
    expect(machine.name).toBe('State Machine 1');
    expect(machine.layers).toHaveLength(1);
    expect(machine.layers[0].states.map((s) => s.kind)).toEqual(['entry', 'anyState', 'exit']);
    expect(machine.inputs).toEqual([]);
    expect(machine.listeners).toEqual([]);
  });

  it('con una animación de arranque, como en Rive, Entry ya lleva a su estado', () => {
    const animation = createAnimation('no hover');
    const machine = createStateMachine('State Machine 1', animation);
    const layer = machine.layers[0];
    const state = layer.states.find((s) => s.kind === 'animation');
    expect(state).toMatchObject({ name: 'no hover', animationId: animation.id });
    expect(layer.transitions).toMatchObject([{ fromId: fixedState(layer, 'entry').id, toId: state!.id, conditions: [] }]);
  });
});

describe('transiciones', () => {
  const setup = () => {
    const machine = createStateMachine('SM');
    const layer = machine.layers[0];
    const idle = createAnimationState('anim_idle', 'Idle', [200, 0]);
    const hover = createAnimationState('anim_hover', 'Hover', [400, 0]);
    layer.states.push(idle, hover);
    return { layer, idle, hover, entry: fixedState(layer, 'entry'), any: fixedState(layer, 'anyState'), exit: fixedState(layer, 'exit') };
  };

  it('no se puede llegar a Entry ni a Any State, ni salir de Exit, ni ir a uno mismo', () => {
    const { layer, idle, entry, any, exit } = setup();
    expect(canConnect(layer, idle.id, entry.id)).toBe(false);
    expect(canConnect(layer, idle.id, any.id)).toBe(false);
    expect(canConnect(layer, exit.id, idle.id)).toBe(false);
    expect(canConnect(layer, idle.id, idle.id)).toBe(false);
    expect(canConnect(layer, entry.id, idle.id)).toBe(true);
    expect(canConnect(layer, any.id, exit.id)).toBe(true);
  });

  it('addTransition crea una transición sin condiciones, inmediata y Linear', () => {
    const { layer, idle, hover } = setup();
    const transition = addTransition(layer, idle.id, hover.id)!;
    expect(transition).toMatchObject({ fromId: idle.id, toId: hover.id, conditions: [], duration: { value: 0, unit: 'ms' }, interpolation: { type: 'linear' } });
    expect(transition.exitTime).toBeUndefined();
    expect(layer.transitions).toHaveLength(1);
    expect(addTransition(layer, idle.id, idle.id)).toBeNull();
  });

  it('graphEdges agrupa las transiciones por sentido y cuenta las repetidas', () => {
    const { layer, idle, hover } = setup();
    const a = addTransition(layer, idle.id, hover.id)!;
    const b = addTransition(layer, idle.id, hover.id)!;
    const back = addTransition(layer, hover.id, idle.id)!;
    const edges = graphEdges(layer);
    expect(edges).toHaveLength(2);
    expect(edges.find((e) => e.fromId === idle.id)).toMatchObject({ toId: hover.id, transitionIds: [a.id, b.id], bidirectional: true });
    expect(edges.find((e) => e.fromId === hover.id)).toMatchObject({ transitionIds: [back.id], bidirectional: true });
  });

  it('removeState borra el estado y sus transiciones, y no deja borrar los fijos', () => {
    const { layer, idle, hover, entry } = setup();
    addTransition(layer, entry.id, idle.id);
    addTransition(layer, idle.id, hover.id);
    expect(removeState(layer, entry.id)).toBe(false);
    expect(removeState(layer, idle.id)).toBe(true);
    expect(layer.states.some((s) => s.id === idle.id)).toBe(false);
    expect(layer.transitions).toEqual([]);
  });
});

describe('inputs y condiciones', () => {
  it('operatorsFor limita Boolean a == y != y Trigger a ninguno', () => {
    expect(operatorsFor('boolean')).toEqual(['==', '!=']);
    expect(operatorsFor('number')).toEqual(['==', '!=', '>', '>=', '<', '<=']);
    expect(operatorsFor('trigger')).toEqual([]);
  });

  it('defaultCondition depende del tipo del input', () => {
    expect(defaultCondition(createInput('boolean', 'hover'))).toMatchObject({ op: '==', value: true });
    expect(defaultCondition(createInput('number', 'level'))).toMatchObject({ op: '==', value: 0 });
    const trigger = defaultCondition(createInput('trigger', 'press'));
    expect(trigger.op).toBeUndefined();
    expect(trigger.value).toBeUndefined();
  });

  it('createInput pone el valor por defecto según el tipo', () => {
    expect(createInput('boolean', 'b')).toMatchObject({ type: 'boolean', defaultValue: false });
    expect(createInput('number', 'n')).toMatchObject({ type: 'number', defaultValue: 0 });
    expect(createInput('trigger', 't')).not.toHaveProperty('defaultValue');
  });

  it('removeInput quita el input, sus condiciones y las acciones de los listeners que lo usan', () => {
    const machine = createStateMachine('SM');
    const layer = machine.layers[0];
    const hover = createInput('boolean', 'hover');
    const press = createInput('trigger', 'press');
    machine.inputs.push(hover, press);
    const state = createAnimationState(null, 'A', [0, 0]);
    layer.states.push(state);
    const transition = addTransition(layer, fixedState(layer, 'anyState').id, state.id)!;
    transition.conditions.push(defaultCondition(hover), defaultCondition(press));
    machine.listeners.push({ id: 'l1', name: 'L', targetId: null, event: 'pointerEnter', actions: [{ id: 'a1', inputId: hover.id, type: 'setBoolean', value: true }, { id: 'a2', inputId: press.id, type: 'fireTrigger' }] });
    removeInput(machine, hover.id);
    expect(machine.inputs.map((i) => i.id)).toEqual([press.id]);
    expect(transition.conditions.map((c) => c.inputId)).toEqual([press.id]);
    expect(machine.listeners[0].actions.map((a) => a.id)).toEqual(['a2']);
  });
});

describe('referencias al borrar', () => {
  it('borrar una animación deja sus estados sin animación', () => {
    const artboard = createArtboard();
    const animation = createAnimation('Idle');
    artboard.animations.push(animation);
    const machine = createStateMachine('SM');
    const state = createAnimationState(animation.id, 'Idle', [0, 0]);
    machine.layers[0].states.push(state);
    artboard.stateMachines.push(machine);
    removeAnimationReferences(artboard, animation.id);
    expect(state.animationId).toBeNull();
  });

  it('borrar un nodo deja sin target a los listeners que lo usaban', () => {
    const artboard = createArtboard();
    const shape = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 });
    artboard.children.push(shape);
    const machine = createStateMachine('SM');
    machine.listeners.push({ id: 'l', name: 'L', targetId: shape.id, event: 'click', actions: [] });
    artboard.stateMachines.push(machine);
    artboard.children = [];
    removeNodeReferences(artboard);
    expect(machine.listeners[0].targetId).toBeNull();
  });
});

describe('moveInList', () => {
  it('mueve un elemento y no se sale de los extremos', () => {
    const list = ['a', 'b', 'c'];
    expect(moveInList(list, (x) => x === 'a', 1)).toBe(true);
    expect(list).toEqual(['b', 'a', 'c']);
    expect(moveInList(list, (x) => x === 'b', -1)).toBe(false);
    expect(list).toEqual(['b', 'a', 'c']);
  });
});
