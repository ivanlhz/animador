import { describe, expect, it } from 'vitest';
import { createAnimation, createArtboard, createShape, createViewModel } from '../model/factory';
import { upsertKeyframe } from '../model/keyframes';
import { addTransition, createAnimationState, createInput, createLayer, createStateMachine, defaultCondition, fixedState } from '../model/stateMachine';
import { findNode } from '../model/tree';
import type { AnimatableProperty, Animation, Artboard, LoopMode, StateMachine, StateMachineLayer, StateTransition } from '../model/types';
import { addProperty, createProperty, defaultPropertyCondition } from '../model/viewModel';
import { StateMachineInstance } from './stateMachine';

/** Animación de 1 s (60 frames a 60 fps) que fija propiedades a un valor constante. */
function constantAnimation(name: string, nodeId: string, values: Partial<Record<AnimatableProperty, number>>, loop: LoopMode = 'loop'): Animation {
  const animation = createAnimation(name, { durationFrames: 60, fps: 60, loop });
  for (const [property, value] of Object.entries(values) as [AnimatableProperty, number][]) {
    for (const frame of [0, 60]) upsertKeyframe(animation, nodeId, property, { id: `${name}-${property}-${frame}`, frame, value, interpolation: { type: 'linear' } });
  }
  return animation;
}

interface Fixture {
  artboard: Artboard;
  machine: StateMachine;
  layer: StateMachineLayer;
  shapeId: string;
  /** Añade un estado con una animación constante y lo devuelve. */
  state: (name: string, values: Partial<Record<AnimatableProperty, number>>, loop?: LoopMode, layer?: StateMachineLayer) => string;
  connect: (fromId: string, toId: string, patch?: Partial<StateTransition>, layer?: StateMachineLayer) => StateTransition;
  entry: (layer?: StateMachineLayer) => string;
  any: (layer?: StateMachineLayer) => string;
  exit: (layer?: StateMachineLayer) => string;
}

function fixture(): Fixture {
  const artboard = createArtboard('Test', 400, 400);
  const shape = createShape({ kind: 'rectangle', width: 100, height: 100, cornerRadius: 0 }, { x: 50, y: 50 });
  artboard.children.push(shape);
  const machine = createStateMachine('SM');
  artboard.stateMachines.push(machine);
  const layer = machine.layers[0];
  return {
    artboard,
    machine,
    layer,
    shapeId: shape.id,
    state: (name, values, loop = 'loop', target = layer) => {
      const animation = constantAnimation(name, shape.id, values, loop);
      artboard.animations.push(animation);
      const state = createAnimationState(animation.id, name, [0, 0]);
      target.states.push(state);
      return state.id;
    },
    connect: (fromId, toId, patch = {}, target = layer) => Object.assign(addTransition(target, fromId, toId)!, patch),
    entry: (target = layer) => fixedState(target, 'entry').id,
    any: (target = layer) => fixedState(target, 'anyState').id,
    exit: (target = layer) => fixedState(target, 'exit').id,
  };
}

const x = (instance: StateMachineInstance, f: Fixture) => findNode(instance.pose(), f.shapeId)!.transform.x;
const y = (instance: StateMachineInstance, f: Fixture) => findNode(instance.pose(), f.shapeId)!.transform.y;
const current = (instance: StateMachineInstance) => instance.snapshot().layers[0].stateId;

