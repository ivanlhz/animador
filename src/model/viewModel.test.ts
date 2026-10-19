import { describe, expect, it } from 'vitest';
import { createDocument, createShape, createViewModel } from './factory';
import { addTransition, createAnimationState, createStateMachine, fixedState, operatorsFor } from './stateMachine';
import type { ViewModel } from './types';
import {
  addProperty,
  artboardDataContext,
  coerceValue,
  createInstance,
  createProperty,
  defaultPropertyAction,
  defaultPropertyCondition,
  findProperty,
  propertyValue,
  removeInstance,
  removeProperty,
  removeViewModel,
  setEnumOptions,
} from './viewModel';

/** Documento con ViewModel1 (bool, num, trig, mode) y una máquina que los usa en una condición y en un listener. */
function documentWithBindings() {
  const document = createDocument();
  const artboard = document.artboards[0];
  const viewModel = document.viewModels[0];
  const bool = addProperty(viewModel, createProperty('boolean', 'bool'));
  const num = addProperty(viewModel, createProperty('number', 'num'));
  const trig = addProperty(viewModel, createProperty('trigger', 'trig'));
  const mode = addProperty(viewModel, createProperty('enum', 'mode'));
  const shape = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 });
  artboard.children.push(shape);
  const machine = createStateMachine('SM');
  const layer = machine.layers[0];
  const state = createAnimationState(null, 'Idle', [0, 0]);
  layer.states.push(state);
  const transition = addTransition(layer, fixedState(layer, 'entry').id, state.id)!;
  transition.conditions.push(defaultPropertyCondition(bool), defaultPropertyCondition(trig), defaultPropertyCondition(mode));
  machine.listeners.push({ id: 'l1', name: 'enter', targetId: shape.id, event: 'pointerEnter', actions: [defaultPropertyAction(bool), defaultPropertyAction(num)] });
  artboard.stateMachines.push(machine);
  return { document, artboard, viewModel, bool, num, trig, mode, transition, listener: machine.listeners[0] };
}

