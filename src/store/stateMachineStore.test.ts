import { describe, expect, it } from 'vitest';
import { fixedState } from '../model/stateMachine';
import { findNode } from '../model/tree';
import { SHORTCUTS } from '../ui/shortcuts';
import { EditorStore } from './editorStore';

/** Rectángulo de 100 x 100 en (100, 100) y dos animaciones: Idle (x = 100) y Hover (x = 300). */
function setup() {
  const store = new EditorStore();
  const shapeId = store.addShape({ kind: 'rectangle', width: 100, height: 100, cornerRadius: 0 }, { x: 100, y: 100 });
  store.addAnimation();
  const idle = store.animation!.id;
  store.updateAnimation(idle, { name: 'Idle' });
  store.addAnimation();
  const hover = store.animation!.id;
  store.updateAnimation(hover, { name: 'Hover' });
  store.setMode('animate');
  store.setProperty(shapeId, 'x', 300);
  store.selectAnimation(idle);
  store.setProperty(shapeId, 'x', 100);
  return { store, shapeId, idle, hover };
}

/** Máquina sin estados de animación: + State Machine une Entry a la primera animación y aquí se quita para partir de cero. */
function addEmptyMachine(store: EditorStore): void {
  store.addStateMachine();
  const start = store.layer!.states.find((s) => s.kind === 'animation')!;
  store.selectGraph({ kind: 'state', id: start.id });
  store.deleteGraphSelection();
}

const press = (store: EditorStore, init: KeyboardEventInit) => {
  const event = new KeyboardEvent('keydown', init);
  const shortcut = SHORTCUTS.find((s) => s.match(event));
  shortcut?.run(store, event);
  return shortcut;
};

describe('State Machines en la lista de Animations', () => {
  it('+ State Machine la crea, la selecciona y pasa a Animate', () => {
    const { store } = setup();
    store.setMode('design');
    store.addStateMachine();
    expect(store.artboard.stateMachines).toHaveLength(1);
    expect(store.stateMachine!.name).toBe('State Machine 1');
    expect(store.getState().mode).toBe('animate');
    expect(store.layer!.id).toBe(store.stateMachine!.layers[0].id);
  });

  it('como en Rive, la máquina nueva ya tiene la primera animación unida a Entry', () => {
    const { store, idle } = setup();
    store.addStateMachine();
    const layer = store.layer!;
    const start = layer.states.find((s) => s.kind === 'animation')!;
    expect(start).toMatchObject({ name: 'Idle', animationId: idle });
    expect(layer.transitions).toMatchObject([{ fromId: fixedState(layer, 'entry').id, toId: start.id }]);
  });

  it('seleccionar una animación deja de mostrar el Graph y al revés', () => {
    const { store, idle } = setup();
    store.addStateMachine();
    store.selectAnimation(idle);
    expect(store.getState().activeStateMachineId).toBeNull();
    store.selectStateMachine(store.artboard.stateMachines[0].id);
    expect(store.stateMachine).not.toBeNull();
  });

  it('renombrar y borrar; Ctrl+Z la recupera', () => {
    const { store } = setup();
    store.addStateMachine();
    const id = store.stateMachine!.id;
    store.renameStateMachine(id, '  Botón  ');
    expect(store.stateMachine!.name).toBe('Botón');
    store.renameStateMachine(id, '   ');
    expect(store.stateMachine!.name).toBe('Botón');
    store.deleteStateMachine(id);
    expect(store.artboard.stateMachines).toEqual([]);
    expect(store.getState().activeStateMachineId).toBeNull();
    store.undo();
    expect(store.artboard.stateMachines[0].name).toBe('Botón');
  });
});

describe('Layers', () => {
  it('añadir, renombrar, reordenar y borrar (siempre queda una)', () => {
    const { store } = setup();
    store.addStateMachine();
    const first = store.layer!.id;
    store.addLayer();
    const second = store.layer!.id;
    expect(store.stateMachine!.layers.map((l) => l.name)).toEqual(['Layer 1', 'Layer 2']);
    store.renameLayer(second, 'Hover');
    store.moveLayer(second, -1);
    expect(store.stateMachine!.layers.map((l) => l.id)).toEqual([second, first]);
    store.deleteLayer(second);
    expect(store.layer!.id).toBe(first);
    store.deleteLayer(first);
    expect(store.stateMachine!.layers).toHaveLength(1);
    expect(store.getState().notice?.tone).toBe('error');
  });
});

