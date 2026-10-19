import { describe, expect, it } from 'vitest';
import { createAnimation, createDocument, createShape } from '../model/factory';
import { addTransition, createAnimationState, createInput, createStateMachine, defaultCondition, fixedState } from '../model/stateMachine';
import { parseProject, readAutosave, serializeProject, writeAutosave } from './projectFile';

function sampleDocument() {
  const document = createDocument();
  const shape = createShape({ kind: 'star', points: 5, outerRadius: 40, innerRadius: 20 }, { x: 100, y: 100 });
  document.artboards[0].children.push(shape);
  const animation = createAnimation();
  animation.tracks.push({ nodeId: shape.id, property: 'rotation', keyframes: [{ id: 'k', frame: 0, value: 0, interpolation: { type: 'linear' } }] });
  document.artboards[0].animations.push(animation);
  return document;
}

describe('proyecto .anim.json', () => {
  it('ida y vuelta sin pérdida', () => {
    const document = sampleDocument();
    expect(parseProject(serializeProject(document))).toEqual(document);
  });

  it('conserva locked y rechaza un valor que no sea booleano', () => {
    const document = sampleDocument();
    document.artboards[0].children[0].locked = true;
    expect(parseProject(serializeProject(document)).artboards[0].children[0].locked).toBe(true);
    const broken = JSON.parse(serializeProject(document));
    broken.document.artboards[0].children[0].locked = 'sí';
    expect(() => parseProject(JSON.stringify(broken))).toThrow('Bloqueo no válido');
  });

  it('rechaza JSON roto, formato ajeno y capas corruptas con mensajes claros', () => {
    expect(() => parseProject('{')).toThrow('JSON válido');
    expect(() => parseProject(JSON.stringify({ v: '5.7.0', layers: [] }))).toThrow('No es un proyecto');
    const broken = JSON.parse(serializeProject(sampleDocument()));
    broken.document.artboards[0].children[0].transform.x = 'mucho';
    expect(() => parseProject(JSON.stringify(broken))).toThrow('Transform no válido');
  });
});

describe('autoguardado', () => {
  it('guarda y recupera', () => {
    localStorage.clear();
    const document = sampleDocument();
    expect(writeAutosave(document)).toBe(true);
    expect(readAutosave()).toEqual(document);
  });

  it('no revienta si el almacenamiento falla o está corrupto', () => {
    const failing = {
      setItem: () => {
        throw new DOMException('QuotaExceededError');
      },
      getItem: () => '{corrupto',
    } as unknown as Storage;
    expect(writeAutosave(sampleDocument(), failing)).toBe(false);
    expect(readAutosave(failing)).toBeNull();
  });
});

describe('State Machines en el .anim.json', () => {
  function documentWithMachine() {
    const document = sampleDocument();
    const artboard = document.artboards[0];
    const machine = createStateMachine('Botón');
    const layer = machine.layers[0];
    const hover = createInput('boolean', 'hover');
    const press = createInput('trigger', 'press');
    machine.inputs.push(hover, press);
    const state = createAnimationState(artboard.animations[0].id, 'Idle', [200, 60]);
    layer.states.push(state);
    const transition = addTransition(layer, fixedState(layer, 'entry').id, state.id)!;
    transition.conditions.push(defaultCondition(hover), defaultCondition(press));
    transition.exitTime = { value: 50, unit: 'percent' };
    machine.listeners.push({ id: 'l1', name: 'Enter', targetId: artboard.children[0].id, event: 'pointerEnter', actions: [{ id: 'a1', inputId: hover.id, type: 'setBoolean', value: true }] });
    artboard.stateMachines.push(machine);
    return document;
  }

  it('ida y vuelta sin pérdida', () => {
    const document = documentWithMachine();
    expect(parseProject(serializeProject(document))).toEqual(document);
  });

  it('un archivo antiguo sin stateMachines abre con la lista vacía', () => {
    const old = JSON.parse(serializeProject(sampleDocument()));
    delete old.document.artboards[0].stateMachines;
    expect(parseProject(JSON.stringify(old)).artboards[0].stateMachines).toEqual([]);
  });

  it('rechaza transiciones a estados que no existen', () => {
    const broken = JSON.parse(serializeProject(documentWithMachine()));
    broken.document.artboards[0].stateMachines[0].layers[0].transitions[0].toId = 'nada';
    expect(() => parseProject(JSON.stringify(broken))).toThrow('Transición no válida');
  });

  it('rechaza condiciones con un input desconocido o un operador que el tipo no admite', () => {
    const unknown = JSON.parse(serializeProject(documentWithMachine()));
    unknown.document.artboards[0].stateMachines[0].layers[0].transitions[0].conditions[0].inputId = 'nada';
    expect(() => parseProject(JSON.stringify(unknown))).toThrow('Condición no válida');
    const operator = JSON.parse(serializeProject(documentWithMachine()));
    operator.document.artboards[0].stateMachines[0].layers[0].transitions[0].conditions[0].op = '>';
    expect(() => parseProject(JSON.stringify(operator))).toThrow('Condición no válida');
  });

  it('rechaza una layer sin Entry, un estado con una animación de otro artboard y un listener con un evento desconocido', () => {
    const noEntry = JSON.parse(serializeProject(documentWithMachine()));
    const layer = noEntry.document.artboards[0].stateMachines[0].layers[0];
    layer.states = layer.states.filter((s: { kind: string }) => s.kind !== 'entry');
    layer.transitions = [];
    expect(() => parseProject(JSON.stringify(noEntry))).toThrow('Layer no válida');
    const foreign = JSON.parse(serializeProject(documentWithMachine()));
    foreign.document.artboards[0].stateMachines[0].layers[0].states[3].animationId = 'anim_ajena';
    expect(() => parseProject(JSON.stringify(foreign))).toThrow('Estado no válido');
    const badEvent = JSON.parse(serializeProject(documentWithMachine()));
    badEvent.document.artboards[0].stateMachines[0].listeners[0].event = 'hover';
    expect(() => parseProject(JSON.stringify(badEvent))).toThrow('Listener no válido');
  });
});
