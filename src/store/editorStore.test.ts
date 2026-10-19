import { describe, expect, it } from 'vitest';
import { applyToPoint } from '../geometry/matrix';
import { findNode, lockedNodeIds } from '../model/tree';
import { parseProject, serializeProject } from '../persistence/projectFile';
import { worldMatrixOf } from '../render/scene';
import { SHORTCUTS } from '../ui/shortcuts';
import { EditorStore } from './editorStore';

function storeWithRectangle() {
  const store = new EditorStore();
  const id = store.addShape({ kind: 'rectangle', width: 100, height: 50, cornerRadius: 0 }, { x: 100, y: 200 });
  return { store, id };
}

describe('Design y Animate', () => {
  it('en Design cambiar una propiedad modifica el valor de diseño y no crea keys', () => {
    const { store, id } = storeWithRectangle();
    store.addAnimation();
    store.setMode('design');
    store.setProperty(id, 'x', 150);
    expect(findNode(store.artboard, id)!.transform.x).toBe(150);
    expect(store.animation!.tracks).toHaveLength(0);
  });

  it('en Animate cambiar una propiedad crea la key en el playhead con la interpolación por defecto', () => {
    const { store, id } = storeWithRectangle();
    store.addAnimation();
    store.setMode('animate');
    store.setPlayhead(12.4);
    store.setProperty(id, 'opacity', 0.5);
    const track = store.animation!.tracks[0];
    expect(track).toMatchObject({ nodeId: id, property: 'opacity' });
    expect(track.keyframes[0]).toMatchObject({ frame: 12, value: 0.5, interpolation: { type: 'linear' } });
    expect(findNode(store.artboard, id)!.transform.opacity).toBe(1);
  });

  it('en Animate sin timeline seleccionado no se crean keys', () => {
    const { store, id } = storeWithRectangle();
    store.setMode('animate');
    store.setProperty(id, 'x', 10);
    expect(findNode(store.artboard, id)!.transform.x).toBe(10);
  });

  it('el botón de key alterna añadir y quitar', () => {
    const { store, id } = storeWithRectangle();
    store.toggleKey(id, 'rotation');
    expect(store.animation!.tracks[0].keyframes).toHaveLength(1);
    store.toggleKey(id, 'rotation');
    expect(store.animation!.tracks).toHaveLength(0);
  });
});

describe('deshacer y rehacer', () => {
  it('un arrastre completo es un solo paso', () => {
    const { store, id } = storeWithRectangle();
    const steps = store.getState().history.past.length;
    store.beginTransaction();
    for (let x = 101; x <= 140; x++) store.setProperty(id, 'x', x);
    store.endTransaction();
    expect(store.getState().history.past.length).toBe(steps + 1);
    store.undo();
    expect(findNode(store.artboard, id)!.transform.x).toBe(100);
    store.redo();
    expect(findNode(store.artboard, id)!.transform.x).toBe(140);
  });

  it('deshacer la creación quita la forma de la selección', () => {
    const { store } = storeWithRectangle();
    store.undo();
    expect(store.artboard.children).toHaveLength(0);
    expect(store.getState().selection).toEqual([]);
  });
});

describe('agrupar', () => {
  it('Ctrl+G y Ctrl+Shift+G conservan la posición en pantalla', () => {
    const { store, id } = storeWithRectangle();
    const second = store.addShape({ kind: 'ellipse', width: 40, height: 40 }, { x: 300, y: 300, rotation: 30 });
    const before = [id, second].map((nodeId) => applyToPoint(worldMatrixOf(store.artboard, nodeId)!, [10, 5]));
    store.select([id, second]);
    store.groupSelection();
    const groupId = store.getState().selection[0];
    expect(findNode(store.artboard, groupId)!.type).toBe('group');
    store.setProperty(groupId, 'rotation', 90);
    store.setProperty(groupId, 'rotation', 0);
    store.ungroupSelection();
    const after = [id, second].map((nodeId) => applyToPoint(worldMatrixOf(store.artboard, nodeId)!, [10, 5]));
    after.forEach((point, i) => {
      expect(point[0]).toBeCloseTo(before[i][0]);
      expect(point[1]).toBeCloseTo(before[i][1]);
    });
  });

  it('mover el origen no desplaza la forma', () => {
    const { store, id } = storeWithRectangle();
    store.setProperty(id, 'rotation', 45);
    const before = applyToPoint(worldMatrixOf(store.artboard, id)!, [50, 25]);
    store.setOrigin(id, [50, 25]);
    const after = applyToPoint(worldMatrixOf(store.artboard, id)!, [50, 25]);
    expect(after[0]).toBeCloseTo(before[0]);
    expect(after[1]).toBeCloseTo(before[1]);
  });
});