describe('estados y transiciones en el Graph', () => {
  it('soltar una animación crea un estado con su nombre y lo selecciona', () => {
    const { store, hover } = setup();
    addEmptyMachine(store);
    const id = store.addState(hover, [300, 80]);
    const state = store.layer!.states.find((s) => s.id === id)!;
    expect(state).toMatchObject({ kind: 'animation', name: 'Hover', animationId: hover, speed: 1, position: [300, 80] });
    expect(store.getState().graphSelection).toEqual({ kind: 'state', id });
    const empty = store.addState(null, [0, 0]);
    expect(store.layer!.states.find((s) => s.id === empty)).toMatchObject({ name: 'State', animationId: null });
  });

  it('arrastrar un nodo es un solo paso de deshacer', () => {
    const { store, idle } = setup();
    addEmptyMachine(store);
    const id = store.addState(idle, [0, 0]);
    store.beginTransaction();
    store.moveState(id, [10, 10]);
    store.moveState(id, [40, 20]);
    store.endTransaction();
    expect(store.layer!.states.find((s) => s.id === id)!.position).toEqual([40, 20]);
    store.undo();
    expect(store.layer!.states.find((s) => s.id === id)!.position).toEqual([0, 0]);
  });

  it('conectar crea la transición y la selecciona; una conexión prohibida avisa y no cambia nada', () => {
    const { store, idle } = setup();
    addEmptyMachine(store);
    const a = store.addState(idle, [0, 0]);
    const entry = fixedState(store.layer!, 'entry').id;
    const transitionId = store.connectStates(entry, a);
    expect(store.layer!.transitions).toHaveLength(1);
    expect(store.getState().graphSelection).toEqual({ kind: 'transition', id: transitionId });
    const past = store.getState().history.past.length;
    expect(store.connectStates(a, entry)).toBeNull();
    expect(store.getState().history.past.length).toBe(past);
    expect(store.getState().notice?.tone).toBe('error');
  });

  it('borrar con Backspace quita el estado o la transición seleccionados, pero no Entry', () => {
    const { store, idle } = setup();
    addEmptyMachine(store);
    const a = store.addState(idle, [0, 0]);
    store.connectStates(fixedState(store.layer!, 'entry').id, a);
    press(store, { code: 'Backspace' });
    expect(store.layer!.transitions).toHaveLength(0);
    store.selectGraph({ kind: 'state', id: a });
    press(store, { code: 'Delete' });
    expect(store.layer!.states.some((s) => s.id === a)).toBe(false);
    store.selectGraph({ kind: 'state', id: fixedState(store.layer!, 'entry').id });
    store.deleteGraphSelection();
    expect(store.layer!.states).toHaveLength(3);
  });

  it('la prioridad de una transición se cambia con moveTransition', () => {
    const { store, idle, hover } = setup();
    addEmptyMachine(store);
    const a = store.addState(idle, [0, 0]);
    const b = store.addState(hover, [0, 0]);
    const first = store.connectStates(a, b)!;
    const second = store.connectStates(a, b)!;
    store.moveTransition(second, -1);
    expect(store.layer!.transitions.map((t) => t.id)).toEqual([second, first]);
  });

  it('borrar una animación deja sin animación sus estados', () => {
    const { store, idle } = setup();
    addEmptyMachine(store);
    const a = store.addState(idle, [0, 0]);
    store.deleteAnimation(idle);
    expect(store.layer!.states.find((s) => s.id === a)).toMatchObject({ animationId: null });
  });
});

