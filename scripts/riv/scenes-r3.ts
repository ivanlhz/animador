// Escenas de la fase R3: Data Binding (View Models, condiciones sobre propiedades y View Model Change).
import { createViewModel } from '../../src/model/factory';
import { createStateMachine } from '../../src/model/stateMachine';
import { addProperty, createInstance, createProperty, defaultPropertyAction, defaultPropertyCondition } from '../../src/model/viewModel';
import type { Artboard, ConditionOperator, ListenerEvent, PropertyValue, SceneNode, TransitionCondition, ViewModel, ViewModelChangeAction, ViewModelProperty, ViewModelPropertyType } from '../../src/model/types';
import { advance, board, documentOf, dot, layerOf, link, move, percent, pose, press, run, shape, solid, stateOf, type Scene, type Step } from './scene';

/** View Model asignado al artboard con la instancia que se pida; devuelve las propiedades por nombre. */
export function withViewModel(artboard: Artboard, properties: [string, ViewModelPropertyType, string[]?][], values: Record<string, PropertyValue> = {}) {
  const viewModel: ViewModel = createViewModel('Datos');
  const byName: Record<string, ViewModelProperty> = {};
  for (const [name, type, options] of properties) {
    const property = createProperty(type, name);
    if (property.type === 'enum' && options) property.options = options;
    byName[name] = addProperty(viewModel, property);
  }
  for (const [name, value] of Object.entries(values)) viewModel.instances[0].values[byName[name].id] = value;
  artboard.viewModelId = viewModel.id;
  artboard.viewModelInstanceId = viewModel.instances[0].id;
  return { viewModel, byName };
}

export const finish = (artboard: Artboard, viewModel: ViewModel) => ({ ...documentOf(artboard), viewModels: [viewModel] });

export function when(property: ViewModelProperty, op?: ConditionOperator, value?: PropertyValue): TransitionCondition {
  const condition = defaultPropertyCondition(property);
  if (property.type !== 'trigger') {
    condition.op = op ?? '==';
    if (value !== undefined) condition.value = value;
  }
  return condition;
}

const setProp = (property: string, value: boolean | number | string): Step => ({ op: 'setProp', property, value });
export const fireProp = (property: string): Step => ({ op: 'fireProp', property });

function condiciones(): Scene {
  const artboard = board('VmCondiciones');
  const marker = shape('Marker', { kind: 'rectangle', width: 30, height: 30, cornerRadius: 0 }, { x: 20, y: 100 }, { fill: solid(0.2, 0.4, 0.9), stroke: null });
  artboard.children.push(marker);
  const { viewModel, byName: p } = withViewModel(artboard, [['armed', 'boolean'], ['n', 'number'], ['text', 'string'], ['mode', 'enum', ['Calm', 'Wild', 'Mild']], ['go', 'trigger']]);
  const names = ['Idle', 'Gt', 'Ge', 'Lt', 'Le', 'Eq', 'Ne', 'Text', 'Mode', 'Trig'];
  const poses = Object.fromEntries(names.map((name, i) => [name, pose(name, marker.id, 'x', 20 + i * 36)]));
  artboard.animations.push(...Object.values(poses));

  const machine = createStateMachine('Condiciones');
  const layer = layerOf(machine);
  const s = Object.fromEntries(names.map((name) => [name, stateOf(layer, poses[name])]));
  const armed = when(p.armed);
  link(layer, 'entry', s.Idle);
  link(layer, s.Idle, s.Trig, { conditions: [when(p.go)] });
  link(layer, s.Idle, s.Gt, { conditions: [{ ...armed }, when(p.n, '>', 5)] });
  link(layer, s.Idle, s.Ge, { conditions: [{ ...armed }, when(p.n, '>=', 5)] });
  link(layer, s.Idle, s.Lt, { conditions: [{ ...armed }, when(p.n, '<', 2)] });
  link(layer, s.Idle, s.Le, { conditions: [{ ...armed }, when(p.n, '<=', 2)] });
  link(layer, s.Idle, s.Eq, { conditions: [{ ...armed }, when(p.n, '==', 3)] });
  link(layer, s.Idle, s.Text, { conditions: [{ ...armed }, when(p.text, '==', 'hola')] });
  link(layer, s.Idle, s.Mode, { conditions: [{ ...armed }, when(p.mode, '==', 'Wild')] });
  link(layer, s.Idle, s.Ne, { conditions: [{ ...armed }, when(p.n, '!=', 0)] });
  for (const name of ['Gt', 'Ge', 'Lt', 'Le', 'Eq', 'Text', 'Mode']) link(layer, s[name], s.Idle, { conditions: [when(p.armed, '==', false)] });
  link(layer, s.Ne, s.Idle, { conditions: [when(p.armed, '!=', true)] });
  link(layer, s.Trig, s.Idle, { exitTime: percent(100) });
  artboard.stateMachines.push(machine);

  const round = (...changes: Step[]): Step[] => [...changes, setProp('armed', true), advance(0.05), setProp('armed', false), advance(0.05)];
  const steps: Step[] = [
    advance(0),
    advance(0.05),
    ...round(setProp('n', 6)),
    ...round(setProp('n', 5)),
    ...round(setProp('n', 1)),
    ...round(setProp('n', 2)),
    ...round(setProp('n', 3)),
    ...round(setProp('n', 4)),
    // Una cadena distinta, la misma y la opción de un enum (una que no es la primera).
    ...round(setProp('n', 0), setProp('text', 'adiós')),
    ...round(setProp('n', 1.5), setProp('text', 'hola')),
    ...round(setProp('text', 'otra'), setProp('mode', 'Wild')),
    setProp('mode', 'Mild'),
    setProp('n', 9),
    fireProp('go'),
    advance(0.05),
    advance(0.05),
    advance(0.1),
    advance(0.1),
  ];
  return {
    name: 'vm-condiciones',
    description: 'Condiciones sobre propiedades del View Model: Number con los seis operadores, Boolean, String y Enum (== y !=), Trigger y varias a la vez (AND)',
    document: finish(artboard, viewModel),
    probes: [{ kind: 'machine', machine: 'Condiciones', label: 'condiciones', steps, states: true }],
  };
}