describe('presets', () => {
  it('aplicar un preset crea una animación nueva y pasa a Animate reproduciendo', () => {
    const { store, id } = storeWithRectangle();
    store.select([id]);
    store.applyPreset('pop', 'new');
    const state = store.getState();
    expect(state.mode).toBe('animate');
    expect(state.playing).toBe(true);
    expect(store.animation!.name).toContain('Pop');
    expect(store.animation!.tracks.map((t) => t.property).sort()).toEqual(['opacity', 'scaleX', 'scaleY']);
  });

  it('el preset en la animación actual empieza en el playhead', () => {
    const { store, id } = storeWithRectangle();
    store.addAnimation();
    store.select([id]);
    store.setPlayhead(30);
    store.applyPreset('shake', 'current');
    expect(store.animation!.tracks[0].keyframes[0].frame).toBe(30);
    expect(store.animation!.durationFrames).toBe(66);
  });
});

describe('orden de capas', () => {
  /** Tres formas A, B, C: A al fondo, C encima. */
  function stack() {
    const store = new EditorStore();
    const ids = ['A', 'B', 'C'].map((name) => {
      const id = store.addShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {});
      store.renameNode(id, name);
      return id;
    });
    const order = () => store.artboard.children.map((n) => n.name).join('');
    return { store, ids, order };
  }

  it('Bring Forward sube un puesto y Send Backward lo baja', () => {
    const { store, ids, order } = stack();
    store.select([ids[0]]);
    store.reorderSelection('forward');
    expect(order()).toBe('BAC');
    store.reorderSelection('backward');
    expect(order()).toBe('ABC');
    store.select([ids[2]]);
    store.reorderSelection('backward');
    expect(order()).toBe('ACB');
  });

  it('Bring to Front y Send to Back llevan la capa al tope y al fondo', () => {
    const { store, ids, order } = stack();
    store.select([ids[1]]);
    store.reorderSelection('front');
    expect(order()).toBe('ACB');
    store.reorderSelection('back');
    expect(order()).toBe('BAC');
  });

  it('en los extremos no hace nada ni añade pasos de deshacer', () => {
    const { store, ids, order } = stack();
    const steps = store.getState().history.past.length;
    store.select([ids[2]]);
    store.reorderSelection('forward');
    store.reorderSelection('front');
    store.select([ids[0]]);
    store.reorderSelection('backward');
    store.reorderSelection('back');
    expect(order()).toBe('ABC');
    expect(store.getState().history.past.length).toBe(steps);
  });

  it('con varias capas seleccionadas conservan su orden relativo', () => {
    const { store, ids, order } = stack();
    store.select([ids[2], ids[0]]);
    store.reorderSelection('back');
    expect(order()).toBe('ACB');
    store.reorderSelection('front');
    expect(order()).toBe('BAC');
    store.select([ids[0], ids[1]]);
    store.reorderSelection('forward');
    expect(order()).toBe('CBA');
  });

  it('actúa dentro del grupo y respeta sus hermanos', () => {
    const { store, ids } = stack();
    store.select([ids[0], ids[1]]);
    store.groupSelection();
    const group = store.artboard.children.find((n) => n.type === 'group')!;
    expect(group.type === 'group' && group.children.map((n) => n.name).join('')).toBe('AB');
    store.select([ids[0]]);
    store.reorderSelection('front');
    const after = store.artboard.children.find((n) => n.type === 'group')!;
    expect(after.type === 'group' && after.children.map((n) => n.name).join('')).toBe('BA');
    expect(store.artboard.children.map((n) => n.name).join('')).toBe('GroupC');
  });

  it('arrastrar a la última posición y a la primera, en las dos direcciones', () => {
    const { store, ids, order } = stack();
    store.moveNode(ids[2], null, 0);
    expect(order()).toBe('CAB');
    store.moveNode(ids[2], null, 3);
    expect(order()).toBe('ABC');
    store.moveNode(ids[0], null, 3);
    expect(order()).toBe('BCA');
    store.moveNode(ids[0], null, 0);
    expect(order()).toBe('ABC');
  });

  it('los atajos Ctrl+[ y Ctrl+] y Ctrl+Alt+[ y ] llaman a las cuatro acciones', () => {
    const { store, ids, order } = stack();
    store.select([ids[1]]);
    const press = (code: string, alt = false) => {
      const event = new KeyboardEvent('keydown', { code, ctrlKey: true, altKey: alt });
      SHORTCUTS.find((s) => s.match(event))!.run(store, event);
    };
    press('BracketRight');
    expect(order()).toBe('ACB');
    press('BracketLeft');
    expect(order()).toBe('ABC');
    press('BracketRight', true);
    expect(order()).toBe('ACB');
    press('BracketLeft', true);
    expect(order()).toBe('BAC');
  });
});