describe('inputs y condiciones', () => {
  it('añadir inputs de los tres tipos con nombres de Rive, renombrar y cambiar el valor por defecto', () => {
    const { store } = setup();
    addEmptyMachine(store);
    const bool = store.addInput('boolean');
    const num = store.addInput('number');
    const trig = store.addInput('trigger');
    expect(store.stateMachine!.inputs.map((i) => i.name)).toEqual(['Boolean 1', 'Number 1', 'Trigger 1']);
    store.renameInput(bool, 'hover');
    store.setInputDefault(bool, true);
    store.setInputDefault(num, 4);
    store.setInputDefault(trig, true);
    expect(store.stateMachine!.inputs).toMatchObject([
      { name: 'hover', defaultValue: true },
      { defaultValue: 4 },
      { type: 'trigger' },
    ]);
    expect(store.stateMachine!.inputs[2]).not.toHaveProperty('defaultValue');
  });

  it('una condición nueva usa el primer input; sin inputs avisa', () => {
    const { store, idle, hover } = setup();
    addEmptyMachine(store);
    const transition = store.connectStates(store.addState(idle, [0, 0]), store.addState(hover, [0, 0]))!;
    store.addCondition(transition);
    expect(store.getState().notice?.tone).toBe('error');
    const bool = store.addInput('boolean');
    store.addCondition(transition);
    expect(store.layer!.transitions[0].conditions[0]).toMatchObject({ inputId: bool, op: '==', value: true });
  });

  it('cambiar el input de una condición la adapta al tipo nuevo', () => {
    const { store, idle, hover } = setup();
    addEmptyMachine(store);
    const transition = store.connectStates(store.addState(idle, [0, 0]), store.addState(hover, [0, 0]))!;
    store.addInput('boolean');
    const level = store.addInput('number');
    const trig = store.addInput('trigger');
    store.addCondition(transition);
    const conditionId = store.layer!.transitions[0].conditions[0].id;
    store.updateCondition(transition, conditionId, { inputId: level });
    expect(store.layer!.transitions[0].conditions[0]).toMatchObject({ inputId: level, op: '==', value: 0 });
    store.updateCondition(transition, conditionId, { op: '>=', value: 3 });
    expect(store.layer!.transitions[0].conditions[0]).toMatchObject({ op: '>=', value: 3 });
    store.updateCondition(transition, conditionId, { inputId: trig });
    expect(store.layer!.transitions[0].conditions[0]).toEqual({ id: conditionId, inputId: trig });
    store.removeCondition(transition, conditionId);
    expect(store.layer!.transitions[0].conditions).toEqual([]);
  });

  it('borrar un input borra las condiciones que lo usan', () => {
    const { store, idle, hover } = setup();
    addEmptyMachine(store);
    const transition = store.connectStates(store.addState(idle, [0, 0]), store.addState(hover, [0, 0]))!;
    const bool = store.addInput('boolean');
    store.addCondition(transition);
    store.deleteInput(bool);
    expect(store.layer!.transitions[0].conditions).toEqual([]);
  });

  it('updateTransition cambia duration, exit time e interpolación', () => {
    const { store, idle, hover } = setup();
    addEmptyMachine(store);
    const transition = store.connectStates(store.addState(idle, [0, 0]), store.addState(hover, [0, 0]))!;
    store.updateTransition(transition, { duration: { value: 50, unit: 'percent' }, exitTime: { value: 300, unit: 'ms' }, interpolation: { type: 'hold' } });
    expect(store.layer!.transitions[0]).toMatchObject({ duration: { value: 50, unit: 'percent' }, exitTime: { value: 300, unit: 'ms' }, interpolation: { type: 'hold' } });
    store.updateTransition(transition, { exitTime: undefined });
    expect(store.layer!.transitions[0].exitTime).toBeUndefined();
  });
});