describe('StateMachineInstance: estados y transiciones', () => {
  it('Entry pasa al primer estado en el primer advance y aplica su animación', () => {
    const f = fixture();
    const a = f.state('A', { x: 100 });
    f.connect(f.entry(), a);
    const instance = new StateMachineInstance(f.artboard, f.machine);
    expect(current(instance)).toBe(f.entry());
    expect(x(instance, f)).toBe(50);
    instance.advance(0);
    expect(current(instance)).toBe(a);
    expect(x(instance, f)).toBe(100);
  });

  it('una condición Boolean dispara la transición cuando se cumple', () => {
    const f = fixture();
    const hover = createInput('boolean', 'hover');
    f.machine.inputs.push(hover);
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200 });
    f.connect(f.entry(), a);
    f.connect(a, b, { conditions: [defaultCondition(hover)] });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0.1);
    expect(current(instance)).toBe(a);
    instance.setInput(hover.id, true);
    instance.advance(0.1);
    expect(current(instance)).toBe(b);
    expect(x(instance, f)).toBe(200);
  });

  it('las condiciones de una transición se combinan con AND', () => {
    const f = fixture();
    const hover = createInput('boolean', 'hover');
    const level = createInput('number', 'level');
    f.machine.inputs.push(hover, level);
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200 });
    f.connect(f.entry(), a);
    f.connect(a, b, { conditions: [defaultCondition(hover), { id: 'c', inputId: level.id, op: '>=', value: 3 }] });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.setInput(hover.id, true);
    instance.setInput(level.id, 2);
    instance.advance(0.1);
    expect(current(instance)).toBe(a);
    instance.setInput(level.id, 3);
    instance.advance(0.1);
    expect(current(instance)).toBe(b);
  });

  it('los seis operadores de Number y los dos de Boolean', () => {
    const f = fixture();
    const n = createInput('number', 'n');
    const flag = createInput('boolean', 'flag');
    f.machine.inputs.push(n, flag);
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.setInput(n.id, 5);
    const check = (op: '==' | '!=' | '>' | '>=' | '<' | '<=', value: number) => instance.conditionHolds({ id: 'c', inputId: n.id, op, value });
    expect([check('==', 5), check('!=', 5), check('>', 4), check('>=', 5), check('<', 5), check('<=', 5)]).toEqual([true, false, true, true, false, true]);
    expect(instance.conditionHolds({ id: 'c', inputId: flag.id, op: '==', value: false })).toBe(true);
    expect(instance.conditionHolds({ id: 'c', inputId: flag.id, op: '!=', value: false })).toBe(false);
  });

  it('entre varias transiciones permitidas gana la primera de la lista', () => {
    const f = fixture();
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200 });
    const c = f.state('C', { x: 300 });
    f.connect(f.entry(), a);
    f.connect(a, c);
    f.connect(a, b);
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0);
    expect(current(instance)).toBe(c);
  });

  it('Any State se evalúa antes que el estado actual', () => {
    const f = fixture();
    const press = createInput('trigger', 'press');
    f.machine.inputs.push(press);
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200 });
    const c = f.state('C', { x: 300 });
    f.connect(f.entry(), a);
    f.connect(a, c, { conditions: [defaultCondition(press)] });
    f.connect(f.any(), b, { conditions: [defaultCondition(press)] });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0);
    instance.fireTrigger(press.id);
    instance.advance(0.016);
    expect(current(instance)).toBe(b);
  });

  it('Any State no reinicia el estado en el que ya está', () => {
    const f = fixture();
    const go = createInput('boolean', 'go');
    f.machine.inputs.push(go);
    const a = f.state('A', { x: 100 });
    f.connect(f.any(), a, { conditions: [defaultCondition(go)] });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.setInput(go.id, true);
    instance.advance(0);
    instance.advance(0.4);
    expect(current(instance)).toBe(a);
    expect(instance.snapshot().layers[0].time).toBeCloseTo(0.4);
  });

  it('Exit detiene la layer y deja la última pose', () => {
    const f = fixture();
    const a = f.state('A', { x: 100 }, 'oneShot');
    f.connect(f.entry(), a);
    f.connect(a, f.exit(), { exitTime: { value: 100, unit: 'percent' } });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    // Como en Rive, el frame que sale de Entry no suma tiempo al estado nuevo.
    instance.advance(0.5);
    instance.advance(0.5);
    expect(current(instance)).toBe(a);
    instance.advance(0.6);
    expect(current(instance)).toBe(f.exit());
    instance.advance(1);
    expect(x(instance, f)).toBe(100);
  });

  it('el último fotograma de un One Shot se aplica antes de salir a Exit en el mismo advance', () => {
    const f = fixture();
    const ramp = createAnimation('Rampa', { durationFrames: 60, fps: 60, loop: 'oneShot' });
    upsertKeyframe(ramp, f.shapeId, 'y', { id: 'r0', frame: 0, value: 0, interpolation: { type: 'linear' } });
    upsertKeyframe(ramp, f.shapeId, 'y', { id: 'r1', frame: 60, value: 600, interpolation: { type: 'linear' } });
    f.artboard.animations.push(ramp);
    const state = createAnimationState(ramp.id, 'Rampa', [0, 0]);
    f.layer.states.push(state);
    f.connect(f.entry(), state.id);
    f.connect(state.id, f.exit(), { exitTime: { value: 100, unit: 'percent' } });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0);
    instance.advance(0.9);
    expect(y(instance, f)).toBeCloseTo(540);
    // Este advance llega al final (1 s) y sale a Exit: Rive aplica el estado antes de buscar transiciones.
    instance.advance(0.1);
    expect(current(instance)).toBe(f.exit());
    expect(y(instance, f)).toBeCloseTo(600);
  });

  describe('tiempo derramado (m_spilledTime de Rive)', () => {
    /** Estados A y B con una rampa de 1 s: A sube y de 0 a 600 y B sube x de 0 a 1200. */
    function ramps(loopA: LoopMode, speedB = 1) {
      const f = fixture();
      const rampA = createAnimation('RampaA', { durationFrames: 60, fps: 60, loop: loopA });
      upsertKeyframe(rampA, f.shapeId, 'y', { id: 'a0', frame: 0, value: 0, interpolation: { type: 'linear' } });
      upsertKeyframe(rampA, f.shapeId, 'y', { id: 'a1', frame: 60, value: 600, interpolation: { type: 'linear' } });
      const rampB = createAnimation('RampaB', { durationFrames: 60, fps: 60, loop: 'loop' });
      upsertKeyframe(rampB, f.shapeId, 'x', { id: 'b0', frame: 0, value: 0, interpolation: { type: 'linear' } });
      upsertKeyframe(rampB, f.shapeId, 'x', { id: 'b1', frame: 60, value: 1200, interpolation: { type: 'linear' } });
      f.artboard.animations.push(rampA, rampB);
      const a = createAnimationState(rampA.id, 'A', [0, 0]);
      const b = createAnimationState(rampB.id, 'B', [0, 0]);
      b.speed = speedB;
      f.layer.states.push(a, b);
      f.connect(f.entry(), a.id);
      return { f, a, b };
    }

    it('un One Shot que acaba a mitad de un advance le pasa lo que le sobró al estado nuevo', () => {
      const { f, a, b } = ramps('oneShot');
      f.connect(a.id, b.id, { exitTime: { value: 100, unit: 'percent' } });
      const instance = new StateMachineInstance(f.artboard, f.machine);
      instance.advance(0);
      instance.advance(0.95);
      instance.advance(0.1);
      expect(current(instance)).toBe(b.id);
      // A llegó al final con 0,05 s de sobra: B ya lleva 0,05 s (60 de 1200).
      expect(x(instance, f)).toBeCloseTo(60);
    });

    it('lo que se derrama se multiplica por la velocidad del estado nuevo', () => {
      const { f, a, b } = ramps('oneShot', 2);
      f.connect(a.id, b.id, { exitTime: { value: 100, unit: 'percent' } });
      const instance = new StateMachineInstance(f.artboard, f.machine);
      instance.advance(0);
      instance.advance(0.95);
      instance.advance(0.1);
      expect(x(instance, f)).toBeCloseTo(120);
    });

    it('un Loop que da la vuelta en el advance en que sale deja a B lo que pasó de la vuelta', () => {
      const { f, a, b } = ramps('loop');
      const go = createInput('boolean', 'go');
      f.machine.inputs.push(go);
      f.connect(a.id, b.id, { conditions: [defaultCondition(go)] });
      const instance = new StateMachineInstance(f.artboard, f.machine);
      instance.advance(0);
      instance.advance(0.9);
      instance.setInput(go.id, true);
      instance.advance(0.3);
      expect(current(instance)).toBe(b.id);
      // A dio la vuelta con 0,2 s de sobra.
      expect(x(instance, f)).toBeCloseTo(240);
    });

    it('si A no llegó al final no hay nada que derramar, y salir de Entry tampoco suma tiempo', () => {
      const { f, a, b } = ramps('oneShot');
      const go = createInput('boolean', 'go');
      f.machine.inputs.push(go);
      f.connect(a.id, b.id, { conditions: [defaultCondition(go)] });
      const instance = new StateMachineInstance(f.artboard, f.machine);
      instance.advance(0.4);
      expect(y(instance, f)).toBeCloseTo(0);
      instance.setInput(go.id, true);
      instance.advance(0.3);
      expect(x(instance, f)).toBeCloseTo(0);
    });
  });

  it('un estado sin animación no aplica nada', () => {
    const f = fixture();
    const empty = createAnimationState(null, 'Vacío', [0, 0]);
    f.layer.states.push(empty);
    f.connect(f.entry(), empty.id);
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0.5);
    expect(current(instance)).toBe(empty.id);
    expect(x(instance, f)).toBe(50);
  });

  it('el valor por defecto de los inputs se carga al crear la instancia', () => {
    const f = fixture();
    f.machine.inputs.push({ id: 'b', name: 'b', type: 'boolean', defaultValue: true }, { id: 'n', name: 'n', type: 'number', defaultValue: 7 });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    expect(instance.getInput('b')).toBe(true);
    expect(instance.getInput('n')).toBe(7);
  });
});

