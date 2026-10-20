import { describe, expect, it } from 'vitest';
import { createAnimation, createDocument, createShape } from '../model/factory';
import { addTransition, createAnimationState, createInput, createStateMachine, defaultCondition, fixedState } from '../model/stateMachine';
import { addProperty, createInstance, createProperty, defaultPropertyAction, defaultPropertyCondition } from '../model/viewModel';
import { parseProject, parseProjectWithNotes, readAutosave, readAutosaveWithNotes, serializeProject, writeAutosave } from './projectFile';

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

describe('Data Binding en el .anim.json', () => {
  function documentWithViewModel() {
    const document = sampleDocument();
    const artboard = document.artboards[0];
    const viewModel = document.viewModels[0];
    const bool = addProperty(viewModel, createProperty('boolean', 'isHover'));
    const trig = addProperty(viewModel, createProperty('trigger', 'trig'));
    const mode = addProperty(viewModel, createProperty('enum', 'mode'));
    addProperty(viewModel, createProperty('string', 'label'));
    addProperty(viewModel, createProperty('number', 'level'));
    viewModel.instances.push(createInstance(viewModel, 'Instance 2'));
    const machine = createStateMachine('SM');
    const layer = machine.layers[0];
    const state = createAnimationState(null, 'Idle', [200, 60]);
    layer.states.push(state);
    const transition = addTransition(layer, fixedState(layer, 'entry').id, state.id)!;
    transition.conditions.push(defaultPropertyCondition(bool), defaultPropertyCondition(trig), defaultPropertyCondition(mode));
    machine.listeners.push({
      id: 'l1',
      name: 'enter',
      targetId: artboard.children[0].id,
      event: 'pointerEnter',
      actions: [defaultPropertyAction(bool), { id: 'a2', propertyId: bool.id, type: 'toggleProperty' }, defaultPropertyAction(trig)],
    });
    artboard.stateMachines.push(machine);
    return document;
  }
  type RawMachine = { layers: { transitions: { conditions: Record<string, unknown>[] }[] }[]; listeners: { actions: Record<string, unknown>[] }[] };
  const machineOf = (data: { document: { artboards: { stateMachines: RawMachine[] }[] } }) => data.document.artboards[0].stateMachines[0];

  it('ida y vuelta sin pérdida: View Models, instancias, asignación, condiciones y View Model Change', () => {
    const document = documentWithViewModel();
    expect(parseProject(serializeProject(document))).toEqual(document);
  });

  it('un archivo anterior sin viewModels ni viewModelId abre con la lista vacía y el artboard sin View Model', () => {
    const old = JSON.parse(serializeProject(sampleDocument()));
    delete old.document.viewModels;
    delete old.document.artboards[0].viewModelId;
    delete old.document.artboards[0].viewModelInstanceId;
    const parsed = parseProject(JSON.stringify(old));
    expect(parsed.viewModels).toEqual([]);
    expect(parsed.artboards[0].viewModelId).toBeNull();
    expect(parsed.artboards[0].viewModelInstanceId).toBeNull();
  });

  it('rechaza propiedades de tipo desconocido, Enum sin opciones y valores de instancia del tipo equivocado', () => {
    const badType = JSON.parse(serializeProject(documentWithViewModel()));
    badType.document.viewModels[0].properties[0].type = 'color';
    expect(() => parseProject(JSON.stringify(badType))).toThrow('View Model no válido');
    const noOptions = JSON.parse(serializeProject(documentWithViewModel()));
    noOptions.document.viewModels[0].properties[2].options = [];
    expect(() => parseProject(JSON.stringify(noOptions))).toThrow('View Model no válido');
    const badValue = JSON.parse(serializeProject(documentWithViewModel()));
    const viewModel = badValue.document.viewModels[0];
    viewModel.instances[0].values[viewModel.properties[0].id] = 'sí';
    expect(() => parseProject(JSON.stringify(badValue))).toThrow('View Model no válido');
  });

  it('rechaza un artboard con un View Model o una instancia que no existen', () => {
    const missing = JSON.parse(serializeProject(documentWithViewModel()));
    missing.document.artboards[0].viewModelId = 'nada';
    expect(() => parseProject(JSON.stringify(missing))).toThrow('View Model del artboard no válido');
    const foreign = JSON.parse(serializeProject(documentWithViewModel()));
    foreign.document.artboards[0].viewModelInstanceId = 'ajena';
    expect(() => parseProject(JSON.stringify(foreign))).toThrow('View Model del artboard no válido');
  });

  it('rechaza condiciones con una propiedad desconocida, con un operador que el tipo no admite o con las dos fuentes', () => {
    const unknown = JSON.parse(serializeProject(documentWithViewModel()));
    machineOf(unknown).layers[0].transitions[0].conditions[0].propertyId = 'nada';
    expect(() => parseProject(JSON.stringify(unknown))).toThrow('Condición no válida');
    const operator = JSON.parse(serializeProject(documentWithViewModel()));
    machineOf(operator).layers[0].transitions[0].conditions[2].op = '>';
    expect(() => parseProject(JSON.stringify(operator))).toThrow('Condición no válida');
    const both = JSON.parse(serializeProject(documentWithViewModel()));
    machineOf(both).layers[0].transitions[0].conditions[0].inputId = 'input_x';
    expect(() => parseProject(JSON.stringify(both))).toThrow('Condición no válida');
  });

  it('rechaza View Model Change que no encaja con el tipo de la propiedad', () => {
    const toggleTrigger = JSON.parse(serializeProject(documentWithViewModel()));
    const actions = machineOf(toggleTrigger).listeners[0].actions;
    actions[1].propertyId = actions[2].propertyId;
    expect(() => parseProject(JSON.stringify(toggleTrigger))).toThrow('Listener no válido');
    const wrongValue = JSON.parse(serializeProject(documentWithViewModel()));
    machineOf(wrongValue).listeners[0].actions[0].value = 3;
    expect(() => parseProject(JSON.stringify(wrongValue))).toThrow('Listener no válido');
  });
});

