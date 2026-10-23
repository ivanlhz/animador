// Huesos desde el store (F61): crear la cadena, longitud y posición, parenting rígido, Bind y pesos, borrar, deshacer.
import { describe, expect, it } from 'vitest';
import { applyToPoint } from '../geometry/matrix';
import { findNode, walkNodes } from '../model/tree';
import type { BoneNode, ShapeNode, Vec2 } from '../model/types';
import { computeWorlds } from '../render/scene';
import { EditorStore } from './editorStore';

const node = <T = BoneNode>(store: EditorStore, id: string) => findNode(store.getState().history.present.artboards[0], id) as T;
const world = (store: EditorStore, id: string) => computeWorlds(store.getState().history.present.artboards[0]).get(id)!;
const near = (actual: Vec2, expected: Vec2) => {
  expect(actual[0]).toBeCloseTo(expected[0], 6);
  expect(actual[1]).toBeCloseTo(expected[1], 6);
};

/** Cadena de 3 huesos de 100 px hacia la derecha desde (100, 100). */
function chain() {
  const store = new EditorStore();
  const a = store.addBone(null, [100, 100], [200, 100])!;
  const b = store.addBone(a, [0, 0], [300, 100])!;
  const c = store.addBone(b, [0, 0], [400, 100])!;
  return { store, a, b, c };
}

const straightPath = (vertices: Vec2[]) => ({ kind: 'path' as const, paths: [{ vertices, inTangents: vertices.map(() => [0, 0] as Vec2), outTangents: vertices.map(() => [0, 0] as Vec2), closed: false }] });

describe('crear huesos', () => {
  it('el primer hueso nace en el origen con la dirección y la longitud del arrastre, y queda seleccionado', () => {
    const store = new EditorStore();
    const id = store.addBone(null, [100, 100], [100, 160])!;
    const bone = node(store, id);
    expect(bone.type).toBe('bone');
    expect(bone.length).toBeCloseTo(60, 6);
    expect(bone.transform.x).toBe(100);
    expect(bone.transform.y).toBe(100);
    expect(bone.transform.rotation).toBeCloseTo(90, 6);
    expect(store.getState().selection).toEqual([id]);
  });

  it('cada clic más crea un hueso hijo del anterior, con la x en la punta del padre y su rotación relativa', () => {
    const { store, a, b, c } = chain();
    expect(node(store, b).transform.x).toBe(100);
    expect(node(store, b).transform.y).toBe(0);
    expect(node(store, b).length).toBeCloseTo(100, 6);
    expect(node(store, a).children.map((child) => child.id)).toEqual([b]);
    expect(node(store, b).children.map((child) => child.id)).toEqual([c]);
    near(applyToPoint(world(store, c), [100, 0]), [400, 100]);
  });

  it('un hueso hijo de uno girado mide su rotación en el espacio del padre', () => {
    const store = new EditorStore();
    const a = store.addBone(null, [100, 100], [100, 200])!; // apunta hacia abajo
    const b = store.addBone(a, [0, 0], [100, 260])!; // sigue hacia abajo: relativo al padre, rotación 0
    expect(node(store, b).transform.rotation).toBeCloseTo(0, 6);
    expect(node(store, b).length).toBeCloseTo(60, 6);
    const c = store.addBone(b, [0, 0], [160, 260])!; // gira a la derecha del hueso: -90 grados relativos
    expect(node(store, c).transform.rotation).toBeCloseTo(-90, 6);
  });

  it('no crea un hueso de longitud cero', () => {
    const store = new EditorStore();
    expect(store.addBone(null, [10, 10], [10, 10])).toBeNull();
    expect(store.getState().history.past).toHaveLength(0);
  });

  it('cada hueso es un paso de deshacer', () => {
    const { store, a, b, c } = chain();
    const count = () => {
      let total = 0;
      walkNodes(store.artboard.children, (n) => {
        if (n.type === 'bone') total++;
      });
      return total;
    };
    expect(count()).toBe(3);
    store.undo();
    expect(count()).toBe(2);
    expect(findNode(store.artboard, c)).toBeNull();
    store.undo();
    store.undo();
    expect(count()).toBe(0);
    store.redo();
    expect(node(store, a).type).toBe('bone');
    expect(b).toBeTruthy();
  });
});