describe('StateMachineInstance: triggers', () => {
  it('un trigger se consume al final del frame aunque ninguna transición lo use', () => {
    const f = fixture();
    const press = createInput('trigger', 'press');
    f.machine.inputs.push(press);
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200 });
    f.connect(f.entry(), a);
    // La transición espera a la mitad de A: el trigger llega antes y se pierde.
    f.connect(a, b, { conditions: [defaultCondition(press)], exitTime: { value: 500, unit: 'ms' } });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0.1);
    instance.fireTrigger(press.id);
    expect(instance.getInput(press.id)).toBe(true);
    instance.advance(0.1);
    expect(instance.getInput(press.id)).toBe(false);
    instance.advance(0.5);
    expect(current(instance)).toBe(a);
  });

  it('un trigger dispara una sola vez', () => {
    const f = fixture();
    const press = createInput('trigger', 'press');
    f.machine.inputs.push(press);
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200 });
    f.connect(f.entry(), a);
    f.connect(a, b, { conditions: [defaultCondition(press)] });
    f.connect(b, a, { conditions: [defaultCondition(press)] });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0);
    instance.fireTrigger(press.id);
    instance.advance(0.016);
    // B -> A también pide el trigger, pero ya se gastó: no hay ida y vuelta en el mismo frame.
    expect(current(instance)).toBe(b);
    instance.advance(0.016);
    expect(current(instance)).toBe(b);
  });
});

