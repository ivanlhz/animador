import { describe, expect, it } from 'vitest';
import { SHORTCUTS } from '../ui/shortcuts';
import { EditorStore } from './editorStore';

/** Rectángulo en (100, 100), animaciones Idle (x = 100) y Hover (x = 300) y la máquina Entry -> Idle -> Hover. */
function setup() {
  const store = new EditorStore();
  const shapeId = store.addShape({ kind: 'rectangle', width: 100, height: 100, cornerRadius: 0 }, { x: 100, y: 100 });
  store.addAnimation();
  const idle = store.animation!.id;
  store.updateAnimation(idle, { name: 'Idle' });
  store.addAnimation();
  const hover = store.animation!.id;
  store.updateAnimation(hover, { name: 'Hover' });
  store.setMode('animate');
  store.setProperty(shapeId, 'x', 300);
  store.selectAnimation(idle);
  store.setProperty(shapeId, 'x', 100);
  // + State Machine ya une Entry a la primera animación (Idle), como en Rive.
  store.addStateMachine();
  const idleState = store.layer!.states.find((s) => s.kind === 'animation')!.id;
  const hoverState = store.addState(hover, [400, 60]);
  const toHover = store.connectStates(idleState, hoverState)!;
  const viewModelId = store.document.viewModels[0].id;
  return { store, shapeId, idle, hover, idleState, hoverState, toHover, viewModelId };
}

const viewModel = (store: EditorStore) => store.document.viewModels[0];
const instance = (store: EditorStore) => viewModel(store).instances[0];
const conditions = (store: EditorStore, transitionId: string) => store.layer!.transitions.find((t) => t.id === transitionId)!.conditions;
const live = (store: EditorStore) => store.getState().smPlayback!.snapshot;

describe('View Models desde el store', () => {
  it('el archivo nuevo trae ViewModel1 asignado; + View Model crea otro sin cambiar la asignación', () => {
    const { store, viewModelId } = setup();
    expect(store.artboard.viewModelId).toBe(viewModelId);
    const second = store.addViewModel();
    expect(store.document.viewModels.map((vm) => vm.name)).toEqual(['ViewModel1', 'ViewModel2']);
    expect(store.document.viewModels[1].instances.map((i) => i.name)).toEqual(['Instance']);
    expect(store.artboard.viewModelId).toBe(viewModelId);
    expect(second).toBe(store.document.viewModels[1].id);
  });

  it('un artboard sin View Model se queda con el primero que se crea', () => {
    const { store, viewModelId } = setup();
    store.deleteViewModel(viewModelId);
    expect(store.artboard.viewModelId).toBeNull();
    const created = store.addViewModel();
    expect(store.artboard.viewModelId).toBe(created);
    expect(store.artboard.viewModelInstanceId).toBe(store.document.viewModels[0].instances[0].id);
  });

  it('Add View Model Property, renombrar y borrar; Ctrl+Z deshace', () => {
    const { store, viewModelId } = setup();
    const bool = store.addViewModelProperty(viewModelId, 'boolean');
    expect(viewModel(store).properties[0]).toEqual({ id: bool, name: 'Boolean 1', type: 'boolean' });
    expect(instance(store).values[bool]).toBe(false);
    store.renameViewModelProperty(bool, '  isHover ');
    expect(viewModel(store).properties[0].name).toBe('isHover');
    store.renameViewModelProperty(bool, '   ');
    expect(viewModel(store).properties[0].name).toBe('isHover');
    store.deleteViewModelProperty(bool);
    expect(viewModel(store).properties).toEqual([]);
    store.undo();
    expect(viewModel(store).properties[0].name).toBe('isHover');
  });

  it('renombrar y borrar el View Model', () => {
    const { store, viewModelId } = setup();
    store.renameViewModel(viewModelId, 'Botón');
    expect(viewModel(store).name).toBe('Botón');
    store.deleteViewModel(viewModelId);
    expect(store.document.viewModels).toEqual([]);
  });

  it('el valor de la instancia activa se guarda en el documento', () => {
    const { store, viewModelId } = setup();
    const num = store.addViewModelProperty(viewModelId, 'number');
    store.setPropertyValue(num, 42);
    expect(instance(store).values[num]).toBe(42);
    store.undo();
    expect(instance(store).values[num]).toBe(0);
  });

  it('opciones de un Enum', () => {
    const { store, viewModelId } = setup();
    const mode = store.addViewModelProperty(viewModelId, 'enum');
    store.setEnumOptions(mode, ['idle', 'busy']);
    expect(viewModel(store).properties[0]).toMatchObject({ options: ['idle', 'busy'] });
    expect(instance(store).values[mode]).toBe('idle');
    store.setEnumOptions(mode, ['']);
    expect(store.getState().notice?.tone).toBe('error');
  });

  it('instancias: crear (pasa a ser la activa), renombrar, elegir y borrar', () => {
    const { store, viewModelId } = setup();
    const first = instance(store).id;
    const second = store.addViewModelInstance(viewModelId);
    expect(viewModel(store).instances.map((i) => i.name)).toEqual(['Instance', 'Instance 2']);
    expect(store.artboard.viewModelInstanceId).toBe(second);
    store.renameViewModelInstance(second, 'Pulsado');
    expect(viewModel(store).instances[1].name).toBe('Pulsado');
    store.selectViewModelInstance(first);
    expect(store.artboard.viewModelInstanceId).toBe(first);
    store.deleteViewModelInstance(first);
    expect(store.artboard.viewModelInstanceId).toBe(second);
    store.deleteViewModelInstance(second);
    expect(viewModel(store).instances).toHaveLength(1);
    expect(store.getState().notice?.tone).toBe('error');
  });

  it('asignar otro View Model al artboard o quitarlo', () => {
    const { store } = setup();
    const other = store.addViewModel();
    store.assignViewModel(other);
    expect(store.artboard.viewModelId).toBe(other);
    expect(store.artboard.viewModelInstanceId).toBe(store.document.viewModels[1].instances[0].id);
    store.assignViewModel(null);
    expect(store.artboard.viewModelId).toBeNull();
    expect(store.artboard.viewModelInstanceId).toBeNull();
  });
});

