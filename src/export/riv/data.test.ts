import { describe, expect, it } from 'vitest';
import { createArtboard, createDocument, createId } from '../../model/factory';
import { addTransition, createAnimationState, createStateMachine, fixedState } from '../../model/stateMachine';
import type { AnimDocument, ViewModelProperty, ViewModelPropertyType } from '../../model/types';
import { addProperty, createInstance, createProperty, defaultPropertyAction, defaultPropertyCondition } from '../../model/viewModel';
import { classDef, findProperty, type RivClassName } from './defs';
import { RIV_CLASSES } from './defs.generated';
import { decodeRiv } from './file';
import { exportRiv } from './serialize';

const typeName = new Map<number, string>();
for (const name of Object.keys(RIV_CLASSES) as RivClassName[]) typeName.set(classDef(name).typeKey, name);

function decode(document: AnimDocument) {
  const { bytes, warnings } = exportRiv(document);
  const objects = decodeRiv(bytes).objects.map((o) => ({ type: typeName.get(o.typeKey)!, get: (cls: RivClassName, property: string) => o.properties.get(findProperty(cls, property).key) }));
  return { objects, warnings, types: objects.map((o) => o.type) };
}

function documentWith(properties: [string, ViewModelPropertyType][]) {
  const document = createDocument();
  const viewModel = document.viewModels[0];
  const byName: Record<string, ViewModelProperty> = {};
  for (const [name, type] of properties) byName[name] = addProperty(viewModel, createProperty(type, name));
  return { document, viewModel, artboard: document.artboards[0], byName };
}

describe('View Models a nivel de archivo', () => {
  it('enums, View Model con sus propiedades e instancias con un valor por propiedad, antes de los artboards', () => {
    const { document, viewModel, byName } = documentWith([['flag', 'boolean'], ['n', 'number'], ['text', 'string'], ['go', 'trigger'], ['mode', 'enum']]);
    (byName.mode as { options: string[] }).options = ['Uno', 'Dos', 'Tres'];
    const instance = createInstance(viewModel, 'Otra');
    viewModel.instances.push(instance);
    instance.values[byName.n.id] = 7;
    instance.values[byName.mode.id] = 'Tres';
    const { types, objects } = decode(document);
    expect(types.slice(0, types.indexOf('Artboard'))).toEqual([
      'Backboard',
      'DataEnumCustom', 'DataEnumValue', 'DataEnumValue', 'DataEnumValue',
      'ViewModel', 'ViewModelPropertyBoolean', 'ViewModelPropertyNumber', 'ViewModelPropertyString', 'ViewModelPropertyTrigger', 'ViewModelPropertyEnumCustom',
      'ViewModelInstance', 'ViewModelInstanceBoolean', 'ViewModelInstanceNumber', 'ViewModelInstanceString', 'ViewModelInstanceTrigger', 'ViewModelInstanceEnum',
      'ViewModelInstance', 'ViewModelInstanceBoolean', 'ViewModelInstanceNumber', 'ViewModelInstanceString', 'ViewModelInstanceTrigger', 'ViewModelInstanceEnum',
    ]);
    const [enumProperty] = objects.filter((o) => o.type === 'ViewModelPropertyEnumCustom');
    expect([enumProperty.get('ViewModelPropertyEnumCustom', 'name'), enumProperty.get('ViewModelPropertyEnumCustom', 'enumId')]).toEqual(['mode', 0]);
    expect(objects.filter((o) => o.type === 'DataEnumValue').map((o) => o.get('DataEnumValue', 'key'))).toEqual(['Uno', 'Dos', 'Tres']);
    // Los Trigger son un contador uint que empieza en 0; las instancias referencian la propiedad por su posición.
    const numbers = objects.filter((o) => o.type === 'ViewModelInstanceNumber');
    expect(numbers.map((o) => o.get('ViewModelInstanceNumber', 'propertyValue'))).toEqual([0, 7]);
    expect(numbers.map((o) => o.get('ViewModelInstanceNumber', 'viewModelPropertyId'))).toEqual([1, 1]);
    expect(objects.filter((o) => o.type === 'ViewModelInstanceEnum').map((o) => o.get('ViewModelInstanceEnum', 'propertyValue'))).toEqual([0, 2]);
    expect(objects.filter((o) => o.type === 'ViewModelInstanceTrigger').map((o) => o.get('ViewModelInstanceTrigger', 'propertyValue'))).toEqual([0, 0]);
  });

  it('la instancia activa del artboard va primera: es la que el runtime carga por defecto', () => {
    const { document, viewModel, artboard } = documentWith([['n', 'number']]);
    const second = createInstance(viewModel, 'Segunda');
    viewModel.instances.push(second);
    artboard.viewModelInstanceId = second.id;
    const names = decode(document).objects.filter((o) => o.type === 'ViewModelInstance').map((o) => o.get('ViewModelInstance', 'name'));
    expect(names).toEqual(['Segunda', 'Instance']);
  });

  it('el artboard apunta al View Model por su posición; sin View Model, a ninguno', () => {
    const { document } = documentWith([]);
    const bare = createArtboard('Sin datos');
    document.artboards.push(bare);
    const artboards = decode(document).objects.filter((o) => o.type === 'Artboard');
    expect(artboards.map((a) => a.get('Artboard', 'viewModelId'))).toEqual([0, undefined]);
  });
});