describe('StateMachineInstance: exit time', () => {
  it('en ms espera a que el estado origen llegue a ese tiempo', () => {
    const f = fixture();
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200 });
    f.connect(f.entry(), a);
    f.connect(a, b, { exitTime: { value: 500, unit: 'ms' } });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0);
    instance.advance(0.3);
    expect(current(instance)).toBe(a);
    instance.advance(0.3);
    expect(current(instance)).toBe(b);
  });

  it('en % de una animación en bucle cuenta desde la vuelta en curso (regla de Rive)', () => {
    const f = fixture();
    const hover = createInput('boolean', 'hover');
    f.machine.inputs.push(hover);
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200 });
    f.connect(f.entry(), a);
    f.connect(a, b, { conditions: [defaultCondition(hover)], exitTime: { value: 50, unit: 'percent' } });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0);
    instance.advance(1.2);
    instance.setInput(hover.id, true);
    instance.advance(0.1); // 1.3 s: la vuelta en curso pide 1.5 s
    expect(current(instance)).toBe(a);
    instance.advance(0.25); // 1.55 s
    expect(current(instance)).toBe(b);
  });

  it('la speed del estado acelera el reloj que mide el exit time', () => {
    const f = fixture();
    const a = f.state('A', { x: 100 }, 'oneShot');
    const b = f.state('B', { x: 200 });
    const stateA = f.layer.states.find((s) => s.id === a);
    if (stateA?.kind === 'animation') stateA.speed = 2;
    f.connect(f.entry(), a);
    f.connect(a, b, { exitTime: { value: 100, unit: 'percent' } });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0);
    instance.advance(0.45);
    expect(current(instance)).toBe(a);
    instance.advance(0.1);
    expect(current(instance)).toBe(b);
  });
});

describe('StateMachineInstance: exit time con speed negativa', () => {
  // Rive suma |delta| (m_totalTime += abs(deltaSeconds)): el exit time mide lo reproducido en el sentido de la reproducción.
  const build = (stateSpeed: number, animationSpeed: number) => {
    const f = fixture();
    const a = f.state('A', { x: 100 }, 'oneShot');
    const b = f.state('B', { x: 200 });
    const stateA = f.layer.states.find((s) => s.id === a);
    if (stateA?.kind === 'animation') stateA.speed = stateSpeed;
    f.artboard.animations.find((anim) => anim.name === 'A')!.speed = animationSpeed;
    f.connect(f.entry(), a);
    f.connect(a, b, { exitTime: { value: 100, unit: 'percent' } });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0);
    return { instance, a, b };
  };

  it.each([
    ['speed del estado', -1, 1],
    ['Playback Speed de la animación', 1, -1],
    ['la speed del estado y la Playback Speed', -2, -1],
  ])('con %s negativa el exit time se cumple al reproducir la duración', (_name, stateSpeed, animationSpeed) => {
    const { instance, a, b } = build(stateSpeed, animationSpeed);
    const seconds = 1 / Math.abs(stateSpeed * animationSpeed);
    instance.advance(seconds * 0.6);
    expect(current(instance)).toBe(a);
    instance.advance(seconds * 0.5);
    expect(current(instance)).toBe(b);
  });
});

describe('StateMachineInstance: varios cambios de estado en un frame', () => {
  it('A -> B sin condiciones y B -> C con trigger llegan a C en el mismo frame (rive-runtime actual, sin ignoreTriggers)', () => {
    const f = fixture();
    const press = createInput('trigger', 'press');
    f.machine.inputs.push(press);
    const go = createInput('boolean', 'go');
    f.machine.inputs.push(go);
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200 });
    const c = f.state('C', { x: 300 });
    f.connect(f.entry(), a);
    f.connect(a, b, { conditions: [defaultCondition(go)] });
    f.connect(b, c, { conditions: [defaultCondition(press)] });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0);
    instance.setInput(go.id, true);
    instance.fireTrigger(press.id);
    instance.advance(0.016);
    expect(current(instance)).toBe(c);
  });
});

