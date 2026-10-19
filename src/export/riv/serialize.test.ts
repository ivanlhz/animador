import { describe, expect, it } from 'vitest';
import { rivSpikeExample } from '../../examples/rivSpikeExample';
import { createArtboard, createShape, createViewModel } from '../../model/factory';
import { addProperty, createProperty, defaultPropertyAction, defaultPropertyCondition } from '../../model/viewModel';
import { classDef, findProperty, type RivClassName } from './defs';
import { decodeRiv, encodeRiv, rivObject } from './file';
import { exportRiv } from './serialize';

const typeName = new Map<number, string>();
for (const name of ['Backboard', 'Artboard', 'Fill', 'SolidColor', 'Shape', 'Rectangle', 'Node', 'CubicEaseInterpolator', 'LinearAnimation', 'KeyedObject', 'KeyedProperty', 'KeyFrameDouble', 'KeyFrameColor', 'StateMachine', 'StateMachineBool', 'StateMachineLayer', 'EntryState', 'AnyState', 'ExitState', 'AnimationState', 'StateTransition', 'TransitionBoolCondition', 'StateMachineListenerSingle', 'ListenerBoolChange'] as RivClassName[]) {
  typeName.set(classDef(name).typeKey, name);
}
const key = (cls: RivClassName, property: string) => findProperty(cls, property).key;

describe('claves del formato', () => {
  it('coinciden con las que dejó la investigación previa', () => {
    expect(classDef('StateMachine').typeKey).toBe(53);
    expect(classDef('StateMachineLayer').typeKey).toBe(57);
    expect(classDef('AnimationState').typeKey).toBe(61);
    expect(classDef('AnyState').typeKey).toBe(62);
    expect(classDef('EntryState').typeKey).toBe(63);
    expect(classDef('ExitState').typeKey).toBe(64);
    expect(classDef('StateTransition').typeKey).toBe(65);
    expect([classDef('TransitionTriggerCondition').typeKey, classDef('TransitionNumberCondition').typeKey, classDef('TransitionBoolCondition').typeKey]).toEqual([68, 70, 71]);
    expect([classDef('StateMachineNumber').typeKey, classDef('StateMachineTrigger').typeKey, classDef('StateMachineBool').typeKey]).toEqual([56, 58, 59]);
  });

  it('las propiedades heredadas se resuelven por la cadena de clases', () => {
    expect(findProperty('Shape', 'x')).toEqual({ key: 13, field: 'float' });
    expect(findProperty('Shape', 'opacity')).toEqual({ key: 18, field: 'float' });
    expect(findProperty('Shape', 'parentId')).toEqual({ key: 5, field: 'uint' });
    expect(findProperty('StateMachineBool', 'name')).toEqual({ key: 138, field: 'string' });
    expect(() => findProperty('Shape', 'nope')).toThrow();
  });
});

describe('encodeRiv', () => {
  it('cabecera RIVE 7.0, tabla de contenidos y objetos terminados en 0', () => {
    const bytes = encodeRiv([rivObject('Node', { name: 'n', x: 1.5 }), rivObject('SolidColor', { colorValue: 0xff00ff00 })]);
    expect([...bytes.slice(0, 4)]).toEqual([0x52, 0x49, 0x56, 0x45]);
    const decoded = decodeRiv(bytes);
    expect([decoded.major, decoded.minor]).toEqual([7, 0]);
    // name string (1), x float (2), colorValue color (3)
    expect([...decoded.toc]).toEqual([[4, 1], [13, 2], [37, 3]]);
    expect(decoded.objects).toEqual([
      { typeKey: 2, properties: new Map<number, number | string>([[4, 'n'], [13, 1.5]]) },
      { typeKey: 18, properties: new Map([[37, 0xff00ff00]]) },
    ]);
  });

  it('rechaza un valor del tipo equivocado', () => {
    expect(() => encodeRiv([rivObject('Node', { x: 'uno' })])).toThrow(TypeError);
  });
});

