// examples/boton-rive101.anim.json lo genera scripts/check-tutorial-button.mjs por la interfaz.
// Aquí se comprueba que el archivo guardado abre y que su máquina se comporta como el botón del vídeo.
import { describe, expect, it } from 'vitest';
import { StateMachineInstance } from '../engine/stateMachine';
import { findNode, walkNodes } from '../model/tree';
import type { LayerState } from '../model/types';
import { artboardDataContext } from '../model/viewModel';
import { parseProject } from '../persistence/projectFile';
import savedTutorial from '../../examples/boton-rive101.anim.json?raw';

const document = parseProject(savedTutorial);
const artboard = document.artboards[0];
const machine = artboard.stateMachines[0];
const center: [number, number] = [artboard.width / 2, artboard.height / 2];

function start() {
  const instance = new StateMachineInstance(artboard, machine, artboardDataContext(document, artboard));
  instance.advance(0);
  return instance;
}

const stateName = (state: LayerState | undefined) => (state?.kind === 'animation' ? state.name : state?.kind);
const active = (instance: StateMachineInstance) => instance.snapshot().layers.map((run, i) => stateName(machine.layers[i].states.find((s) => s.id === run.stateId)));
const nodeId = (name: string) => {
  let id = '';
  walkNodes(artboard.children, (node) => {
    if (node.name === name) id = node.id;
  });
  return id;
};
const groupScale = (instance: StateMachineInstance, name: string) => findNode(instance.pose(), nodeId(name))!.transform.scaleX;

describe('examples/boton-rive101.anim.json', () => {
  it('abre con ViewModel1 (bool, trig) asignado y las layers hover y click', () => {
    expect(document.viewModels[0].properties.map((p) => `${p.name}:${p.type}`)).toEqual(['bool:boolean', 'trig:trigger']);
    expect(artboard.viewModelId).toBe(document.viewModels[0].id);
    expect(machine.layers.map((l) => l.name)).toEqual(['hover', 'click']);
  });

  it('en reposo: no hover y la layer click en Entry', () => {
    expect(active(start())).toEqual(['no hover', 'entry']);
  });

  it('el puntero encima pone bool a true y, tras 500 ms, el grupo hover está al 110 %', () => {
    const instance = start();
    instance.pointer('move', center);
    instance.advance(0.016);
    expect(active(instance)[0]).toBe('hover');
    for (let i = 0; i < 40; i++) instance.advance(0.016);
    expect(groupScale(instance, 'hover')).toBeCloseTo(1.1, 3);
  });

  it('cada Pointer Down dispara trig y alterna click y click 2', () => {
    const instance = start();
    const names: (string | undefined)[] = [];
    for (let i = 0; i < 3; i++) {
      instance.pointer('down', center);
      instance.pointer('up', center);
      instance.advance(0.05);
      names.push(active(instance)[1]);
    }
    expect(names).toEqual(['click', 'click 2', 'click']);
  });
});