describe('StateMachineInstance: mezcla', () => {
  it('mezcla lineal durante la duración en ms', () => {
    const f = fixture();
    const go = createInput('boolean', 'go');
    f.machine.inputs.push(go);
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200 });
    f.connect(f.entry(), a);
    const transition = f.connect(a, b, { conditions: [defaultCondition(go)], duration: { value: 1000, unit: 'ms' } });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0);
    instance.setInput(go.id, true);
    instance.advance(0);
    expect(instance.snapshot().layers[0]).toMatchObject({ stateId: b, fromStateId: a, transitionId: transition.id, mix: 0 });
    expect(x(instance, f)).toBeCloseTo(100);
    instance.advance(0.5);
    expect(x(instance, f)).toBeCloseTo(150);
    instance.advance(0.5);
    expect(x(instance, f)).toBeCloseTo(200);
    expect(instance.snapshot().layers[0].transitionId).toBeNull();
  });

  it('la duración en % se mide sobre la animación del estado origen', () => {
    const f = fixture();
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200 });
    f.connect(f.entry(), a);
    f.connect(a, b, { duration: { value: 50, unit: 'percent' } });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0); // Entry -> A -> B en el mismo frame
    instance.advance(0.25);
    expect(x(instance, f)).toBeCloseTo(150);
  });

  it('la interpolación Cubic curva la mezcla y Hold la retiene hasta el final', () => {
    const f = fixture();
    const go = createInput('boolean', 'go');
    f.machine.inputs.push(go);
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200 });
    f.connect(f.entry(), a);
    const transition = f.connect(a, b, { conditions: [defaultCondition(go)], duration: { value: 1000, unit: 'ms' }, interpolation: { type: 'cubic', x1: 0.42, y1: 0, x2: 1, y2: 1 } });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0);
    instance.setInput(go.id, true);
    instance.advance(0);
    instance.advance(0.5);
    expect(x(instance, f)).toBeLessThan(140);
    transition.interpolation = { type: 'hold' };
    const held = new StateMachineInstance(f.artboard, f.machine);
    held.advance(0);
    held.setInput(go.id, true);
    held.advance(0);
    held.advance(0.9);
    expect(x(held, f)).toBeCloseTo(100);
    held.advance(0.1);
    expect(x(held, f)).toBeCloseTo(200);
  });

  it('lo que solo anima el destino se mezcla desde su valor al empezar la transición, sin acumular entre frames', () => {
    const f = fixture();
    const go = createInput('boolean', 'go');
    f.machine.inputs.push(go);
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200, y: 300 });
    f.connect(f.entry(), a);
    f.connect(a, b, { conditions: [defaultCondition(go)], duration: { value: 1000, unit: 'ms' } });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0);
    instance.setInput(go.id, true);
    instance.advance(0);
    // Diez frames hasta la mitad: lineal es 50 + (300 - 50) * 0.5 = 175; acumulando saldría más.
    for (let i = 0; i < 10; i++) instance.advance(0.05);
    expect(y(instance, f)).toBeCloseTo(175);
    for (let i = 0; i < 10; i++) instance.advance(0.05);
    expect(y(instance, f)).toBeCloseTo(300);
  });

  it('lo que solo anima el origen conserva su último valor (Rive no lo devuelve al diseño)', () => {
    const f = fixture();
    const go = createInput('boolean', 'go');
    f.machine.inputs.push(go);
    const a = f.state('A', { x: 100, y: 300 });
    const b = f.state('B', { x: 200 });
    f.connect(f.entry(), a);
    f.connect(a, b, { conditions: [defaultCondition(go)], duration: { value: 1000, unit: 'ms' } });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0);
    instance.setInput(go.id, true);
    instance.advance(0);
    instance.advance(0.5);
    expect(y(instance, f)).toBe(300);
    instance.advance(0.6);
    expect(current(instance)).toBe(b);
    expect(y(instance, f)).toBe(300);
  });

  it('una transición instantánea deja lo que animaba el origen (Rive no prepara reset sin duración)', () => {
    const f = fixture();
    const a = f.state('A', { x: 100, y: 300 });
    const b = f.state('B', { x: 200 });
    f.connect(f.entry(), a);
    f.connect(a, b, { exitTime: { value: 100, unit: 'ms' } });
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0);
    instance.advance(0.2);
    expect(current(instance)).toBe(b);
    expect(y(instance, f)).toBe(300);
  });

  it('durante la mezcla no se evalúan otras transiciones salvo Allow Exit During Transition', () => {
    const build = (allow: boolean) => {
      const f = fixture();
      const go = createInput('boolean', 'go');
      f.machine.inputs.push(go);
      const a = f.state('A', { x: 100 });
      const b = f.state('B', { x: 200 });
      f.connect(f.entry(), a);
      f.connect(a, b, { conditions: [defaultCondition(go)], duration: { value: 1000, unit: 'ms' }, allowExitDuringTransition: allow });
      f.connect(b, a, { conditions: [{ id: 'c', inputId: go.id, op: '==', value: false }] });
      const instance = new StateMachineInstance(f.artboard, f.machine);
      instance.advance(0);
      instance.setInput(go.id, true);
      instance.advance(0.1);
      instance.setInput(go.id, false);
      instance.advance(0.1);
      return { instance, a, b };
    };
    const blocked = build(false);
    expect(current(blocked.instance)).toBe(blocked.b);
    blocked.instance.advance(1);
    expect(current(blocked.instance)).toBe(blocked.a);
    const early = build(true);
    expect(current(early.instance)).toBe(early.a);
  });
});