describe('longitud y posición', () => {
  it('alargar un hueso desplaza a sus huesos hijos', () => {
    const { store, a, b, c } = chain();
    store.setProperty(a, 'length', 150);
    expect(node(store, a).length).toBe(150);
    expect(node(store, b).transform.x).toBe(150);
    near(applyToPoint(world(store, c), [0, 0]), [350, 100]);
  });

  it('solo el hueso raíz tiene posición propia: la x y la y de un hijo no se pueden cambiar', () => {
    const { store, a, b } = chain();
    store.setProperties(b, { x: 40, y: 20 });
    expect(node(store, b).transform.x).toBe(100);
    expect(node(store, b).transform.y).toBe(0);
    store.setProperties(a, { x: 40, y: 20 });
    expect(node(store, a).transform.x).toBe(40);
    expect(node(store, a).transform.y).toBe(20);
  });

  it('en Animate, rotación, longitud y posición del raíz crean keys', () => {
    const { store, a, b } = chain();
    store.addAnimation();
    store.setMode('animate');
    store.setPlayhead(10);
    store.setProperty(b, 'rotation', 30);
    store.setProperty(a, 'x', 150);
    store.setProperty(b, 'length', 120);
    const tracks = store.animation!.tracks.map((track) => `${track.nodeId === a ? 'a' : 'b'}.${track.property}`).sort();
    expect(tracks).toEqual(['a.x', 'b.length', 'b.rotation']);
  });

  it('un hueso hijo no acepta keys de x ni de y', () => {
    const { store, b } = chain();
    store.addAnimation();
    store.setMode('animate');
    store.setProperties(b, { x: 5, y: 5 });
    expect(store.animation!.tracks).toHaveLength(0);
  });
});

describe('parenting rígido', () => {
  it('arrastrar una forma sobre un hueso la cuelga de él sin moverla de donde estaba', () => {
    const { store, b } = chain();
    const id = store.addShape({ kind: 'rectangle', width: 20, height: 20, cornerRadius: 0 }, { x: 250, y: 130 });
    const before = world(store, id);
    store.moveNode(id, b, 0);
    expect(node(store, b).children.map((child) => child.id)).toContain(id);
    near([world(store, id)[4], world(store, id)[5]], [before[4], before[5]]);
  });

  it('al girar el hueso la forma colgada lo sigue sin deformarse', () => {
    const { store, b } = chain();
    const id = store.addShape({ kind: 'rectangle', width: 20, height: 20, cornerRadius: 0 }, { x: 250, y: 100 });
    store.moveNode(id, b, 0);
    store.setProperty(b, 'rotation', 90);
    const m = world(store, id);
    // El hueso b nace en (200, 100) y apunta ahora hacia abajo: la forma, a 50 px de su origen, queda en (200, 150).
    near([m[4], m[5]], [200, 150]);
    expect(m[0]).toBeCloseTo(0, 6);
    expect(m[1]).toBeCloseTo(1, 6);
  });

  it('sacarla del hueso tampoco la mueve', () => {
    const { store, b } = chain();
    const id = store.addShape({ kind: 'rectangle', width: 20, height: 20, cornerRadius: 0 }, { x: 250, y: 100 });
    store.moveNode(id, b, 0);
    store.setProperty(b, 'rotation', 90);
    const before = world(store, id);
    store.moveNode(id, null, 0);
    near([world(store, id)[4], world(store, id)[5]], [before[4], before[5]]);
  });

  it('un grupo también puede colgar de un hueso, y un hueso no cabe dentro de sí mismo ni de su descendiente', () => {
    const { store, a, c } = chain();
    store.addEmptyGroup([50, 50]);
    const group = store.getState().selection[0];
    store.moveNode(group, c, 0);
    expect(node(store, c).children.map((child) => child.id)).toContain(group);
    store.moveNode(a, c, 0);
    expect(node(store, a).children).toHaveLength(1);
    expect(store.artboard.children.some((child) => child.id === a)).toBe(true);
  });

  it('un hueso movido a otro hueso se coloca en su punta', () => {
    const store = new EditorStore();
    const a = store.addBone(null, [0, 0], [100, 0])!;
    const other = store.addBone(null, [0, 200], [50, 200])!;
    store.moveNode(other, a, 0);
    expect(node(store, other).transform.x).toBe(100);
    expect(node(store, other).transform.y).toBe(0);
  });

  describe('un hueso raíz con pistas x e y que pasa a colgar de otro', () => {
    function keyedRoot() {
      const store = new EditorStore();
      const a = store.addBone(null, [0, 0], [100, 0])!;
      const other = store.addBone(null, [0, 200], [50, 200])!;
      store.addAnimation();
      store.setMode('animate');
      store.setProperties(other, { x: 10, y: 220, rotation: 15 });
      expect(store.animation!.tracks.map((track) => track.property).sort()).toEqual(['rotation', 'x', 'y']);
      return { store, a, other };
    }

    it('pierde sus pistas x e y, conserva las demás y lo avisa con su nombre', () => {
      const { store, a, other } = keyedRoot();
      store.moveNode(other, a, 0);
      expect(store.animation!.tracks.map((track) => track.property)).toEqual(['rotation']);
      expect(store.getState().notice?.text).toContain(node(store, other).name);
      expect(store.getState().notice?.text).toContain('x e y');
    });

    it('un solo Ctrl+Z devuelve el hueso a la raíz con sus pistas', () => {
      const { store, a, other } = keyedRoot();
      store.moveNode(other, a, 0);
      store.undo();
      expect(store.animation!.tracks.map((track) => track.property).sort()).toEqual(['rotation', 'x', 'y']);
      expect(store.artboard.children.some((child) => child.id === other)).toBe(true);
    });

    it('si no tenía pistas x ni y, no avisa', () => {
      const store = new EditorStore();
      const a = store.addBone(null, [0, 0], [100, 0])!;
      const other = store.addBone(null, [0, 200], [50, 200])!;
      store.moveNode(other, a, 0);
      expect(store.getState().notice).toBeNull();
    });
  });
});

