import { describe, expect, it } from 'vitest';
import { applyToPoint } from '../geometry/matrix';
import { findNode, lockedNodeIds, visibleNodeIds } from '../model/tree';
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

describe('cadena de proporción', () => {
  const scale = (store: EditorStore, id: string) => {
    const t = findNode(store.artboard, id)!.transform;
    return [t.scaleX, t.scaleY];
  };

  it('por defecto está desactivada y cada eje es independiente', () => {
    const { store, id } = storeWithRectangle();
    expect(findNode(store.artboard, id)!.lockAspect).toBeUndefined();
    store.setScaleAxis(id, 'scaleX', 2);
    expect(scale(store, id)).toEqual([2, 1]);
  });

  it('con la cadena, cambiar un eje escala el otro por nuevo/viejo y es un solo paso de deshacer', () => {
    const { store, id } = storeWithRectangle();
    store.setProperties(id, { scaleX: 2, scaleY: 3 });
    store.setLockAspect(id, true, 'lockScale');
    const steps = store.getState().history.past.length;
    store.setScaleAxis(id, 'scaleX', 4);
    expect(scale(store, id)).toEqual([4, 6]);
    expect(store.getState().history.past.length).toBe(steps + 1);
    store.undo();
    expect(scale(store, id)).toEqual([2, 3]);
  });

  it('un arrastre con cadena es un único paso al soltar', () => {
    const { store, id } = storeWithRectangle();
    store.setLockAspect(id, true, 'lockScale');
    const steps = store.getState().history.past.length;
    store.beginTransaction();
    for (let i = 1; i <= 20; i++) store.setScaleAxis(id, 'scaleY', 1 + i * 0.1, { transient: true });
    store.endTransaction();
    expect(store.getState().history.past.length).toBe(steps + 1);
    expect(scale(store, id)[0]).toBeCloseTo(3, 9);
    store.undo();
    expect(scale(store, id)).toEqual([1, 1]);
  });

  it('si el otro eje vale 0 no se toca', () => {
    const { store, id } = storeWithRectangle();
    store.setProperties(id, { scaleX: 2, scaleY: 0 });
    store.setLockAspect(id, true, 'lockScale');
    store.setScaleAxis(id, 'scaleX', 5);
    expect(scale(store, id)).toEqual([5, 0]);
  });

  it('en Animate crea o actualiza las keys de scaleX y scaleY a la vez', () => {
    const { store, id } = storeWithRectangle();
    store.addAnimation();
    store.setMode('animate');
    store.setLockAspect(id, true, 'lockScale');
    store.setPlayhead(10);
    store.setScaleAxis(id, 'scaleX', 2);
    const tracks = store.animation!.tracks;
    expect(tracks.map((t) => t.property).sort()).toEqual(['scaleX', 'scaleY']);
    expect(tracks.every((t) => t.keyframes.length === 1 && t.keyframes[0].frame === 10)).toBe(true);
    store.setScaleAxis(id, 'scaleY', 3);
    expect(tracks.map((t) => t.keyframes.length)).toEqual([1, 1]);
    const values = Object.fromEntries(store.animation!.tracks.map((t) => [t.property, t.keyframes[0].value]));
    expect(values).toEqual({ scaleX: 3, scaleY: 3 });
    store.undo();
    expect(store.animation!.tracks.map((t) => t.keyframes[0].value)).toEqual([2, 2]);
  });

  it('Size de la forma conserva la proporción con la cadena y no es animable', () => {
    const { store, id } = storeWithRectangle();
    store.addAnimation();
    store.setMode('animate');
    store.setLockAspect(id, true);
    store.setShapeSize(id, 'width', 200);
    const shape = findNode(store.artboard, id)!;
    expect(shape.type === 'shape' && shape.geometry.kind === 'rectangle' && [shape.geometry.width, shape.geometry.height]).toEqual([200, 100]);
    expect(store.animation!.tracks).toHaveLength(0);
    store.undo();
    expect(findNode(store.artboard, id)).toMatchObject({ geometry: { width: 100, height: 50 } });
  });

  it('Size del artboard mantiene la proporción con enteros', () => {
    const store = new EditorStore();
    const { width, height } = store.artboard;
    store.setLockAspect(null, true);
    store.setArtboardSize('width', width * 2);
    expect([store.artboard.width, store.artboard.height]).toEqual([width * 2, Math.round(height * 2)]);
    store.setLockAspect(null, false);
    store.setArtboardSize('height', 100);
    expect(store.artboard.width).toBe(width * 2);
    expect(store.artboard.lockAspect).toBeUndefined();
  });

  it('se guarda en el .anim.json, y los archivos sin el campo siguen abriendo', () => {
    const { store, id } = storeWithRectangle();
    store.setLockAspect(id, true);
    store.setLockAspect(id, true, 'lockScale');
    store.setLockAspect(null, true);
    const loaded = parseProject(serializeProject(store.document));
    expect(findNode(loaded.artboards[0], id)).toMatchObject({ lockAspect: true, lockScale: true });
    expect(loaded.artboards[0].lockAspect).toBe(true);
    const old = parseProject(serializeProject(new EditorStore().document));
    expect(old.artboards[0].lockAspect).toBeUndefined();
    const broken = JSON.parse(serializeProject(store.document));
    broken.document.artboards[0].children[0].lockAspect = 'sí';
    expect(() => parseProject(JSON.stringify(broken))).toThrow(/Proporción/);
  });
});