describe('condiciones y View Model Change', () => {
  function machineDocument(build: (props: Record<string, ViewModelProperty>, helpers: { transition: ReturnType<typeof addTransition>; layerListeners: AnimDocument['artboards'][0]['stateMachines'][0]['listeners'] }) => void) {
    const ctx = documentWith([['flag', 'boolean'], ['n', 'number'], ['text', 'string'], ['go', 'trigger'], ['mode', 'enum']]);
    const machine = createStateMachine('SM');
    const layer = machine.layers[0];
    const a = createAnimationState(null, 'A', [0, 0]);
    const b = createAnimationState(null, 'B', [0, 0]);
    layer.states.push(a, b);
    addTransition(layer, fixedState(layer, 'entry').id, a.id);
    const transition = addTransition(layer, a.id, b.id);
    ctx.artboard.stateMachines.push(machine);
    build(ctx.byName, { transition, layerListeners: machine.listeners });
    return { ...ctx, ...decode(ctx.document) };
  }

  it('una condición son cinco objetos en orden: condición, bindable, enlace hacia el objetivo, comparador izquierdo y valor', () => {
    const { types, objects } = machineDocument((p, { transition }) => {
      transition!.conditions = [{ ...defaultPropertyCondition(p.n), op: '>=', value: 5 }];
    });
    const from = types.indexOf('TransitionViewModelCondition');
    expect(types.slice(from, from + 5)).toEqual(['TransitionViewModelCondition', 'BindablePropertyNumber', 'DataBindContext', 'TransitionPropertyViewModelComparator', 'TransitionValueNumberComparator']);
    const condition = objects[from];
    expect(condition.get('TransitionViewModelCondition', 'opValue')).toBe(3);
    const bind = objects[from + 2];
    // Hacia el objetivo (0), sobre BindablePropertyNumber.propertyValue, con la ruta [View Model 0, propiedad 1].
    expect([bind.get('DataBindContext', 'flags'), bind.get('DataBindContext', 'propertyKey')]).toEqual([0, findProperty('BindablePropertyNumber', 'propertyValue').key]);
    expect([...String(bind.get('DataBindContext', 'sourcePathIds'))].map((c) => c.charCodeAt(0))).toEqual([0, 1]);
    expect(objects[from + 4].get('TransitionValueNumberComparator', 'value')).toBe(5);
  });

  it('el comparador de la derecha depende del tipo: Boolean, String, Enum (por índice) y Trigger (Self)', () => {
    const { objects, types } = machineDocument((p, { transition }) => {
      (p.mode as { options: string[] }).options = ['Calm', 'Wild'];
      transition!.conditions = [
        { ...defaultPropertyCondition(p.flag), op: '!=', value: true },
        { ...defaultPropertyCondition(p.text), op: '==', value: 'hola' },
        { ...defaultPropertyCondition(p.mode), op: '==', value: 'Wild' },
        defaultPropertyCondition(p.go),
      ];
    });
    expect(types.filter((t) => t.startsWith('TransitionValue') || t === 'TransitionSelfComparator')).toEqual(['TransitionValueBooleanComparator', 'TransitionValueStringComparator', 'TransitionValueEnumComparator', 'TransitionSelfComparator']);
    expect(objects.find((o) => o.type === 'TransitionValueBooleanComparator')!.get('TransitionValueBooleanComparator', 'value')).toBe(1);
    expect(objects.find((o) => o.type === 'TransitionValueStringComparator')!.get('TransitionValueStringComparator', 'value')).toBe('hola');
    expect(objects.find((o) => o.type === 'TransitionValueEnumComparator')!.get('TransitionValueEnumComparator', 'value')).toBe(1);
    expect(objects.filter((o) => o.type === 'TransitionViewModelCondition').map((o) => o.get('TransitionViewModelCondition', 'opValue'))).toEqual([1, 0, 0, 0]);
  });

  it('una propiedad de otro View Model omite la transición entera con aviso', () => {
    const { document, objects, warnings } = (() => {
      const ctx = documentWith([['flag', 'boolean']]);
      const other = createDocument().viewModels[0];
      const foreign = addProperty(other, createProperty('boolean', 'ajena'));
      ctx.document.viewModels.push(other);
      const machine = createStateMachine('SM');
      const layer = machine.layers[0];
      const a = createAnimationState(null, 'A', [0, 0]);
      const b = createAnimationState(null, 'B', [0, 0]);
      layer.states.push(a, b);
      const omitted = addTransition(layer, a.id, b.id)!;
      omitted.conditions = [defaultPropertyCondition(ctx.byName.flag), defaultPropertyCondition(foreign)];
      omitted.interpolation = { type: 'cubic', x1: 0.3, y1: 0, x2: 0.7, y2: 1 };
      ctx.artboard.stateMachines.push(machine);
      return { ...ctx, ...decode(ctx.document) };
    })();
    expect(document.artboards).toHaveLength(1);
    expect(objects.filter((o) => o.type === 'StateTransition')).toHaveLength(0);
    // Una transición omitida no deja su curva cúbica sin dueño.
    expect(objects.filter((o) => o.type === 'CubicEaseInterpolator')).toHaveLength(0);
    expect(warnings).toEqual(['Artboard: SM: una condición usa una propiedad que no es del View Model del artboard; se omite la transición']);
  });

  it('View Model Change: fijar lleva el valor en el bindable y el enlace va hacia el origen; disparar usa un Trigger', () => {
    const { types, objects } = machineDocument((p, { layerListeners }) => {
      layerListeners.push({
        id: createId('listener'),
        name: 'L',
        targetId: null,
        event: 'click',
        actions: [{ ...defaultPropertyAction(p.n), type: 'setProperty', value: 9 }, defaultPropertyAction(p.go)],
      });
    });
    // El listener sin target no se exporta: las acciones tampoco. Se comprueba con un target real abajo.
    expect(types).not.toContain('ListenerViewModelChange');
    expect(objects.filter((o) => o.type === 'BindablePropertyNumber')).toHaveLength(0);
  });

  it('con target: bindable con el valor, DataBind hacia el origen y la acción, y alternar añade el conversor negate', () => {
    const ctx = documentWith([['n', 'number'], ['go', 'trigger'], ['flag', 'boolean']]);
    const machine = createStateMachine('SM');
    ctx.artboard.stateMachines.push(machine);
    ctx.artboard.children.push({ id: 'shape1', type: 'group', name: 'G', visible: true, transform: { x: 0, y: 0, originX: 0, originY: 0, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1 }, children: [] });
    machine.listeners.push({
      id: 'l',
      name: 'L',
      targetId: 'shape1',
      event: 'click',
      actions: [{ ...defaultPropertyAction(ctx.byName.n), type: 'setProperty', value: 9 }, defaultPropertyAction(ctx.byName.go), { id: 'a3', propertyId: ctx.byName.flag.id, type: 'toggleProperty' }, { id: 'a4', propertyId: ctx.byName.n.id, type: 'toggleProperty' }],
    });
    const { types, objects, warnings } = decode(ctx.document);
    const from = types.indexOf('StateMachineListenerSingle') + 1;
    expect(types.slice(from)).toEqual([
      'BindablePropertyNumber', 'DataBindContext', 'ListenerViewModelChange',
      'BindablePropertyTrigger', 'DataBindContext', 'ListenerViewModelChange',
      'BindablePropertyBoolean', 'DataBindContext', 'DataBindContext', 'ListenerViewModelChange',
    ]);
    expect(objects[from].get('BindablePropertyNumber', 'propertyValue')).toBe(9);
    expect(objects[from + 1].get('DataBindContext', 'flags')).toBe(1);
    // Alternar: un enlace hacia el objetivo y otro hacia el origen con el conversor (el primero del archivo).
    expect([objects[from + 7].get('DataBindContext', 'flags'), objects[from + 8].get('DataBindContext', 'flags'), objects[from + 8].get('DataBindContext', 'converterId')]).toEqual([0, 1, 0]);
    expect(types).toContain('DataConverterBooleanNegate');
    expect(types.indexOf('DataConverterBooleanNegate')).toBeLessThan(types.indexOf('ViewModel'));
    expect(warnings).toEqual(['Artboard: SM: alternar solo existe en las propiedades Boolean; la acción de L sobre n se omite']);
  });
});

describe('nota sobre enlazar el View Model', () => {
  it('solo si una máquina usa propiedades; no es un aviso', () => {
    const ctx = documentWith([['flag', 'boolean']]);
    expect(exportRiv(ctx.document).notes).toEqual([]);
    const machine = createStateMachine('SM');
    const layer = machine.layers[0];
    const a = createAnimationState(null, 'A', [0, 0]);
    const b = createAnimationState(null, 'B', [0, 0]);
    layer.states.push(a, b);
    addTransition(layer, a.id, b.id)!.conditions = [defaultPropertyCondition(ctx.byName.flag)];
    ctx.artboard.stateMachines.push(machine);
    const { notes, warnings } = exportRiv(ctx.document);
    expect(notes).toEqual(['Para que la State Machine reaccione, enlaza la instancia del View Model en tu app (autoBind en rive-react / rive-react-native)']);
    expect(warnings).toEqual([]);
  });
});