describe('StateMachineInstance: varias layers', () => {
  it('cada layer aplica su animación y la de abajo gana en conflicto', () => {
    const f = fixture();
    const second = createLayer('Layer 2');
    f.machine.layers.push(second);
    const a = f.state('A', { x: 100, rotation: 45 });
    const b = f.state('B', { x: 200, opacity: 0.5 }, 'loop', second);
    f.connect(f.entry(), a);
    f.connect(f.entry(second), b, {}, second);
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0.1);
    const node = findNode(instance.pose(), f.shapeId)!;
    expect(node.transform).toMatchObject({ x: 200, rotation: 45, opacity: 0.5 });
    expect(instance.snapshot().layers.map((l) => l.stateId)).toEqual([a, b]);
  });

  it('una layer en Exit mantiene lo suyo mientras la otra sigue', () => {
    const f = fixture();
    const second = createLayer('Layer 2');
    f.machine.layers.push(second);
    const a = f.state('A', { rotation: 45 }, 'oneShot');
    const b = f.state('B', { x: 200 }, 'loop', second);
    f.connect(f.entry(), a);
    f.connect(a, f.exit(), { exitTime: { value: 100, unit: 'percent' } });
    f.connect(f.entry(second), b, {}, second);
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0);
    instance.advance(1.5);
    expect(instance.snapshot().layers[0].stateId).toBe(f.exit());
    expect(findNode(instance.pose(), f.shapeId)!.transform).toMatchObject({ x: 200, rotation: 45 });
  });

  it('no muta el artboard de diseño', () => {
    const f = fixture();
    const a = f.state('A', { x: 100 });
    f.connect(f.entry(), a);
    const before = structuredClone(f.artboard);
    const instance = new StateMachineInstance(f.artboard, f.machine);
    instance.advance(0.5);
    expect(f.artboard).toEqual(before);
  });
});

describe('StateMachineInstance: listeners y puntero', () => {
  const setup = () => {
    const f = fixture();
    const hover = createInput('boolean', 'hover');
    const press = createInput('trigger', 'press');
    const count = createInput('number', 'count');
    f.machine.inputs.push(hover, press, count);
    f.machine.listeners.push(
      { id: 'enter', name: 'Enter', targetId: f.shapeId, event: 'pointerEnter', actions: [{ id: 'a1', inputId: hover.id, type: 'setBoolean', value: true }] },
      { id: 'exit', name: 'Exit', targetId: f.shapeId, event: 'pointerExit', actions: [{ id: 'a2', inputId: hover.id, type: 'setBoolean', value: false }] },
      { id: 'down', name: 'Down', targetId: f.shapeId, event: 'pointerDown', actions: [{ id: 'a3', inputId: press.id, type: 'fireTrigger' }] },
      { id: 'click', name: 'Click', targetId: f.shapeId, event: 'click', actions: [{ id: 'a4', inputId: count.id, type: 'setNumber', value: 9 }] },
      { id: 'up', name: 'Up', targetId: f.shapeId, event: 'pointerUp', actions: [{ id: 'a5', inputId: hover.id, type: 'toggleBoolean' }] },
    );
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200 });
    f.connect(f.entry(), a);
    f.connect(a, b, { conditions: [defaultCondition(hover)] });
    return { f, hover, press, count, a, b, instance: new StateMachineInstance(f.artboard, f.machine) };
  };

  it('Pointer Enter y Exit siguen al puntero sobre la geometría de la pose actual', () => {
    const { instance, hover, b } = setup();
    instance.advance(0);
    // En la pose la forma está en x = 100 (A): el rectángulo de 100 va de 50 a 150.
    expect(instance.pointer('move', [20, 50])).toEqual([]);
    expect(instance.pointer('move', [140, 50])).toEqual(['enter']);
    expect(instance.getInput(hover.id)).toBe(true);
    instance.advance(0.016);
    expect(current(instance)).toBe(b);
    // Ahora está en x = 200 (de 150 a 250): el puntero en 120 queda fuera.
    expect(instance.pointer('move', [120, 50])).toEqual(['exit']);
    expect(instance.getInput(hover.id)).toBe(false);
  });

  it('Down dispara el trigger, Up alterna un Boolean y Click pide Down y Up sobre el target', () => {
    const { instance, press, count, hover } = setup();
    instance.advance(0);
    expect(instance.pointer('down', [100, 50])).toEqual(['enter', 'down']);
    expect(instance.getInput(press.id)).toBe(true);
    expect(instance.pointer('up', [100, 50])).toEqual(['up', 'click']);
    expect(instance.getInput(count.id)).toBe(9);
    expect(instance.getInput(hover.id)).toBe(false);
    instance.setInput(count.id, 0);
    instance.pointer('down', [300, 300]);
    expect(instance.pointer('up', [100, 50])).toEqual(['enter', 'up']);
    expect(instance.getInput(count.id)).toBe(0);
  });

  it('leave saca el puntero de todos los targets', () => {
    const { instance, hover } = setup();
    instance.advance(0);
    instance.pointer('move', [100, 50]);
    expect(instance.pointer('leave')).toEqual(['exit']);
    expect(instance.getInput(hover.id)).toBe(false);
  });

  it('un listener sin target no hace nada', () => {
    const { instance, f } = setup();
    f.machine.listeners.forEach((l) => (l.targetId = null));
    const empty = new StateMachineInstance(f.artboard, f.machine);
    empty.advance(0);
    expect(empty.pointer('down', [100, 50])).toEqual([]);
    expect(instance).toBeDefined();
  });
});