describe('atajos de orden para teclado español', () => {
  function threeLayers() {
    const store = new EditorStore();
    const ids = ['A', 'B', 'C'].map((name) => {
      const id = store.addShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {});
      store.renameNode(id, name);
      return id;
    });
    const order = () => store.artboard.children.map((n) => n.name).join('');
    store.select([ids[0]]);
    return { store, order };
  }
  const press = (store: EditorStore, init: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', init);
    const shortcut = SHORTCUTS.find((s) => s.match(event));
    shortcut?.run(store, event);
    return shortcut;
  };

  it('Ctrl+flechas suben o bajan un puesto y Ctrl+Shift+flechas van a los extremos', () => {
    const { store, order } = threeLayers();
    press(store, { code: 'ArrowUp', ctrlKey: true });
    expect(order()).toBe('BAC');
    press(store, { code: 'ArrowDown', ctrlKey: true });
    expect(order()).toBe('ABC');
    press(store, { code: 'ArrowUp', ctrlKey: true, shiftKey: true });
    expect(order()).toBe('BCA');
    press(store, { code: 'ArrowDown', ctrlKey: true, shiftKey: true });
    expect(order()).toBe('ABC');
  });

  it('no chocan con el nudge: Ctrl+flecha no mueve la capa y la flecha sola (con o sin Shift) sí', () => {
    const { store } = threeLayers();
    const id = store.getState().selection[0];
    const x = () => findNode(store.artboard, id)!.transform.x;
    press(store, { code: 'ArrowRight', ctrlKey: true });
    press(store, { code: 'ArrowRight', ctrlKey: true, shiftKey: true });
    expect(x()).toBe(0);
    press(store, { code: 'ArrowRight' });
    press(store, { code: 'ArrowRight', shiftKey: true });
    expect(x()).toBe(11);
  });

  it('AltGr (Ctrl+Alt en Windows) no dispara Ctrl+Alt+[ ni ]; el Alt real sí', () => {
    const { store, order } = threeLayers();
    expect(press(store, { code: 'BracketLeft', ctrlKey: true, altKey: true, modifierAltGraph: true })).toBeUndefined();
    expect(order()).toBe('ABC');
    press(store, { code: 'BracketRight', ctrlKey: true, altKey: true });
    expect(order()).toBe('BCA');
  });
});

describe('candado heredado', () => {
  it('el botón de un hijo bloqueado por su grupo no crea un locked propio', () => {
    const store = new EditorStore();
    const a = store.addShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {});
    const b = store.addShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {});
    store.select([a, b]);
    store.groupSelection();
    const group = store.getState().selection[0];
    store.toggleLock(group);
    const steps = store.getState().history.past.length;
    store.toggleLock(a);
    expect(findNode(store.artboard, a)!.locked).toBeUndefined();
    expect(store.getState().history.past.length).toBe(steps);
    store.toggleLock(group);
    expect(lockedNodeIds(store.artboard).size).toBe(0);
    store.toggleLock(a);
    expect(findNode(store.artboard, a)!.locked).toBe(true);
  });
});