describe('listeners', () => {
  it('+ Listener usa la selección de Hierarchy o del Stage como target', () => {
    const { store, shapeId } = setup();
    addEmptyMachine(store);
    store.select([shapeId]);
    const id = store.addListener();
    expect(store.stateMachine!.listeners[0]).toMatchObject({ id, targetId: shapeId, event: 'pointerDown', actions: [] });
    expect(store.getState().graphSelection).toEqual({ kind: 'listener', id });
    store.select([]);
    store.addListener();
    expect(store.stateMachine!.listeners[1].targetId).toBeNull();
    store.setListenerTargetFromSelection(store.stateMachine!.listeners[1].id);
    expect(store.stateMachine!.listeners[1].targetId).toBeNull();
    store.select([shapeId]);
    store.setListenerTargetFromSelection(store.stateMachine!.listeners[1].id);
    expect(store.stateMachine!.listeners[1].targetId).toBe(shapeId);
  });

  it('una acción nueva depende del tipo del input y se puede cambiar', () => {
    const { store } = setup();
    addEmptyMachine(store);
    const trig = store.addInput('trigger');
    const listener = store.addListener();
    store.addListenerAction(listener);
    expect(store.stateMachine!.listeners[0].actions[0]).toMatchObject({ inputId: trig, type: 'fireTrigger' });
    const bool = store.addInput('boolean');
    const actionId = store.stateMachine!.listeners[0].actions[0].id;
    store.setListenerAction(listener, actionId, { inputId: bool, type: 'setBoolean', value: true });
    expect(store.stateMachine!.listeners[0].actions[0]).toEqual({ id: actionId, inputId: bool, type: 'setBoolean', value: true });
    store.updateListener(listener, { event: 'pointerEnter' });
    expect(store.stateMachine!.listeners[0].event).toBe('pointerEnter');
    store.removeListenerAction(listener, actionId);
    expect(store.stateMachine!.listeners[0].actions).toEqual([]);
  });

  it('borrar la forma deja al listener sin target', () => {
    const { store, shapeId } = setup();
    addEmptyMachine(store);
    store.select([shapeId]);
    store.addListener();
    store.select([shapeId]);
    store.deleteSelection();
    expect(store.stateMachine!.listeners[0].targetId).toBeNull();
  });
});

describe('reproducción de la State Machine', () => {
  /** Máquina Entry -> Idle -> (hover) -> Hover con un listener Pointer Enter / Exit sobre el rectángulo. */
  function playable() {
    const ctx = setup();
    const { store, idle, hover, shapeId } = ctx;
    addEmptyMachine(store);
    const idleState = store.addState(idle, [200, 60]);
    const hoverState = store.addState(hover, [400, 60]);
    store.connectStates(fixedState(store.layer!, 'entry').id, idleState);
    const toHover = store.connectStates(idleState, hoverState)!;
    const bool = store.addInput('boolean');
    store.addCondition(toHover);
    store.select([shapeId]);
    const enter = store.addListener();
    store.updateListener(enter, { event: 'pointerEnter' });
    store.addListenerAction(enter);
    return { ...ctx, idleState, hoverState, bool };
  }

  it('Play SM crea la instancia, avanza y pinta la pose', () => {
    const { store, idleState, shapeId } = playable();
    store.playStateMachine();
    expect(store.getState().smPlayback).not.toBeNull();
    store.advanceStateMachine(0);
    expect(store.getState().smPlayback!.snapshot.layers[0].stateId).toBe(idleState);
    expect(findNode(store.getState().smPlayback!.pose, shapeId)!.transform.x).toBe(100);
  });

  it('el puntero dispara los listeners y la máquina cambia de estado', () => {
    const { store, hoverState, bool } = playable();
    store.playStateMachine();
    store.advanceStateMachine(0);
    store.stateMachinePointer('move', [100, 100]);
    expect(store.getState().smPlayback!.snapshot.inputs[bool]).toBe(true);
    store.advanceStateMachine(0.016);
    expect(store.getState().smPlayback!.snapshot.layers[0].stateId).toBe(hoverState);
  });

  it('los inputs se cambian en vivo desde el panel', () => {
    const { store, hoverState, bool } = playable();
    store.playStateMachine();
    store.advanceStateMachine(0);
    store.setLiveInput(bool, true);
    store.advanceStateMachine(0.016);
    expect(store.getState().smPlayback!.snapshot.layers[0].stateId).toBe(hoverState);
  });

  it('Shift+Space la arranca y la para; editar el documento la para', () => {
    const { store } = playable();
    store.selectAnimation(store.artboard.animations[0].id);
    expect(press(store, { code: 'Space', shiftKey: true })).toBeDefined();
    expect(store.getState().smPlayback?.machineId).toBe(store.artboard.stateMachines[0].id);
    expect(store.getState().activeStateMachineId).toBe(store.artboard.stateMachines[0].id);
    press(store, { code: 'Space', shiftKey: true });
    expect(store.getState().smPlayback).toBeNull();
    store.playStateMachine();
    store.addInput('number');
    expect(store.getState().smPlayback).toBeNull();
  });

  it('Space con una State Machine seleccionada la reproduce en vez del timeline', () => {
    const { store } = playable();
    press(store, { code: 'Space' });
    expect(store.getState().smPlayback).not.toBeNull();
    expect(store.getState().playing).toBe(false);
  });

  it('sin State Machines Play SM avisa', () => {
    const { store } = setup();
    store.playStateMachine();
    expect(store.getState().smPlayback).toBeNull();
    expect(store.getState().notice?.tone).toBe('error');
  });
});