describe('bloquear capas', () => {
  function lockedScene() {
    const store = new EditorStore();
    const a = store.addShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, { x: 5, y: 5 });
    const b = store.addShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, { x: 50, y: 5 });
    const c = store.addShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, { x: 90, y: 5 });
    store.select([a, b]);
    store.groupSelection();
    const group = store.getState().selection[0];
    return { store, a, b, c, group };
  }

  it('bloquear un grupo bloquea a sus hijos pero no a sus vecinos', () => {
    const { store, a, b, c, group } = lockedScene();
    store.toggleLock(group);
    const locked = lockedNodeIds(store.artboard);
    expect([...locked].sort()).toEqual([a, b, group].sort());
    expect(locked.has(c)).toBe(false);
    expect(findNode(store.artboard, a)!.locked).toBeUndefined();
  });

  it('desbloquear el grupo libera a los hijos; un hijo puede estar bloqueado por sí mismo', () => {
    const { store, a, b, group } = lockedScene();
    store.toggleLock(a);
    store.toggleLock(group);
    store.toggleLock(group);
    expect([...lockedNodeIds(store.artboard)]).toEqual([a]);
    expect(lockedNodeIds(store.artboard).has(b)).toBe(false);
  });

  it('la capa bloqueada se puede seleccionar y editar desde el Inspector (el store)', () => {
    const { store, c } = lockedScene();
    store.toggleLock(c);
    store.select([c]);
    store.setProperty(c, 'x', 120);
    expect(store.getState().selection).toEqual([c]);
    expect(findNode(store.artboard, c)!.transform.x).toBe(120);
  });

  it('las flechas no empujan una capa bloqueada ni la de un grupo bloqueado', () => {
    const { store, a, c, group } = lockedScene();
    store.toggleLock(group);
    store.toggleLock(c);
    store.select([a, c]);
    store.nudgeSelection(10, 0);
    expect(findNode(store.artboard, a)!.transform.x).toBe(5);
    expect(findNode(store.artboard, c)!.transform.x).toBe(90);
  });

  it('el bloqueo se deshace y viaja en el .anim.json', () => {
    const { store, c, group } = lockedScene();
    store.toggleLock(group);
    const restored = parseProject(serializeProject(store.document));
    expect(findNode(restored.artboards[0], group)!.locked).toBe(true);
    expect(lockedNodeIds(restored.artboards[0]).size).toBe(3);
    store.undo();
    expect(lockedNodeIds(store.artboard).size).toBe(0);
    store.toggleLock(c);
    store.redo();
    expect(lockedNodeIds(store.artboard).has(c)).toBe(true);
  });
});