describe('selección por rango en Hierarchy', () => {
  /** Arriba abajo en Hierarchy: E, D, G{C, B}, A (G agrupa B y C). */
  function scene() {
    const store = new EditorStore();
    const add = (name: string) => {
      const id = store.addShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {});
      store.renameNode(id, name);
      return id;
    };
    const A = add('A');
    const B = add('B');
    const C = add('C');
    store.select([B, C]);
    store.groupSelection();
    const G = store.getState().selection[0];
    store.renameNode(G, 'G');
    const D = add('D');
    const E = add('E');
    const visible = (collapsed: string[] = []) => visibleNodeIds(store.artboard, new Set(collapsed));
    return { store, ids: { A, B, C, G, D, E }, visible };
  }
  const names = (store: EditorStore) => store.getState().selection.map((id) => findNode(store.artboard, id)!.name).sort().join('');

  it('el orden visible es de arriba abajo y salta los hijos de un grupo plegado', () => {
    const { ids, visible, store } = scene();
    expect(visible().map((id) => findNode(store.artboard, id)!.name).join('')).toBe('EDGCBA');
    expect(visible([ids.G]).map((id) => findNode(store.artboard, id)!.name).join('')).toBe('EDGA');
  });

  it('Shift+clic hacia abajo selecciona del ancla a la fila', () => {
    const { store, ids, visible } = scene();
    store.clickLayer(ids.E, 'replace', []);
    store.clickLayer(ids.G, 'range', visible());
    expect(names(store)).toBe('DEG');
  });

  it('Shift+clic hacia arriba selecciona el mismo rango al revés', () => {
    const { store, ids, visible } = scene();
    store.clickLayer(ids.A, 'replace', []);
    store.clickLayer(ids.D, 'range', visible());
    expect(names(store)).toBe('ABCDG');
  });

  it('cruza grupos: incluye el grupo y sus hijos visibles', () => {
    const { store, ids, visible } = scene();
    store.clickLayer(ids.D, 'replace', []);
    store.clickLayer(ids.B, 'range', visible());
    expect(names(store)).toBe('BCDG');
  });

  it('con el grupo plegado el rango no cuenta sus hijos', () => {
    const { store, ids, visible } = scene();
    store.clickLayer(ids.E, 'replace', []);
    store.clickLayer(ids.A, 'range', visible([ids.G]));
    expect(names(store)).toBe('ADEG');
    expect(store.getState().selection).not.toContain(ids.B);
  });

  it('un rango no mueve el ancla: el siguiente rango parte del mismo clic', () => {
    const { store, ids, visible } = scene();
    store.clickLayer(ids.E, 'replace', []);
    store.clickLayer(ids.G, 'range', visible());
    store.clickLayer(ids.D, 'range', visible());
    expect(names(store)).toBe('DE');
  });

  it('Ctrl+clic añade o quita y fija el ancla; Ctrl+Shift suma el rango', () => {
    const { store, ids, visible } = scene();
    store.clickLayer(ids.E, 'replace', []);
    store.clickLayer(ids.A, 'toggle', []);
    store.clickLayer(ids.E, 'toggle', []);
    expect(names(store)).toBe('A');
    store.clickLayer(ids.D, 'toggle', []);
    store.clickLayer(ids.E, 'range', visible(), true);
    expect(names(store)).toBe('ADE');
  });

  it('sin ancla, o con el ancla plegada, el rango es un clic simple', () => {
    const { store, ids, visible } = scene();
    store.select([]);
    store.clickLayer(ids.D, 'range', visible());
    expect(names(store)).toBe('D');
    store.clickLayer(ids.B, 'replace', []);
    store.clickLayer(ids.E, 'range', visible([ids.G]));
    expect(names(store)).toBe('E');
  });
});

describe('cadena que cruza 0', () => {
  it('un scrub 2 -> 0 -> 2 recupera la proporción original', () => {
    const { store, id } = storeWithRectangle();
    store.setProperties(id, { scaleX: 2, scaleY: 3 });
    store.setLockAspect(id, true, 'lockScale');
    const steps = store.getState().history.past.length;
    store.beginTransaction();
    for (const x of [1.5, 1, 0.5, 0, 0.5, 1, 1.5, 2]) store.setScaleAxis(id, 'scaleX', x, { transient: true });
    const t = findNode(store.artboard, id)!.transform;
    expect([t.scaleX, t.scaleY]).toEqual([2, 3]);
    store.endTransaction();
    expect(store.getState().history.past.length).toBe(steps + 1);
  });

  it('en el 0 del scrub el otro eje también es 0 y no se pierde', () => {
    const { store, id } = storeWithRectangle();
    store.setProperties(id, { scaleX: 2, scaleY: 3 });
    store.setLockAspect(id, true, 'lockScale');
    store.beginTransaction();
    store.setScaleAxis(id, 'scaleX', 0, { transient: true });
    expect(findNode(store.artboard, id)!.transform.scaleY).toBe(0);
    store.endTransaction();
  });

  it('si el valor inicial de este eje es 0 no se toca el otro', () => {
    const { store, id } = storeWithRectangle();
    store.setProperties(id, { scaleX: 0, scaleY: 3 });
    store.setLockAspect(id, true, 'lockScale');
    store.setScaleAxis(id, 'scaleX', 4);
    expect(findNode(store.artboard, id)!.transform).toMatchObject({ scaleX: 4, scaleY: 3 });
  });

  it('el Size del artboard no acumula redondeos en un scrub largo', () => {
    const store = new EditorStore();
    const { width, height } = store.artboard;
    store.setLockAspect(null, true);
    store.beginTransaction();
    for (let w = width + 1; w <= width + 50; w++) store.setArtboardSize('width', w, { transient: true });
    for (let w = width + 49; w >= width; w--) store.setArtboardSize('width', w, { transient: true });
    store.endTransaction();
    expect([store.artboard.width, store.artboard.height]).toEqual([width, height]);
  });

  it('la cadena de Scale no existe en el artboard', () => {
    const store = new EditorStore();
    expect(() => (store.setLockAspect as (n: null, l: boolean, f: string) => void)(null, true, 'lockScale')).toThrow(/artboard/);
  });
});

