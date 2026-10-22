// Restricciones, Pointer Move y Align Target en el archivo de proyecto (F73): ida y vuelta, validación y referencias.
import { describe, expect, it } from 'vitest';
import { gatoOjosExample } from '../examples/gatoOjosExample';
import { duplicateNodes } from '../model/editing';
import { createArtboard, createGroup, createShape } from '../model/factory';
import { removeNodeReferences } from '../model/stateMachine';
import { walkNodes } from '../model/tree';
import type { AnimDocument, SceneNode } from '../model/types';
import { parseProject, serializeProject } from './projectFile';

const mutate = (document: AnimDocument, change: (document: AnimDocument) => void) => {
  const copy = JSON.parse(serializeProject(document));
  change(copy.document);
  return JSON.stringify(copy);
};
const byName = (document: AnimDocument, name: string) => {
  let found: SceneNode | undefined;
  walkNodes(document.artboards[0].children, (node) => {
    if (node.name === name) found = node;
  });
  return found!;
};
/** Una pupila del gato: la que lleva la restricción. */
const constraintOf = (document: AnimDocument) => byName(document, 'Pupila izquierda').constraints![0];

describe('archivo con restricciones y listeners de F73', () => {
  it('el gato se guarda y se abre sin pérdidas', () => {
    const document = gatoOjosExample();
    expect(parseProject(serializeProject(document))).toEqual(document);
  });

  it('rechaza una restricción con un target que no existe, con un modo desconocido o con fuerza fuera de 0..1', () => {
    const document = gatoOjosExample();
    expect(() => parseProject(mutate(document, (d) => (constraintOf(d).targetId = 'nada')))).toThrow('Restricción no válida');
    expect(() => parseProject(mutate(document, (d) => ((constraintOf(d) as { mode: string }).mode = 'cerca')))).toThrow('Restricción no válida');
    expect(() => parseProject(mutate(document, (d) => (constraintOf(d).strength = 2)))).toThrow('Restricción no válida');
  });

  it('un listener puede tener de target el artboard, y su acción Align Target debe apuntar a un nodo que exista', () => {
    const document = gatoOjosExample();
    const artboardId = document.artboards[0].id;
    const listener = (d: AnimDocument) => d.artboards[0].stateMachines[0].listeners[0];
    // El gato tiene el artboard de target y vuelve igual de un archivo.
    expect(listener(document).targetId).toBe(artboardId);
    expect(listener(parseProject(serializeProject(document))).targetId).toBe(artboardId);
    expect(() => parseProject(mutate(document, (d) => ((listener(d).actions[0] as { targetId: string }).targetId = 'nada')))).toThrow('Listener no válido');
    expect(() => parseProject(mutate(document, (d) => ((listener(d).actions[0] as { preserveOffset: unknown }).preserveOffset = 'si')))).toThrow('Listener no válido');
    expect(() => parseProject(mutate(document, (d) => ((listener(d) as { event: string }).event = 'pointerDrag')))).toThrow('Listener no válido');
  });
});

describe('referencias a nodos', () => {
  it('borrar un nodo deja sin target a las restricciones y a las acciones Align Target que lo usaban, pero no al artboard', () => {
    const document = gatoOjosExample();
    const artboard = document.artboards[0];
    const centre = byName(document, 'Centro ojo izquierdo');
    const left = byName(document, 'Ojo izquierdo');
    if (left.type !== 'group') throw new Error('Ojo izquierdo es un grupo');
    left.children = left.children.filter((n) => n.id !== centre.id);
    removeNodeReferences(artboard);
    expect(constraintOf(document).targetId).toBeNull();
    expect(byName(document, 'Pupila derecha').constraints![0].targetId).not.toBeNull();
    expect(artboard.stateMachines[0].listeners[0].targetId).toBe(artboard.id);
    const pupilLeft = byName(document, 'Pupila izquierda');
    artboard.children = artboard.children.filter((n) => n.name !== 'Ojo derecho');
    removeNodeReferences(artboard);
    expect(artboard.stateMachines[0].listeners[0].actions.map((a) => (a.type === 'alignTarget' ? a.targetId : 'otra'))).toEqual([pupilLeft.id, null]);
  });

  it('duplicar un grupo con restricciones da ids nuevos y las lleva al target de la copia (o al mismo si está fuera)', () => {
    const artboard = createArtboard('A', 400, 400);
    const centre = createGroup([], {}, 'Centro');
    const pupil = createShape({ kind: 'ellipse', width: 4, height: 4 }, {}, 'Pupila');
    pupil.constraints = [{ id: 'c1', kind: 'distance', targetId: centre.id, distance: 5, mode: 'closer', strength: 1 }];
    const outside = createGroup([], {}, 'Fuera');
    const other = createShape({ kind: 'ellipse', width: 4, height: 4 }, {}, 'Otra');
    other.constraints = [{ id: 'c2', kind: 'distance', targetId: outside.id, distance: 5, mode: 'closer', strength: 1 }];
    const eye = createGroup([centre, pupil, other], {}, 'Ojo');
    artboard.children.push(eye, outside);
    const [copyId] = duplicateNodes(artboard, [eye.id]);
    const copy = artboard.children.find((n) => n.id === copyId)!;
    if (copy.type !== 'group') throw new Error('la copia es un grupo');
    const [copyCentre, copyPupil, copyOther] = copy.children;
    expect(copyPupil.constraints![0].targetId).toBe(copyCentre.id);
    expect(copyPupil.constraints![0].id).not.toBe('c1');
    expect(copyOther.constraints![0].targetId).toBe(outside.id);
    expect(pupil.constraints![0].targetId).toBe(centre.id);
  });
});