describe('selección múltiple de estados en el Graph', () => {
  function threeStates() {
    const { store } = setup();
    addEmptyMachine(store);
    const ids = [[100, 100], [300, 100], [500, 100]].map(([x, y]) => store.addState(null, [x, y]));
    return { store, ids };
  }

  it('selectGraphStates deja el último como selección principal y toggleGraphState suma o quita', () => {
    const { store, ids } = threeStates();
    store.selectGraphStates([ids[0], ids[1]]);
    expect(store.getState().graphStates).toEqual([ids[0], ids[1]]);
    expect(store.getState().graphSelection).toEqual({ kind: 'state', id: ids[1] });
    store.toggleGraphState(ids[2]);
    expect(store.getState().graphStates).toEqual([ids[0], ids[1], ids[2]]);
    store.toggleGraphState(ids[0]);
    expect(store.getState().graphStates).toEqual([ids[1], ids[2]]);
    store.selectGraph({ kind: 'state', id: ids[0] });
    expect(store.getState().graphStates).toEqual([ids[0]]);
  });

  it('moveStates mueve varios estados con un solo paso de deshacer', () => {
    const { store, ids } = threeStates();
    const before = store.layer!.states.filter((s) => ids.includes(s.id)).map((s) => s.position);
    store.beginTransaction();
    store.moveStates([{ id: ids[0], position: [110, 150] }, { id: ids[1], position: [310, 150] }]);
    store.moveStates([{ id: ids[0], position: [120, 200] }, { id: ids[1], position: [320, 200] }]);
    store.endTransaction();
    const position = (id: string) => store.layer!.states.find((s) => s.id === id)!.position;
    expect([position(ids[0]), position(ids[1]), position(ids[2])]).toEqual([[120, 200], [320, 200], before[2]]);
    store.undo();
    expect(ids.map(position)).toEqual(before);
  });

  it('Supr borra todos los estados seleccionados de una vez y un deshacer los devuelve', () => {
    const { store, ids } = threeStates();
    store.selectGraphStates([ids[0], ids[2]]);
    press(store, { code: 'Delete' });
    expect(store.layer!.states.some((s) => ids.includes(s.id))).toBe(true);
    expect(store.layer!.states.map((s) => s.id)).toEqual(expect.not.arrayContaining([ids[0], ids[2]]));
    expect(store.getState().graphStates).toEqual([]);
    store.undo();
    expect(store.layer!.states.map((s) => s.id)).toEqual(expect.arrayContaining(ids));
  });
});