describe('Shift+clic en las keys del Timeline', () => {
  it('una key suelta se añade o se quita; un rombo de la fila resumen solo añade sus keys', () => {
    const store = new EditorStore();
    store.extendKeySelection(['x0', 'y0'], 'summary');
    expect(store.getState().selectedKeyIds).toEqual(['x0', 'y0']);
    store.extendKeySelection(['x0'], 'key');
    expect(store.getState().selectedKeyIds).toEqual(['y0']);
    store.extendKeySelection(['x0'], 'key');
    store.extendKeySelection(['x6'], 'key');
    store.extendKeySelection(['y6'], 'key');
    // Con las keys de un frame ya marcadas, pulsar su rombo resumen no las desmarca.
    store.extendKeySelection(['x6', 'y6'], 'summary');
    expect([...store.getState().selectedKeyIds].sort()).toEqual(['x0', 'x6', 'y0', 'y6']);
  });
});

describe('la duración alcanza la última key', () => {
  function storeWithKeys() {
    const { store, id } = storeWithRectangle();
    store.addAnimation();
    store.updateAnimation(store.animation!.id, { durationFrames: 60 });
    store.setMode('animate');
    store.setPlayhead(50);
    store.setProperty(id, 'x', 10);
    return { store, id };
  }

  it('mover keys más allá del final alarga la duración en un solo paso de deshacer', () => {
    const { store } = storeWithKeys();
    store.selectKeys([store.animation!.tracks[0].keyframes[0].id]);
    store.beginTransaction();
    store.moveSelectedKeys(20);
    expect(store.animation!.durationFrames).toBe(70);
    store.moveSelectedKeys(10);
    store.endTransaction();
    expect(store.animation!.tracks[0].keyframes[0].frame).toBe(80);
    expect(store.animation!.durationFrames).toBe(80);
    store.undo();
    expect(store.animation!.tracks[0].keyframes[0].frame).toBe(50);
    expect(store.animation!.durationFrames).toBe(60);
  });

  it('mover keys sin transacción (flechas o llamada suelta) también alarga y se deshace entero', () => {
    const { store } = storeWithKeys();
    store.selectKeys([store.animation!.tracks[0].keyframes[0].id]);
    store.moveSelectedKeys(25);
    expect(store.animation!.durationFrames).toBe(75);
    store.undo();
    expect(store.animation!.durationFrames).toBe(60);
  });

  it('no acorta al mover las keys hacia atrás ni al borrarlas', () => {
    const { store } = storeWithKeys();
    const keyId = store.animation!.tracks[0].keyframes[0].id;
    store.selectKeys([keyId]);
    store.moveSelectedKeys(40);
    store.moveSelectedKeys(-60);
    expect(store.animation!.durationFrames).toBe(90);
    store.deleteSelectedKeys();
    expect(store.animation!.durationFrames).toBe(90);
  });

  it('aplicar un preset en la actual desde cerca del final alarga y deshacer lo restaura', () => {
    const { store, id } = storeWithKeys();
    store.select([id]);
    store.setPlayhead(55);
    store.applyPreset('shake', 'current');
    expect(store.animation!.durationFrames).toBe(55 + 36);
    store.undo();
    expect(store.animation!.durationFrames).toBe(60);
  });

  it('un preset que alarga también lleva el final de la Work Area activa que acababa en el final', () => {
    const { store, id } = storeWithKeys();
    store.updateAnimation(store.animation!.id, { workArea: { enabled: true, start: 0, end: 60 } });
    store.select([id]);
    store.setPlayhead(55);
    store.applyPreset('shake', 'current');
    expect(store.animation!.durationFrames).toBe(55 + 36);
    expect(store.animation!.workArea.end).toBe(55 + 36);
    store.undo();
    expect(store.animation!.workArea.end).toBe(60);
  });

  it('el botón de key y la edición en Animate alargan si la key cae fuera', () => {
    const { store, id } = storeWithKeys();
    store.updateAnimation(store.animation!.id, { durationFrames: 40 });
    store.toggleKey(id, 'rotation');
    expect(store.animation!.durationFrames).toBe(50);
    store.undo();
    expect(store.animation!.durationFrames).toBe(40);
  });
});