describe('StateMachineInstance: Data Binding (propiedades del View Model)', () => {
  /** Máquina con un View Model (bool, num, label, mode, trig) cuya instancia es la activa. */
  function bound() {
    const f = fixture();
    const viewModel = createViewModel('ViewModel1');
    const bool = addProperty(viewModel, createProperty('boolean', 'isHover'));
    const num = addProperty(viewModel, createProperty('number', 'num'));
    const label = addProperty(viewModel, createProperty('string', 'label'));
    const mode = addProperty(viewModel, createProperty('enum', 'mode'));
    const trig = addProperty(viewModel, createProperty('trigger', 'trig'));
    const instance = viewModel.instances[0];
    const start = () => new StateMachineInstance(f.artboard, f.machine, { viewModel, instance });
    return { f, viewModel, instance, bool, num, label, mode, trig, start };
  }

  it('una condición Boolean sobre la propiedad dispara la transición al cambiar el valor', () => {
    const { f, bool, start } = bound();
    const idle = f.state('Idle', { x: 100 });
    const hover = f.state('Hover', { x: 200 });
    f.connect(f.entry(), idle);
    f.connect(idle, hover, { conditions: [defaultPropertyCondition(bool)] });
    f.connect(hover, idle, { conditions: [{ ...defaultPropertyCondition(bool), value: false }] });
    const machine = start();
    machine.advance(0.1);
    expect(current(machine)).toBe(idle);
    machine.setProperty(bool.id, true);
    machine.advance(0.1);
    expect(current(machine)).toBe(hover);
    expect(x(machine, f)).toBe(200);
    machine.setProperty(bool.id, false);
    machine.advance(0.1);
    expect(current(machine)).toBe(idle);
  });

  it('arranca con los valores de la instancia activa', () => {
    const { f, bool, instance, start } = bound();
    instance.values[bool.id] = true;
    const idle = f.state('Idle', { x: 100 });
    const hover = f.state('Hover', { x: 200 });
    f.connect(f.entry(), idle);
    f.connect(idle, hover, { conditions: [defaultPropertyCondition(bool)] });
    const machine = start();
    machine.advance(0);
    expect(current(machine)).toBe(hover);
    expect(machine.getProperty(bool.id)).toBe(true);
  });

  it('Number compara con los seis operadores; String y Enum con == y !=', () => {
    const { f, num, label, mode, start } = bound();
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200 });
    f.connect(f.entry(), a);
    f.connect(a, b, {
      conditions: [
        { id: 'n', propertyId: num.id, op: '>', value: 50 },
        { id: 's', propertyId: label.id, op: '==', value: 'ok' },
        { id: 'e', propertyId: mode.id, op: '!=', value: 'Option 1' },
      ],
    });
    const machine = start();
    machine.advance(0);
    machine.setProperty(num.id, 51);
    machine.setProperty(label.id, 'ok');
    machine.advance(0.1);
    expect(current(machine)).toBe(a);
    machine.setProperty(mode.id, 'Option 2');
    machine.advance(0.1);
    expect(current(machine)).toBe(b);
  });

  it('setProperty ajusta el tipo y un Enum solo acepta sus opciones', () => {
    const { num, mode, bool, trig, start } = bound();
    const machine = start();
    machine.setProperty(num.id, '7');
    machine.setProperty(mode.id, 'no existe');
    machine.setProperty(bool.id, 1);
    machine.setProperty(trig.id, true);
    expect(machine.getProperty(num.id)).toBe(7);
    expect(machine.getProperty(mode.id)).toBe('Option 1');
    expect(machine.getProperty(bool.id)).toBe(true);
    expect(machine.getProperty(trig.id)).toBe(false);
  });

  it('un Trigger del View Model se consume como el de un Input: una vez por layer y frame, y se apaga al final del advance', () => {
    const { f, trig, start } = bound();
    const second = createLayer('click');
    f.machine.layers.push(second);
    const a = f.state('A', { x: 100 });
    const b = f.state('B', { x: 200 });
    f.connect(f.entry(), a);
    f.connect(a, b, { conditions: [defaultPropertyCondition(trig)] });
    f.connect(b, a, { conditions: [defaultPropertyCondition(trig)] });
    const c = f.state('C', { rotation: 30 }, 'loop', second);
    f.connect(f.entry(second), c, { conditions: [defaultPropertyCondition(trig)] }, second);
    const machine = start();
    machine.advance(0);
    machine.fireProperty(trig.id);
    expect(machine.getProperty(trig.id)).toBe(true);
    machine.advance(0.016);
    // Las dos layers lo usan en el mismo frame, pero A -> B -> A no: ya se gastó en la primera.
    expect(machine.snapshot().layers.map((l) => l.stateId)).toEqual([b, c]);
    expect(machine.getProperty(trig.id)).toBe(false);
    machine.advance(0.016);
    expect(current(machine)).toBe(b);
  });

  it('fireProperty no hace nada sobre una propiedad que no es Trigger', () => {
    const { bool, start } = bound();
    const machine = start();
    machine.fireProperty(bool.id);
    expect(machine.getProperty(bool.id)).toBe(false);
  });

  it('una condición con una propiedad ajena al View Model del artboard no se cumple', () => {
    const { f, start } = bound();
    const a = f.state('A', { x: 100 });
    f.connect(f.entry(), a, { conditions: [{ id: 'x', propertyId: 'vmprop_otro', op: '==', value: true }] });
    const machine = start();
    machine.advance(0.1);
    expect(current(machine)).toBe(f.entry());
    const noData = new StateMachineInstance(f.artboard, f.machine);
    noData.advance(0.1);
    expect(current(noData)).toBe(f.entry());
  });

  it('View Model Change en los listeners: fijar, alternar, poner un número y disparar', () => {
    const { f, bool, num, trig, start } = bound();
    f.machine.listeners.push(
      { id: 'enter', name: 'enter', targetId: f.shapeId, event: 'pointerEnter', actions: [{ id: 'a1', propertyId: bool.id, type: 'setProperty', value: true }] },
      { id: 'exit', name: 'exit', targetId: f.shapeId, event: 'pointerExit', actions: [{ id: 'a2', propertyId: bool.id, type: 'setProperty', value: false }] },
      {
        id: 'down',
        name: 'click trig',
        targetId: f.shapeId,
        event: 'pointerDown',
        actions: [
          { id: 'a3', propertyId: trig.id, type: 'fireProperty' },
          { id: 'a4', propertyId: num.id, type: 'setProperty', value: 9 },
        ],
      },
      { id: 'up', name: 'up', targetId: f.shapeId, event: 'pointerUp', actions: [{ id: 'a5', propertyId: bool.id, type: 'toggleProperty' }] },
    );
    const machine = start();
    machine.advance(0);
    expect(machine.pointer('move', [50, 50])).toEqual(['enter']);
    expect(machine.getProperty(bool.id)).toBe(true);
    expect(machine.pointer('down', [50, 50])).toEqual(['down']);
    expect(machine.getProperty(trig.id)).toBe(true);
    expect(machine.getProperty(num.id)).toBe(9);
    machine.pointer('up', [50, 50]);
    expect(machine.getProperty(bool.id)).toBe(false);
    expect(machine.pointer('move', [300, 300])).toEqual(['exit']);
    expect(machine.getProperty(bool.id)).toBe(false);
  });

  it('la foto incluye los valores de las propiedades (los Trigger, apagados tras el advance)', () => {
    const { bool, num, label, mode, trig, start } = bound();
    const machine = start();
    machine.setProperty(num.id, 3);
    machine.fireProperty(trig.id);
    expect(machine.snapshot().properties).toEqual({ [bool.id]: false, [num.id]: 3, [label.id]: '', [mode.id]: 'Option 1', [trig.id]: true });
    machine.advance(0.016);
    expect(machine.snapshot().properties[trig.id]).toBe(false);
  });
});