describe('View Models', () => {
  it('un documento nuevo trae ViewModel1 con la instancia Instance asignada al artboard, como en Rive', () => {
    const document = createDocument();
    expect(document.viewModels).toHaveLength(1);
    const [viewModel] = document.viewModels;
    expect(viewModel.name).toBe('ViewModel1');
    expect(viewModel.instances.map((i) => i.name)).toEqual(['Instance']);
    expect(document.artboards[0].viewModelId).toBe(viewModel.id);
    expect(document.artboards[0].viewModelInstanceId).toBe(viewModel.instances[0].id);
  });

  it('cada tipo de propiedad tiene su valor inicial en todas las instancias; Trigger no guarda valor', () => {
    const viewModel = createViewModel('VM');
    const second = createInstance(viewModel, 'Otra');
    viewModel.instances.push(second);
    const props = (['boolean', 'number', 'string', 'trigger', 'enum'] as const).map((type) => addProperty(viewModel, createProperty(type, type)));
    for (const instance of viewModel.instances) {
      expect(props.map((p) => instance.values[p.id])).toEqual([false, 0, '', undefined, 'Option 1']);
    }
    expect(props[4]).toMatchObject({ type: 'enum', options: ['Option 1', 'Option 2'] });
  });

  it('una instancia nueva copia los valores iniciales de todas las propiedades', () => {
    const viewModel = createViewModel('VM');
    const bool = addProperty(viewModel, createProperty('boolean', 'b'));
    const instance = createInstance(viewModel, 'Instance 2');
    expect(instance.values).toEqual({ [bool.id]: false });
  });

  it('coerceValue ajusta el valor al tipo de la propiedad', () => {
    const viewModel = createViewModel('VM');
    const bool = addProperty(viewModel, createProperty('boolean', 'b'));
    const num = addProperty(viewModel, createProperty('number', 'n'));
    const text = addProperty(viewModel, createProperty('string', 's'));
    const mode = addProperty(viewModel, createProperty('enum', 'e'));
    const trig = addProperty(viewModel, createProperty('trigger', 't'));
    expect(coerceValue(bool, 1)).toBe(true);
    expect(coerceValue(num, '2.5')).toBe(2.5);
    expect(coerceValue(num, 'nada')).toBe(0);
    expect(coerceValue(text, 3)).toBe('3');
    expect(coerceValue(mode, 'Option 2')).toBe('Option 2');
    expect(coerceValue(mode, 'otra')).toBe('Option 1');
    expect(coerceValue(trig, true)).toBeUndefined();
  });

  it('propertyValue lee la instancia y, si falta, el valor inicial', () => {
    const viewModel = createViewModel('VM');
    const num = addProperty(viewModel, createProperty('number', 'n'));
    const instance = viewModel.instances[0];
    instance.values[num.id] = 7;
    expect(propertyValue(num, instance)).toBe(7);
    delete instance.values[num.id];
    expect(propertyValue(num, instance)).toBe(0);
  });

  it('operadores por tipo: Boolean, String y Enum == / !=; Number los seis; Trigger ninguno', () => {
    expect(operatorsFor('boolean')).toEqual(['==', '!=']);
    expect(operatorsFor('string')).toEqual(['==', '!=']);
    expect(operatorsFor('enum')).toEqual(['==', '!=']);
    expect(operatorsFor('number')).toEqual(['==', '!=', '>', '>=', '<', '<=']);
    expect(operatorsFor('trigger')).toEqual([]);
  });

  it('condición y acción por defecto según el tipo de la propiedad', () => {
    const { bool, num, trig, mode } = documentWithBindings();
    expect(defaultPropertyCondition(bool)).toMatchObject({ propertyId: bool.id, op: '==', value: true });
    expect(defaultPropertyCondition(num)).toMatchObject({ propertyId: num.id, op: '==', value: 0 });
    expect(defaultPropertyCondition(mode)).toMatchObject({ propertyId: mode.id, op: '==', value: 'Option 1' });
    const trigger = defaultPropertyCondition(trig);
    expect(trigger.op).toBeUndefined();
    expect(trigger.value).toBeUndefined();
    expect(defaultPropertyAction(bool)).toMatchObject({ propertyId: bool.id, type: 'setProperty', value: true });
    expect(defaultPropertyAction(num)).toMatchObject({ type: 'setProperty', value: 0 });
    expect(defaultPropertyAction(trig)).toMatchObject({ propertyId: trig.id, type: 'fireProperty' });
  });

  it('findProperty y artboardDataContext encuentran la propiedad y la instancia activa', () => {
    const { document, artboard, viewModel, num } = documentWithBindings();
    expect(findProperty(document, num.id)).toEqual({ viewModel, property: num });
    expect(findProperty(document, 'nada')).toBeNull();
    expect(artboardDataContext(document, artboard)).toEqual({ viewModel, instance: viewModel.instances[0] });
    artboard.viewModelId = null;
    expect(artboardDataContext(document, artboard)).toBeNull();
  });

  it('borrar una propiedad la quita de las instancias, las condiciones y las acciones', () => {
    const { document, viewModel, bool, transition, listener } = documentWithBindings();
    removeProperty(document, bool.id);
    expect(viewModel.properties.some((p) => p.id === bool.id)).toBe(false);
    expect(bool.id in viewModel.instances[0].values).toBe(false);
    expect(transition.conditions.some((c) => c.propertyId === bool.id)).toBe(false);
    expect(transition.conditions).toHaveLength(2);
    expect(listener.actions.some((a) => 'propertyId' in a && a.propertyId === bool.id)).toBe(false);
    expect(listener.actions).toHaveLength(1);
  });

  it('borrar un View Model limpia sus referencias y deja el artboard sin View Model', () => {
    const { document, artboard, viewModel, transition, listener } = documentWithBindings();
    removeViewModel(document, viewModel.id);
    expect(document.viewModels).toEqual([]);
    expect(artboard.viewModelId).toBeNull();
    expect(artboard.viewModelInstanceId).toBeNull();
    expect(transition.conditions).toEqual([]);
    expect(listener.actions).toEqual([]);
  });

  it('borrar la instancia activa pasa el artboard a otra; la última no se borra', () => {
    const { document, artboard, viewModel } = documentWithBindings();
    expect(removeInstance(document, viewModel.id, viewModel.instances[0].id)).toBe(false);
    const second = createInstance(viewModel, 'Instance 2');
    viewModel.instances.push(second);
    expect(removeInstance(document, viewModel.id, viewModel.instances[0].id)).toBe(true);
    expect(viewModel.instances).toEqual([second]);
    expect(artboard.viewModelInstanceId).toBe(second.id);
  });

  it('cambiar las opciones de un Enum corrige los valores que ya no existen', () => {
    const { document, viewModel, mode, transition } = documentWithBindings();
    viewModel.instances[0].values[mode.id] = 'Option 2';
    setEnumOptions(document, mode.id, [' Idle ', 'Busy', 'Idle', '']);
    const updated = viewModel.properties.find((p) => p.id === mode.id) as Extract<ViewModel['properties'][number], { type: 'enum' }>;
    expect(updated.options).toEqual(['Idle', 'Busy']);
    expect(viewModel.instances[0].values[mode.id]).toBe('Idle');
    expect(transition.conditions.find((c) => c.propertyId === mode.id)?.value).toBe('Idle');
  });

  it('un Enum se queda con al menos una opción', () => {
    const { document, mode } = documentWithBindings();
    expect(setEnumOptions(document, mode.id, ['  ', ''])).toBe(false);
  });
});