describe('condiciones y acciones con View Model', () => {
  it('+ Condition usa la primera propiedad del View Model del artboard; sin propiedades, el primer Input', () => {
    const { store, toHover, viewModelId } = setup();
    const input = store.addInput('boolean');
    store.addCondition(toHover);
    expect(conditions(store, toHover)[0]).toMatchObject({ inputId: input, op: '==', value: true });
    const bool = store.addViewModelProperty(viewModelId, 'boolean');
    store.addCondition(toHover);
    expect(conditions(store, toHover)[1]).toMatchObject({ propertyId: bool, op: '==', value: true });
    expect(conditions(store, toHover)[1].inputId).toBeUndefined();
  });

  it('sin propiedades ni Inputs avisa', () => {
    const { store, toHover } = setup();
    store.addCondition(toHover);
    expect(conditions(store, toHover)).toEqual([]);
    expect(store.getState().notice?.tone).toBe('error');
  });

  it('cambiar la fuente entre propiedad e Input reinicia operador y valor', () => {
    const { store, toHover, viewModelId } = setup();
    const num = store.addViewModelProperty(viewModelId, 'number');
    const trig = store.addViewModelProperty(viewModelId, 'trigger');
    const input = store.addInput('boolean');
    store.addCondition(toHover);
    const id = conditions(store, toHover)[0].id;
    store.updateCondition(toHover, id, { op: '>', value: 50 });
    expect(conditions(store, toHover)[0]).toEqual({ id, propertyId: num, op: '>', value: 50 });
    store.updateCondition(toHover, id, { propertyId: trig });
    expect(conditions(store, toHover)[0]).toEqual({ id, propertyId: trig });
    store.updateCondition(toHover, id, { inputId: input });
    expect(conditions(store, toHover)[0]).toEqual({ id, inputId: input, op: '==', value: true });
    store.updateCondition(toHover, id, { propertyId: num });
    expect(conditions(store, toHover)[0]).toEqual({ id, propertyId: num, op: '==', value: 0 });
  });

  it('borrar la propiedad quita sus condiciones y acciones', () => {
    const { store, toHover, viewModelId, shapeId } = setup();
    const bool = store.addViewModelProperty(viewModelId, 'boolean');
    store.addCondition(toHover);
    store.select([shapeId]);
    const listener = store.addListener();
    store.addListenerAction(listener);
    store.deleteViewModelProperty(bool);
    expect(conditions(store, toHover)).toEqual([]);
    expect(store.stateMachine!.listeners[0].actions).toEqual([]);
  });

  it('una acción nueva es View Model Change si hay propiedades; Input Change se pide aparte', () => {
    const { store, viewModelId } = setup();
    const trig = store.addViewModelProperty(viewModelId, 'trigger');
    const input = store.addInput('boolean');
    const listener = store.addListener();
    store.addListenerAction(listener);
    store.addListenerAction(listener, 'input');
    expect(store.stateMachine!.listeners[0].actions).toMatchObject([
      { propertyId: trig, type: 'fireProperty' },
      { inputId: input, type: 'setBoolean', value: true },
    ]);
  });

  it('cambiar la propiedad de un View Model Change la reinicia al tipo nuevo', () => {
    const { store, viewModelId } = setup();
    const trig = store.addViewModelProperty(viewModelId, 'trigger');
    const bool = store.addViewModelProperty(viewModelId, 'boolean');
    const listener = store.addListener();
    store.addListenerAction(listener);
    const actionId = store.stateMachine!.listeners[0].actions[0].id;
    store.setListenerActionProperty(listener, actionId, bool);
    expect(store.stateMachine!.listeners[0].actions[0]).toEqual({ id: actionId, propertyId: bool, type: 'setProperty', value: true });
    store.setListenerActionProperty(listener, actionId, trig);
    expect(store.stateMachine!.listeners[0].actions[0]).toEqual({ id: actionId, propertyId: trig, type: 'fireProperty' });
  });

  it('los listeners desde Animations: + Listener y clic abren su máquina aunque haya otra en el Graph', () => {
    const { store } = setup();
    const first = store.stateMachine!.id;
    store.addStateMachine();
    const listener = store.addListener(first);
    expect(store.getState().activeStateMachineId).toBe(first);
    store.addStateMachine();
    store.selectListener(first, listener);
    expect(store.getState().activeStateMachineId).toBe(first);
    expect(store.getState().graphSelection).toEqual({ kind: 'listener', id: listener });
    store.deleteListener(first, listener);
    expect(store.stateMachine!.listeners).toEqual([]);
  });

  it('View Model Change sin propiedades avisa', () => {
    const { store } = setup();
    const listener = store.addListener();
    store.addListenerAction(listener, 'viewModel');
    expect(store.stateMachine!.listeners[0].actions).toEqual([]);
    expect(store.getState().notice?.tone).toBe('error');
  });
});