describe('migración de Hold en transiciones', () => {
  function documentWithHold() {
    const document = createDocument();
    const artboard = document.artboards[0];
    const machine = createStateMachine('SM');
    const layer = machine.layers[0];
    const a = createAnimationState(null, 'A', [0, 0]);
    const b = createAnimationState(null, 'B', [0, 0]);
    layer.states.push(a, b);
    const hold = addTransition(layer, a.id, b.id)!;
    hold.interpolation = { type: 'hold' };
    const cubic = addTransition(layer, b.id, a.id)!;
    cubic.interpolation = { type: 'cubic', x1: 0.4, y1: 0, x2: 0.6, y2: 1 };
    artboard.stateMachines.push(machine);
    return { document, hold, cubic };
  }

  it('al abrir, Hold pasa a Linear y se avisa; el resto no cambia', () => {
    const { document } = documentWithHold();
    const { document: opened, notes } = parseProjectWithNotes(serializeProject(document));
    const [first, second] = opened.artboards[0].stateMachines[0].layers[0].transitions;
    expect(first.interpolation).toEqual({ type: 'linear' });
    expect(second.interpolation).toEqual({ type: 'cubic', x1: 0.4, y1: 0, x2: 0.6, y2: 1 });
    expect(notes).toEqual(['Artboard / SM: 1 transición(es) tenían interpolación Hold, que Rive no admite; ahora son Linear']);
  });

  it('sin Hold no hay avisos', () => {
    expect(parseProjectWithNotes(serializeProject(createDocument())).notes).toEqual([]);
  });

  it('las keys con Hold de una animación no se tocan', () => {
    const document = createDocument();
    const shape = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 });
    document.artboards[0].children.push(shape);
    const animation = createAnimation('A');
    animation.tracks.push({ nodeId: shape.id, property: 'x', keyframes: [{ id: 'k', frame: 0, value: 1, interpolation: { type: 'hold' } }] });
    document.artboards[0].animations.push(animation);
    const opened = parseProject(serializeProject(document));
    expect(opened.artboards[0].animations[0].tracks[0].keyframes[0].interpolation).toEqual({ type: 'hold' });
  });
});

describe('autoguardado con Hold en una transición', () => {
  it('al restaurar se migra y se devuelve el mismo aviso que File > Open', () => {
    const { document } = (() => {
      const doc = createDocument();
      const machine = createStateMachine('SM');
      const layer = machine.layers[0];
      const a = createAnimationState(null, 'A', [0, 0]);
      const b = createAnimationState(null, 'B', [0, 0]);
      layer.states.push(a, b);
      addTransition(layer, a.id, b.id)!.interpolation = { type: 'hold' };
      doc.artboards[0].stateMachines.push(machine);
      return { document: doc };
    })();
    const storage = new Map<string, string>();
    const fake = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v) } as unknown as Storage;
    writeAutosave(document, fake);
    const restored = readAutosaveWithNotes(fake)!;
    expect(restored.document.artboards[0].stateMachines[0].layers[0].transitions[0].interpolation).toEqual({ type: 'linear' });
    expect(restored.notes).toHaveLength(1);
    expect(readAutosave(fake)!.artboards[0].stateMachines[0].layers[0].transitions[0].interpolation).toEqual({ type: 'linear' });
  });
});

describe('esquinas redondeadas en el .anim.json', () => {
  function documentWithCorners(cornerRadius: number | string, radii: unknown) {
    const document = createDocument();
    document.artboards[0].children.push(
      createShape({ kind: 'polygon', points: 3, radius: 40, cornerRadius: cornerRadius as number }),
      createShape({ kind: 'path', paths: [{ vertices: [[0, 0], [10, 0], [10, 10]], inTangents: [[0, 0], [0, 0], [0, 0]], outTangents: [[0, 0], [0, 0], [0, 0]], closed: true, radii: radii as number[] }] }),
    );
    return document;
  }

  it('el radio de polígonos y estrellas y los radios de los vértices sobreviven a guardar y abrir', () => {
    const opened = parseProject(serializeProject(documentWithCorners(8, [0, 3, 0])));
    const [polygon, path] = opened.artboards[0].children as unknown as { geometry: { cornerRadius?: number; paths?: { radii?: number[] }[] } }[];
    expect(polygon.geometry.cornerRadius).toBe(8);
    expect(path.geometry.paths![0].radii).toEqual([0, 3, 0]);
  });

  it('un radio negativo o radios que no son números se rechazan', () => {
    expect(() => parseProject(serializeProject(documentWithCorners(-1, [0, 0, 0])))).toThrow('Radio de esquina no válido');
    expect(() => parseProject(serializeProject(documentWithCorners(4, [0, 'x', 0])))).toThrow('Radios de esquina no válidos');
    expect(() => parseProject(serializeProject(documentWithCorners(4, [0, -2, 0])))).toThrow('Radios de esquina no válidos');
  });
});
