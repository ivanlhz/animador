// Escenas de la fase R3 sobre Triggers, instancias y propiedades ajenas.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createViewModel } from '../../src/model/factory';
import type { SceneNode } from '../../src/model/types';
import { parseProject } from '../../src/persistence/projectFile';
import { createStateMachine } from '../../src/model/stateMachine';
import { addProperty, createInstance, createProperty, defaultPropertyAction } from '../../src/model/viewModel';
import { advance, board, documentOf, dot, layerOf, link, move, percent, pose, run, shape, solid, stateOf, sweep, type Scene, type Step } from './scene';
import { fireProp, finish, when, withViewModel } from './scenes-r3';

function triggers(): Scene {
  const artboard = board('VmTriggers');
  const a = dot('A', 40, 60);
  const b = dot('B', 40, 140, solid(0.9, 0.3, 0.2));
  artboard.children.push(a, b);
  const { viewModel, byName: p } = withViewModel(artboard, [['go', 'trigger'], ['other', 'trigger']]);
  const idleA = pose('IdleA', a.id, 'x', 40);
  const hitA = sweep('HitA', a.id, 'x', 40, 300, { loop: 'oneShot', durationFrames: 30 });
  const idleB = pose('IdleB', b.id, 'x', 40);
  const hitB = sweep('HitB', b.id, 'x', 40, 300, { loop: 'oneShot', durationFrames: 30 });
  artboard.animations.push(idleA, hitA, idleB, hitB);

  const machine = createStateMachine('Triggers');
  const l1 = layerOf(machine);
  const sIdleA = stateOf(l1, idleA);
  const sHitA = stateOf(l1, hitA);
  link(l1, 'entry', sIdleA);
  link(l1, sIdleA, sHitA, { conditions: [when(p.go)] });
  link(l1, sHitA, sIdleA, { exitTime: percent(100) });
  // La segunda layer escucha el mismo Trigger y otro distinto: un Trigger lo gasta cada layer por separado.
  const l2 = layerOf(machine, 'Layer 2');
  const sIdleB = stateOf(l2, idleB);
  const sHitB = stateOf(l2, hitB);
  link(l2, 'entry', sIdleB);
  link(l2, sIdleB, sHitB, { conditions: [when(p.go)] });
  link(l2, sIdleB, sHitB, { conditions: [when(p.other)] });
  link(l2, sHitB, sIdleB, { exitTime: percent(100) });
  artboard.stateMachines.push(machine);

  const steps: Step[] = [
    advance(0),
    advance(0.05),
    // Lo dispara una vez y lo ven las dos layers.
    fireProp('go'),
    advance(0.05),
    ...run(0.3, 0.1),
    // Dos disparos en el mismo frame son uno.
    fireProp('go'),
    fireProp('go'),
    advance(0.05),
    ...run(0.3, 0.1),
    // Un disparo mientras las layers están en HitA y HitB (no escuchan) se pierde al acabar el advance.
    fireProp('go'),
    advance(0.05),
    advance(0.1),
    fireProp('go'),
    advance(0.1),
    ...run(0.5, 0.1),
    // El otro Trigger solo lo ve la layer 2.
    fireProp('other'),
    advance(0.05),
    ...run(0.4, 0.1),
  ];
  return {
    name: 'vm-triggers',
    description: 'Triggers del View Model (en el runtime, un contador): varias layers los ven a la vez, dos disparos en un frame son uno y uno disparado cuando nadie lo escucha se pierde',
    document: finish(artboard, viewModel),
    probes: [{ kind: 'machine', machine: 'Triggers', label: 'triggers', steps }],
  };
}

function instancias(): Scene {
  const artboard = board('VmInstancias');
  const marker = dot('Marker', 40, 100);
  artboard.children.push(marker);
  const { viewModel, byName: p } = withViewModel(artboard, [['temp', 'number'], ['label', 'string'], ['on', 'boolean'], ['mode', 'enum', ['Frio', 'Templado', 'Caliente']]], { temp: 5 });
  const second = createInstance(viewModel, 'Verano');
  viewModel.instances.push(second);
  second.values[p.temp.id] = 25;
  second.values[p.label.id] = 'calor';
  second.values[p.on.id] = true;
  second.values[p.mode.id] = 'Caliente';
  // El artboard usa la segunda: en el .riv tiene que ser la instancia por defecto.
  artboard.viewModelInstanceId = second.id;
  const names = ['Idle', 'Hot', 'Mode'];
  const poses = Object.fromEntries(names.map((name, i) => [name, pose(name, marker.id, 'x', 40 + i * 70)]));
  artboard.animations.push(...Object.values(poses));
  const machine = createStateMachine('Instancias');
  const layer = layerOf(machine);
  const s = Object.fromEntries(names.map((name) => [name, stateOf(layer, poses[name])]));
  link(layer, 'entry', s.Idle);
  link(layer, s.Idle, s.Mode, { conditions: [when(p.mode, '==', 'Caliente'), when(p.label, '==', 'calor'), when(p.on), when(p.temp, '>=', 20)] });
  link(layer, s.Idle, s.Hot, { conditions: [when(p.temp, '>=', 20)] });
  artboard.stateMachines.push(machine);
  return {
    name: 'vm-instancias',
    description: 'Dos instancias de un View Model: el artboard usa la segunda (Boolean, Number, String y Enum con valores propios) y esa es la que el runtime carga por defecto',
    document: finish(artboard, viewModel),
    probes: [{ kind: 'machine', machine: 'Instancias', label: 'instancias', steps: [advance(0), advance(0.05), advance(0.1)], states: true }],
  };
}