describe('selección mezclada de estados y transiciones en el Graph', () => {
  function graph() {
    const { store } = setup();
    addEmptyMachine(store);
    const [a, b, c] = [[100, 100], [400, 100], [700, 100]].map(([x, y]) => store.addState(null, [x, y]));
    const t1 = store.connectStates(a, b)!;
    const t2 = store.connectStates(b, c)!;
    const entry = store.layer!.states.find((s) => s.kind === 'entry')!.id;
    return { store, a, b, c, t1, t2, entry };
  }

  it('selectGraphItems guarda estados y transiciones; la principal es el último estado o, sin estados, la última transición', () => {
    const { store, a, b, t1, t2 } = graph();
    store.selectGraphItems([a, b], [t1, t2]);
    expect(store.getState()).toMatchObject({ graphStates: [a, b], graphTransitions: [t1, t2], graphSelection: { kind: 'state', id: b } });
    store.selectGraphItems([], [t1, t2]);
    expect(store.getState().graphSelection).toEqual({ kind: 'transition', id: t2 });
    store.selectGraph({ kind: 'transition', id: t1 });
    expect(store.getState()).toMatchObject({ graphStates: [], graphTransitions: [t1] });
  });

  it('Shift: toggleGraphTransition y toggleGraphState suman y quitan sin tocar al otro conjunto', () => {
    const { store, a, b, t1, t2 } = graph();
    store.selectGraphItems([a], [t1]);
    store.toggleGraphTransition(t2);
    expect(store.getState().graphTransitions).toEqual([t1, t2]);
    store.toggleGraphTransition(t1);
    store.toggleGraphState(b);
    expect(store.getState()).toMatchObject({ graphStates: [a, b], graphTransitions: [t2] });
  });

  it('Supr borra lo seleccionado de golpe, deja Entry y un deshacer lo devuelve todo', () => {
    const { store, a, b, c, t1, t2, entry } = graph();
    const before = { states: store.layer!.states.length, transitions: store.layer!.transitions.length };
    store.selectGraphItems([entry, a], [t2]);
    press(store, { code: 'Delete' });
    const ids = store.layer!.states.map((s) => s.id);
    expect(ids).toContain(entry);
    expect(ids).not.toContain(a);
    expect(ids).toEqual(expect.arrayContaining([b, c]));
    // a se lleva t1 (era su salida) y t2 se borró por estar seleccionada
    expect(store.layer!.transitions.map((t) => t.id)).not.toEqual(expect.arrayContaining([t1]));
    expect(store.layer!.transitions.some((t) => t.id === t2)).toBe(false);
    expect(store.getState()).toMatchObject({ graphStates: [], graphTransitions: [], graphSelection: null });
    store.undo();
    expect(store.layer!.states).toHaveLength(before.states);
    expect(store.layer!.transitions).toHaveLength(before.transitions);
  });

  it('solo transiciones: se borran todas en una entrada de deshacer', () => {
    const { store, t1, t2 } = graph();
    store.selectGraphItems([], [t1, t2]);
    press(store, { code: 'Backspace' });
    expect(store.layer!.transitions.some((t) => t.id === t1 || t.id === t2)).toBe(false);
    store.undo();
    expect(store.layer!.transitions.map((t) => t.id)).toEqual(expect.arrayContaining([t1, t2]));
  });

  it('solo Entry, Any State y Exit: no se borra nada y se avisa', () => {
    const { store } = graph();
    const fixed = store.layer!.states.filter((s) => s.kind !== 'animation').map((s) => s.id);
    const count = store.layer!.states.length;
    store.selectGraphItems(fixed, []);
    store.deleteGraphSelection();
    expect(store.layer!.states).toHaveLength(count);
    expect(store.getState().notice?.text).toMatch(/no se borran/);
  });

  it('al mover un grupo de estados las transiciones siguen a sus estados (no cambian de extremos)', () => {
    const { store, a, b, t1 } = graph();
    store.selectGraphItems([a, b], [t1]);
    store.moveStates([{ id: a, position: [150, 160] }, { id: b, position: [450, 160] }]);
    const t = store.layer!.transitions.find((x) => x.id === t1)!;
    expect([t.fromId, t.toId]).toEqual([a, b]);
    expect(store.layer!.states.find((s) => s.id === a)!.position).toEqual([150, 160]);
  });

  it('updateTransitions cambia la duración de varias con un solo deshacer', () => {
    const { store, t1, t2 } = graph();
    store.updateTransitions([t1, t2], { duration: { value: 300, unit: 'ms' } });
    expect(store.layer!.transitions.filter((t) => [t1, t2].includes(t.id)).map((t) => t.duration.value)).toEqual([300, 300]);
    store.undo();
    expect(store.layer!.transitions.filter((t) => [t1, t2].includes(t.id)).map((t) => t.duration.value)).not.toContain(300);
  });
});