function acciones(): Scene {
  const artboard = board('VmAcciones');
  const a = shape('BtnA', { kind: 'rectangle', width: 100, height: 60, cornerRadius: 8 }, { x: 80, y: 70 }, { fill: solid(0.2, 0.4, 0.9), stroke: null });
  const b = shape('BtnB', { kind: 'ellipse', width: 70, height: 70 }, { x: 250, y: 70 }, { fill: solid(0.9, 0.5, 0.2), stroke: null });
  const marker = dot('Marker', 30, 220);
  artboard.children.push(a, b, marker);
  const { viewModel, byName: p } = withViewModel(
    artboard,
    [['hover', 'boolean'], ['flag', 'boolean'], ['count', 'number'], ['label', 'string'], ['mode', 'enum', ['Uno', 'Dos', 'Tres']], ['ping', 'trigger']],
    { count: 3, label: 'inicio', mode: 'Dos' },
  );
  const names = ['Idle', 'Hover', 'Flag', 'Count', 'Label', 'Mode', 'Ping'];
  const poses = Object.fromEntries(names.map((name, i) => [name, pose(name, marker.id, 'x', 30 + i * 50, name === 'Ping' ? { durationFrames: 12 } : {})]));
  artboard.animations.push(...Object.values(poses));

  const machine = createStateMachine('Acciones');
  const layer = layerOf(machine);
  const s = Object.fromEntries(names.map((name) => [name, stateOf(layer, poses[name])]));
  link(layer, 'entry', s.Idle);
  link(layer, s.Idle, s.Ping, { conditions: [when(p.ping)] });
  link(layer, s.Idle, s.Count, { conditions: [when(p.count, '>=', 10)] });
  link(layer, s.Idle, s.Label, { conditions: [when(p.label, '==', 'pulsado')] });
  link(layer, s.Idle, s.Mode, { conditions: [when(p.mode, '==', 'Tres')] });
  link(layer, s.Idle, s.Flag, { conditions: [when(p.flag)] });
  link(layer, s.Idle, s.Hover, { conditions: [when(p.hover)] });
  link(layer, s.Hover, s.Idle, { conditions: [when(p.hover, '==', false), when(p.flag, '==', false), when(p.count, '<', 10), when(p.label, '!=', 'pulsado'), when(p.mode, '!=', 'Tres')] });
  for (const name of ['Flag', 'Count', 'Label', 'Mode']) link(layer, s[name], s.Hover, { conditions: [when(p.hover)] });
  link(layer, s.Ping, s.Idle, { exitTime: percent(100) });

  const act = (property: ViewModelProperty, patch: Partial<ViewModelChangeAction> = {}): ViewModelChangeAction => ({ ...defaultPropertyAction(property), ...patch }) as ViewModelChangeAction;
  const on = (name: string, node: SceneNode, event: ListenerEvent, ...actions: ViewModelChangeAction[]) =>
    machine.listeners.push({ id: `l-${name}`, name, targetId: node.id, event, actions });
  on('A enter', a, 'pointerEnter', act(p.hover));
  on('A exit', a, 'pointerExit', act(p.hover, { value: false }));
  on('A down', a, 'pointerDown', act(p.count, { value: 12 }), act(p.label, { value: 'pulsado' }));
  on('A up', a, 'pointerUp', act(p.count, { value: 1 }), act(p.label, { value: 'suelto' }), act(p.mode, { value: 'Tres' }));
  on('B click', b, 'click', act(p.ping), act(p.mode, { value: 'Uno' }));
  on('A click', a, 'click', act(p.flag, { type: 'toggleProperty' }));
  on('B enter', b, 'pointerEnter', act(p.flag, { type: 'toggleProperty' }));
  artboard.stateMachines.push(machine);

  const steps: Step[] = [
    advance(0),
    advance(0.05),
    move(80, 70),
    advance(0.05),
    press('down', 80, 70),
    advance(0.05),
    press('up', 80, 70),
    advance(0.05),
    move(400, 250),
    advance(0.05),
    advance(0.05),
    move(250, 70),
    press('down', 250, 70),
    press('up', 250, 70),
    advance(0.05),
    ...run(0.3, 0.1),
  ];
  return {
    name: 'vm-acciones',
    description: 'View Model Change en listeners: fijar Boolean, Number, String y Enum, varias acciones en uno y disparar un Trigger, con una instancia que no empieza con los valores por defecto',
    document: finish(artboard, viewModel),
    probes: [{ kind: 'machine', machine: 'Acciones', label: 'acciones', steps, states: true }],
  };
}

export const scenesR3 = (): Scene[] => [condiciones(), acciones()];