describe('reproducción con Data Binding', () => {
  /** Idle <-> Hover con isHover y listeners Pointer Enter / Exit que la cambian, como en el tutorial. */
  function hoverButton() {
    const ctx = setup();
    const { store, toHover, hoverState, idleState, shapeId, viewModelId } = ctx;
    const bool = store.addViewModelProperty(viewModelId, 'boolean');
    store.renameViewModelProperty(bool, 'isHover');
    store.addCondition(toHover);
    const back = store.connectStates(hoverState, idleState)!;
    store.addCondition(back);
    store.updateCondition(back, conditions(store, back)[0].id, { value: false });
    store.select([shapeId]);
    const enter = store.addListener();
    store.updateListener(enter, { event: 'pointerEnter' });
    store.addListenerAction(enter);
    store.select([shapeId]);
    const exit = store.addListener();
    store.updateListener(exit, { event: 'pointerExit' });
    store.addListenerAction(exit);
    const exitAction = store.stateMachine!.listeners[1].actions[0].id;
    store.setListenerAction(exit, exitAction, { propertyId: bool, type: 'setProperty', value: false });
    return { ...ctx, bool };
  }

  it('el puntero cambia isHover con View Model Change y la máquina va a Hover y vuelve', () => {
    const { store, bool, hoverState, idleState } = hoverButton();
    store.playStateMachine();
    store.advanceStateMachine(0);
    store.stateMachinePointer('move', [100, 100]);
    expect(live(store).properties[bool]).toBe(true);
    store.advanceStateMachine(0.016);
    expect(live(store).layers[0].stateId).toBe(hoverState);
    store.stateMachinePointer('move', [600, 600]);
    expect(live(store).properties[bool]).toBe(false);
    store.advanceStateMachine(0.016);
    expect(live(store).layers[0].stateId).toBe(idleState);
  });

  it('la máquina arranca con los valores de la instancia activa', () => {
    const { store, bool, hoverState } = hoverButton();
    store.setPropertyValue(bool, true);
    store.playStateMachine();
    store.advanceStateMachine(0);
    expect(live(store).layers[0].stateId).toBe(hoverState);
  });

  it('durante Play el panel Data cambia los valores en vivo sin tocar el documento ni parar la máquina', () => {
    const { store, bool, hoverState } = hoverButton();
    store.playStateMachine();
    store.advanceStateMachine(0);
    const document = store.document;
    store.setPropertyValue(bool, true);
    expect(store.getState().smPlayback).not.toBeNull();
    expect(store.document).toBe(document);
    store.advanceStateMachine(0.016);
    expect(live(store).layers[0].stateId).toBe(hoverState);
  });

  it('Fire del panel Data dispara el Trigger en vivo', () => {
    const { store, viewModelId } = hoverButton();
    const trig = store.addViewModelProperty(viewModelId, 'trigger');
    store.playStateMachine();
    store.advanceStateMachine(0);
    store.firePropertyTrigger(trig);
    expect(live(store).properties[trig]).toBe(true);
    store.advanceStateMachine(0.016);
    expect(live(store).properties[trig]).toBe(false);
  });
});

describe('pestaña Data', () => {
  const press = (store: EditorStore, init: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', init);
    SHORTCUTS.find((s) => s.match(event))?.run(store, event);
  };

  it('Ctrl+1 a Ctrl+3 abren Hierarchy, Data y Assets', () => {
    const store = new EditorStore();
    const tabs = ['Digit1', 'Digit2', 'Digit3'].map((code) => {
      press(store, { code, ctrlKey: true });
      return store.getState().sidebarTab;
    });
    expect(tabs).toEqual(['hierarchy', 'data', 'assets']);
  });

  it('Ctrl+4 pasa a Animate, donde vive la lista de animaciones, sin cambiar la pestaña de la Sidebar', () => {
    const store = new EditorStore();
    press(store, { code: 'Digit4', ctrlKey: true });
    expect(store.getState().mode).toBe('animate');
    expect(store.getState().sidebarTab).toBe('hierarchy');
  });
});
