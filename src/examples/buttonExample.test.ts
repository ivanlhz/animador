// El ejemplo del botón, ejecutado en el motor de la State Machine con el puntero.
import { describe, expect, it } from 'vitest';
import { StateMachineInstance } from '../engine/stateMachine';
import { findNode } from '../model/tree';
import { interactiveButtonExample } from './exampleDocuments';

function run() {
  const document = interactiveButtonExample();
  const artboard = document.artboards[0];
  const machine = artboard.stateMachines[0];
  const layer = machine.layers[0];
  const stateId = (name: string) => layer.states.find((s) => s.kind === 'animation' && s.name === name)!.id;
  const instance = new StateMachineInstance(artboard, machine);
  const current = () => instance.snapshot().layers[0].stateId;
  const button = () => findNode(instance.pose(), artboard.children[0].id)!;
  // 60 frames por segundo durante `seconds`.
  const play = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) instance.advance(1 / 60);
  };
  return { instance, current, stateId, button, play, machine };
}

describe('ejemplo del botón interactivo', () => {
  it('tiene Idle, Hover y Press, los inputs hover y press y los listeners Enter, Exit y Down', () => {
    const { machine } = run();
    expect(machine.inputs.map((i) => [i.name, i.type])).toEqual([
      ['hover', 'boolean'],
      ['press', 'trigger'],
    ]);
    expect(machine.listeners.map((l) => l.event)).toEqual(['pointerEnter', 'pointerExit', 'pointerDown']);
  });

  it('pasar el ratón, pulsar y salir recorre Idle, Hover, Press, Hover e Idle', () => {
    const { instance, current, stateId, button, play } = run();
    instance.advance(0);
    expect(current()).toBe(stateId('Idle'));
    instance.pointer('move', [10, 10]);
    play(0.2);
    expect(current()).toBe(stateId('Idle'));
    instance.pointer('move', [180, 120]);
    play(0.5);
    expect(current()).toBe(stateId('Hover'));
    expect(button().transform.scaleX).toBeCloseTo(1.08, 2);
    instance.pointer('down', [180, 120]);
    play(0.1);
    expect(current()).toBe(stateId('Press'));
    expect(button().transform.scaleX).toBeLessThan(1.08);
    play(0.5);
    expect(current()).toBe(stateId('Hover'));
    instance.pointer('move', [10, 10]);
    play(0.5);
    expect(current()).toBe(stateId('Idle'));
    expect(button().transform.scaleX).toBeLessThan(1.03);
  });

  it('pulsar durante la mezcla hacia Hover no pierde el press (Allow Exit During Transition)', () => {
    const { instance, current, stateId, play } = run();
    instance.advance(0);
    instance.pointer('move', [180, 120]);
    play(0.05); // la mezcla de 150 ms sigue en curso
    expect(instance.snapshot().layers[0].transitionId).not.toBeNull();
    instance.pointer('down', [180, 120]);
    play(0.05);
    expect(current()).toBe(stateId('Press'));
  });

  it('el borde redondeado del botón cuenta como zona de impacto y la esquina vacía no', () => {
    const { instance, current, stateId, play } = run();
    instance.advance(0);
    // El rectángulo de 200 x 64 con radio 32 va de x 80 a 280 y de y 88 a 152.
    instance.pointer('move', [82, 90]);
    play(0.3);
    expect(current()).toBe(stateId('Idle'));
    instance.pointer('move', [275, 120]);
    play(0.3);
    expect(current()).toBe(stateId('Hover'));
  });
});
