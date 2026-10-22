// El gato de F73 en el motor propio: las pupilas siguen al puntero dentro del radio de su ojo.
import { describe, expect, it } from 'vitest';
import { StateMachineInstance } from '../engine/stateMachine';
import { walkNodes } from '../model/tree';
import { worldMatrixOf } from '../render/scene';
import { exportRiv } from '../export/riv/serialize';
import { GATO_OJOS, gatoOjosExample } from './gatoOjosExample';

function run() {
  const document = gatoOjosExample();
  const artboard = document.artboards[0];
  const ids = new Map<string, string>();
  walkNodes(artboard.children, (node) => ids.set(node.name, node.id));
  const instance = new StateMachineInstance(artboard, artboard.stateMachines[0]);
  instance.advance(0);
  const position = (name: string): [number, number] => {
    const m = worldMatrixOf(instance.pose(), ids.get(name)!)!;
    return [m[4], m[5]];
  };
  return { document, artboard, instance, position };
}

describe('ejemplo del gato con ojos que siguen al ratón', () => {
  it('tiene una State Machine con un Pointer Move sobre la zona y un Align Target por pupila', () => {
    const { artboard } = run();
    const [machine] = artboard.stateMachines;
    expect(machine.listeners).toHaveLength(1);
    expect(machine.listeners[0]).toMatchObject({ event: 'pointerMove', name: GATO_OJOS.listener });
    expect(machine.listeners[0].actions.map((a) => a.type)).toEqual(['alignTarget', 'alignTarget']);
  });

  it('en reposo las pupilas están en el centro de su ojo', () => {
    const { position } = run();
    for (const eye of GATO_OJOS.eyes) expect(position(eye.pupil)).toEqual(position(eye.center));
  });

  it('con el puntero lejos, cada pupila queda en el borde de su ojo, mirando hacia el puntero', () => {
    const { instance, position } = run();
    for (const pointer of [[390, 20], [10, 390], [200, 5], [5, 200]] as [number, number][]) {
      instance.pointer('move', pointer);
      for (const eye of GATO_OJOS.eyes) {
        const [cx, cy] = position(eye.center);
        const [px, py] = position(eye.pupil);
        expect(Math.hypot(px - cx, py - cy)).toBeCloseTo(GATO_OJOS.radius, 6);
        const toPointer = Math.atan2(pointer[1] - cy, pointer[0] - cx);
        expect(Math.atan2(py - cy, px - cx)).toBeCloseTo(toPointer, 6);
      }
    }
  });

  it('con el puntero cerca la pupila se coloca bajo él', () => {
    const { instance, position } = run();
    const [x, y] = GATO_OJOS.eyes[0].at;
    instance.pointer('move', [x + 5, y - 4]);
    expect(position(GATO_OJOS.eyes[0].pupil)).toEqual([x + 5, y - 4]);
  });

  it('el .riv se exporta entero y sin avisos', () => {
    const { warnings } = exportRiv(run().document);
    expect(warnings).toEqual([]);
  });
});