function ajenas(): Scene {
  const artboard = board('VmAjenas');
  const button = shape('Btn', { kind: 'rectangle', width: 100, height: 60, cornerRadius: 0 }, { x: 80, y: 70 }, { fill: solid(0.2, 0.4, 0.9), stroke: null });
  const marker = dot('Marker', 40, 200);
  artboard.children.push(button, marker);
  const { viewModel, byName: p } = withViewModel(artboard, [['mine', 'boolean']]);
  const other = createViewModel('Otro');
  const foreign = addProperty(other, createProperty('boolean', 'ajena'));
  const idle = pose('Idle', marker.id, 'x', 40);
  const moved = pose('Moved', marker.id, 'x', 200);
  artboard.animations.push(idle, moved);
  const machine = createStateMachine('Ajenas');
  const layer = layerOf(machine);
  const sIdle = stateOf(layer, idle);
  const sMoved = stateOf(layer, moved);
  link(layer, 'entry', sIdle);
  // Una propiedad de otro View Model nunca se cumple: la transición no puede exportarse sin su condición.
  link(layer, sIdle, sMoved, { conditions: [when(foreign), when(p.mine)] });
  link(layer, sIdle, sMoved, { conditions: [when(p.mine)] });
  machine.listeners.push({ id: 'l1', name: 'Enter', targetId: button.id, event: 'pointerEnter', actions: [defaultPropertyAction(foreign), defaultPropertyAction(p.mine)] });
  artboard.stateMachines.push(machine);
  return {
    name: 'vm-ajenas',
    description: 'Una condición y una acción sobre una propiedad que no es del View Model del artboard: se omiten con aviso y el resto sigue funcionando',
    document: { ...documentOf(artboard), viewModels: [viewModel, other] },
    probes: [{ kind: 'machine', machine: 'Ajenas', label: 'ajenas', steps: [advance(0), advance(0.05), move(80, 70), advance(0.05), advance(0.1)], states: true }],
    warnings: [
      'VmAjenas: Ajenas: una condición usa una propiedad que no es del View Model del artboard; se omite la transición',
      'VmAjenas: Ajenas: la acción de Enter cambia una propiedad que no es del View Model del artboard; se omite',
    ],
  };
}



/** El botón del tutorial Rive 101 sin su texto (el .riv no lo lleva hasta R4): hover, rebote y alternancia click / click 2. */
function botonTutorial(): Scene {
  const document = parseProject(readFileSync(path.resolve('examples', 'boton-rive101.anim.json'), 'utf8'));
  const artboard = document.artboards[0];
  const removeText = (nodes: SceneNode[]): SceneNode[] => nodes.filter((node) => !(node.type === 'shape' && node.geometry.kind === 'text')).map((node) => (node.type === 'group' ? { ...node, children: removeText(node.children) } : node));
  artboard.children = removeText(artboard.children);
  const steps: Step[] = [advance(0), ...run(0.2, 0.1), move(195, 422), ...run(0.7, 0.1)];
  for (let press = 0; press < 3; press++) steps.push(pressAt('down'), ...run(0.4, 0.05), pressAt('up'), ...run(0.4, 0.2));
  steps.push({ op: 'pointer', kind: 'leave' }, ...run(0.7, 0.1));
  return {
    name: 'boton-tutorial',
    description: 'El botón del tutorial Rive 101 (sin texto): hover al 110 % en azul con mezcla de 500 ms, y tres pulsaciones que alternan click / click 2 con el Trigger del View Model',
    document,
    probes: [{ kind: 'machine', machine: artboard.stateMachines[0].name, label: 'botón', steps }],
  };
}

const pressAt = (kind: 'down' | 'up'): Step => ({ op: 'pointer', kind, point: [195, 422] });
export const scenesR3Extra = (): Scene[] => [triggers(), instancias(), ajenas(), botonTutorial()];