describe('exportRiv del caso del spike', () => {
  const { bytes, warnings } = exportRiv(rivSpikeExample());
  const objects = decodeRiv(bytes).objects.map((o) => ({ type: typeName.get(o.typeKey), properties: o.properties }));

  it('no deja avisos', () => {
    expect(warnings).toEqual([]);
  });

  it('orden de objetos: backboard, artboard, componentes, interpolador, animaciones y máquina', () => {
    expect(objects.map((o) => o.type)).toEqual([
      'Backboard',
      'Artboard', 'Fill', 'SolidColor', 'Shape', 'Rectangle', 'Fill', 'SolidColor', 'CubicEaseInterpolator',
      'LinearAnimation', 'KeyedObject', 'KeyedProperty', 'KeyFrameDouble', 'KeyedProperty', 'KeyFrameDouble',
      'LinearAnimation', 'KeyedObject', 'KeyedProperty', 'KeyFrameDouble', 'KeyFrameDouble', 'KeyedProperty', 'KeyFrameDouble', 'KeyFrameDouble',
      'StateMachine', 'StateMachineBool', 'StateMachineLayer',
      'EntryState', 'StateTransition', 'AnyState', 'ExitState',
      'AnimationState', 'StateTransition', 'TransitionBoolCondition',
      'AnimationState', 'StateTransition', 'TransitionBoolCondition',
      'StateMachineListenerSingle', 'ListenerBoolChange', 'StateMachineListenerSingle', 'ListenerBoolChange',
    ]);
  });

  it('ids como índices del artboard, de la layer y de la máquina', () => {
    const shape = objects[4];
    expect(shape.properties.get(key('Shape', 'parentId'))).toBe(0);
    expect(objects[5].properties.get(key('Rectangle', 'parentId'))).toBe(3);
    expect(objects[16].properties.get(key('KeyedObject', 'objectId'))).toBe(3);
    // La key cúbica apunta al interpolador (índice 7 del artboard).
    const cubicKey = objects[18];
    expect(cubicKey.properties.get(key('KeyFrameDouble', 'interpolationType'))).toBe(2);
    expect(cubicKey.properties.get(key('KeyFrameDouble', 'interpolatorId'))).toBe(7);
    // Entry -> Idle (estado 3 de la layer: Entry, Any, Exit, Idle, Hover).
    expect(objects[27].properties.get(key('StateTransition', 'stateToId'))).toBe(3);
    expect(objects[30].properties.get(key('AnimationState', 'animationId'))).toBe(0);
    expect(objects[31].properties.get(key('StateTransition', 'stateToId'))).toBe(4);
    // hover == true -> equal; hover == false -> notEqual.
    expect(objects[32].properties.get(key('TransitionBoolCondition', 'opValue'))).toBe(0);
    expect(objects[35].properties.get(key('TransitionBoolCondition', 'opValue'))).toBe(1);
    expect(objects[36].properties.get(key('StateMachineListenerSingle', 'targetId'))).toBe(3);
    expect(objects[36].properties.get(key('StateMachineListenerSingle', 'listenerTypeValue'))).toBe(0);
    expect(objects[38].properties.get(key('StateMachineListenerSingle', 'listenerTypeValue'))).toBe(1);
    expect(objects[39].properties.get(key('ListenerBoolChange', 'value'))).toBe(0);
  });

  it('el origen de la forma se resta en el rectángulo y la rotación va en radianes', () => {
    const document = rivSpikeExample();
    const artboard = document.artboards[0];
    const shape = artboard.children[0];
    shape.transform = { ...shape.transform, originX: 10, originY: -4, rotation: 90 };
    const decoded = decodeRiv(exportRiv(document).bytes).objects;
    expect(decoded[4].properties.get(key('Shape', 'rotation'))).toBeCloseTo(Math.PI / 2, 6);
    expect(decoded[5].properties.get(key('Rectangle', 'x'))).toBe(-10);
    expect(decoded[5].properties.get(key('Rectangle', 'y'))).toBe(4);
  });
});

describe('exportRiv de lo que aún no se soporta', () => {
  it('avisa y omite en lugar de romper', () => {
    const artboard = createArtboard('A', 100, 100);
    const ellipse = createShape({ kind: 'ellipse', width: 10, height: 10 }, {}, 'Bola');
    const rect = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {}, 'Caja');
    rect.stroke.enabled = true;
    artboard.children.push(ellipse, rect);
    const { warnings } = exportRiv({ version: 1, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } });
    expect(warnings).toEqual(['A: Caja: el trazo todavía no se exporta', 'A: Bola: ellipse todavía no se exporta']);
  });

  it('una State Machine que usa Data Binding no se exporta (se avisa) y las animaciones sí', () => {
    const typeKey = classDef('StateMachine').typeKey;
    for (const use of ['condition', 'action'] as const) {
      const document = rivSpikeExample();
      const viewModel = createViewModel('ViewModel1');
      const bool = addProperty(viewModel, createProperty('boolean', 'isHover'));
      document.viewModels.push(viewModel);
      const machine = document.artboards[0].stateMachines[0];
      if (use === 'condition') machine.layers[0].transitions.find((t) => t.conditions.length > 0)!.conditions.push(defaultPropertyCondition(bool));
      else machine.listeners[0].actions.push(defaultPropertyAction(bool));
      const { bytes, warnings } = exportRiv(document);
      const objects = decodeRiv(bytes).objects;
      expect(objects.some((o) => o.typeKey === typeKey)).toBe(false);
      expect(objects.filter((o) => o.typeKey === classDef('LinearAnimation').typeKey)).toHaveLength(document.artboards[0].animations.length);
      expect(warnings).toEqual([`${document.artboards[0].name}: La State Machine ${machine.name} usa Data Binding, que el .riv beta aún no soporta; se exportan solo las animaciones`]);
    }
  });
});