describe('Bind y pesos', () => {
  function rigged() {
    const { store, a, b, c } = chain();
    store.addShape(straightPath([[100, 90], [150, 90], [250, 90], [350, 90]]), { x: 0, y: 0 });
    const shape = store.getState().selection[0];
    return { store, a, b, c, shape };
  }

  it('Bind enlaza el trazado seleccionado a los huesos seleccionados: cada vértice, 100 % al hueso más cercano', () => {
    const { store, a, b, c, shape } = rigged();
    store.select([shape, a, b, c]);
    store.bindSelection();
    const skin = node<ShapeNode>(store, shape).skin!;
    expect(skin.tendons.map((tendon) => tendon.boneId)).toEqual([a, b, c]);
    expect(skin.weights[0].map((vertex) => vertex)).toEqual([[{ tendon: 0, weight: 1 }], [{ tendon: 0, weight: 1 }], [{ tendon: 1, weight: 1 }], [{ tendon: 2, weight: 1 }]]);
    expect(store.getState().selection).toEqual([shape, a, b, c]);
  });

  it('con un solo hueso seleccionado enlaza solo a ese hueso', () => {
    const { store, b, shape } = rigged();
    store.select([shape, b]);
    store.bindSelection();
    expect(node<ShapeNode>(store, shape).skin!.tendons).toHaveLength(1);
  });

  it('es un solo paso de deshacer', () => {
    const { store, a, shape } = rigged();
    store.select([shape, a]);
    store.bindSelection();
    store.undo();
    expect(node<ShapeNode>(store, shape).skin).toBeUndefined();
    store.redo();
    expect(node<ShapeNode>(store, shape).skin).toBeDefined();
  });

  it('solo se enlazan trazados: una forma procedural se rechaza con un aviso y no cambia nada', () => {
    const { store, a } = rigged();
    const rectangle = store.addShape({ kind: 'rectangle', width: 40, height: 40, cornerRadius: 0 }, { x: 100, y: 100 });
    store.select([rectangle, a]);
    const steps = store.getState().history.past.length;
    store.bindSelection();
    expect(node<ShapeNode>(store, rectangle).skin).toBeUndefined();
    expect(store.getState().history.past.length).toBe(steps);
    expect(store.getState().notice?.text).toContain('trazado');
  });

  it('sin huesos o sin trazado en la selección avisa', () => {
    const { store, a, shape } = rigged();
    store.select([shape]);
    store.bindSelection();
    expect(store.getState().notice?.text).toContain('hueso');
    store.select([a]);
    store.bindSelection();
    expect(store.getState().notice?.text).toContain('trazado');
  });

  it('Unbind quita el enlace', () => {
    const { store, a, shape } = rigged();
    store.select([shape, a]);
    store.bindSelection();
    store.unbindShape(shape);
    expect(node<ShapeNode>(store, shape).skin).toBeUndefined();
  });

  it('editar los pesos de un vértice los normaliza a 100 % y es deshacible', () => {
    const { store, a, b, c, shape } = rigged();
    store.select([shape, a, b, c]);
    store.bindSelection();
    store.setVertexWeights(shape, 0, 1, [{ tendon: 0, weight: 60 }, { tendon: 1, weight: 20 }]);
    const stored = node<ShapeNode>(store, shape).skin!.weights[0][1];
    expect(stored.reduce((sum, w) => sum + w.weight, 0)).toBeCloseTo(1, 12);
    expect(stored.find((w) => w.tendon === 0)!.weight).toBeCloseTo(0.75, 12);
    store.undo();
    expect(node<ShapeNode>(store, shape).skin!.weights[0][1]).toEqual([{ tendon: 0, weight: 1 }]);
  });

  it('borrar un hueso quita su peso: el reparto se renormaliza y, sin huesos, la forma queda sin Bind', () => {
    const { store, a, b, c, shape } = rigged();
    store.select([shape, a, b, c]);
    store.bindSelection();
    store.setVertexWeights(shape, 0, 2, [{ tendon: 1, weight: 0.5 }, { tendon: 2, weight: 0.5 }]);
    store.select([c]);
    store.deleteSelection();
    const skin = node<ShapeNode>(store, shape).skin!;
    expect(skin.tendons.map((tendon) => tendon.boneId)).toEqual([a, b]);
    expect(skin.weights[0][2]).toEqual([{ tendon: 1, weight: 1 }]);
    expect(skin.weights[0][3]).toEqual([{ tendon: 0, weight: 1 }]);
    store.select([a]);
    store.deleteSelection();
    expect(node<ShapeNode>(store, shape).skin).toBeUndefined();
    expect(store.artboard.children.every((child) => child.type !== 'bone')).toBe(true);
  });

  it('duplicar la cadena con su forma enlazada hace que la copia siga a los huesos copiados', () => {
    const { store, a, shape } = rigged();
    store.select([shape, a]);
    store.bindSelection();
    store.select([shape, a]);
    store.duplicateSelection();
    const boneIds: string[] = [];
    walkNodes(store.artboard.children, (n) => {
      if (n.type === 'bone') boneIds.push(n.id);
    });
    expect(boneIds).toHaveLength(6);
    const copies: ShapeNode[] = [];
    walkNodes(store.artboard.children, (n) => {
      if (n.type === 'shape' && n.skin) copies.push(n);
    });
    expect(copies).toHaveLength(2);
    expect(copies[0].skin!.tendons[0].boneId).not.toBe(copies[1].skin!.tendons[0].boneId);
  });

  it('mover un vértice de un trazado enlazado no desalinea los pesos; añadir o quitar vértices quita el Bind', () => {
    const { store, a, shape } = rigged();
    store.select([shape, a]);
    store.bindSelection();
    store.updateNode(shape, (n) => {
      if (n.type === 'shape' && n.geometry.kind === 'path') n.geometry.paths[0].vertices[1] = [160, 95];
    });
    expect(node<ShapeNode>(store, shape).skin).toBeDefined();
    store.updateNode(shape, (n) => {
      if (n.type === 'shape' && n.geometry.kind === 'path') {
        const path = n.geometry.paths[0];
        path.vertices.push([400, 90]);
        path.inTangents.push([0, 0]);
        path.outTangents.push([0, 0]);
      }
    });
    expect(node<ShapeNode>(store, shape).skin).toBeUndefined();
  });
});
