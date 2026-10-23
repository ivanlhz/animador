// Huesos y Bind en el archivo de proyecto (F61): ida y vuelta, validación y compatibilidad con los documentos antiguos.
import { describe, expect, it } from 'vitest';
import { BONE_RIG, boneRigExample } from '../examples/boneRigExample';
import { createBone, createDocument, createGroup, createShape } from '../model/factory';
import { walkNodes } from '../model/tree';
import type { AnimDocument, BoneNode, ShapeNode } from '../model/types';
import { parseProject, parseProjectWithNotes, serializeProject } from './projectFile';

const mutate = (document: AnimDocument, change: (document: AnimDocument) => void) => {
  const copy = JSON.parse(serializeProject(document));
  change(copy.document);
  return JSON.stringify(copy);
};
const ribbon = (document: AnimDocument): ShapeNode => {
  let found: ShapeNode | undefined;
  walkNodes(document.artboards[0].children, (node) => {
    if (node.type === 'shape' && node.name === BONE_RIG.shape) found = node;
  });
  return found!;
};

describe('archivo con huesos y Bind', () => {
  it('la cinta con sus huesos, pesos y animación se guarda y se abre sin pérdidas', () => {
    const document = boneRigExample();
    expect(parseProject(serializeProject(document))).toEqual(document);
  });

  it('un documento sin huesos (anterior a F61) abre igual', () => {
    const document = createDocument();
    document.artboards[0].children.push(createGroup([createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 })]));
    expect(parseProject(serializeProject(document))).toEqual(document);
  });

  it('rechaza un hueso sin children o con una longitud negativa', () => {
    const document = createDocument();
    document.artboards[0].children.push(createBone(50));
    expect(() => parseProject(mutate(document, (d) => delete (d.artboards[0].children[0] as Partial<BoneNode>).children))).toThrow('Hueso sin children');
    expect(() => parseProject(mutate(document, (d) => ((d.artboards[0].children[0] as BoneNode).length = -1)))).toThrow('Longitud de hueso no válida');
  });

  it('rechaza un Bind con un hueso que no existe, con pesos que no suman 1 o con más de 4 por vértice', () => {
    const document = boneRigExample();
    expect(() => parseProject(mutate(document, (d) => (ribbon(d).skin!.tendons[0].boneId = 'nada')))).toThrow('Bind no válido');
    expect(() => parseProject(mutate(document, (d) => (ribbon(d).skin!.weights[0][0] = [{ tendon: 0, weight: 0.5 }])))).toThrow('Bind no válido');
    expect(() =>
      parseProject(mutate(document, (d) => (ribbon(d).skin!.weights[0][0] = [0, 1, 2, 0, 1].map((tendon) => ({ tendon, weight: 0.2 }))))),
    ).toThrow('Bind no válido');
    expect(() => parseProject(mutate(document, (d) => (ribbon(d).skin!.weights[0] = ribbon(d).skin!.weights[0].slice(1))))).toThrow('Bind no válido');
    expect(() => parseProject(mutate(document, (d) => (ribbon(d).skin!.weights[0][0] = [{ tendon: 7, weight: 1 }])))).toThrow('Bind no válido');
  });

  it('rechaza un Bind en una forma que no es un trazado', () => {
    const document = createDocument();
    const rectangle = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 });
    const bone = createBone(10);
    document.artboards[0].children.push(rectangle, bone);
    const identity = [1, 0, 0, 1, 0, 0];
    expect(() =>
      parseProject(mutate(document, (d) => ((d.artboards[0].children[0] as unknown as Record<string, unknown>).skin = { bind: identity, tendons: [{ boneId: bone.id, bind: identity }], weights: [] }))),
    ).toThrow('Bind no válido');
  });

  it('un hueso hijo de otro se recoloca en su punta aunque el archivo se haya editado a mano', () => {
    const copy = mutate(boneRigExample(), (d) => {
      const root = d.artboards[0].children[1] as BoneNode;
      (root.children[0] as BoneNode).transform.x = 5;
    });
    const root = parseProject(copy).artboards[0].children[1] as BoneNode;
    expect((root.children[0] as BoneNode).transform.x).toBe(BONE_RIG.length);
  });

  it('una matriz de tendón singular (toda a ceros) no se abre en silencio: se quita el Bind de esa forma y se avisa', () => {
    const opened = parseProjectWithNotes(mutate(boneRigExample(), (d) => (ribbon(d).skin!.tendons[1].bind = [0, 0, 0, 0, 0, 0])));
    expect(ribbon(opened.document).skin).toBeUndefined();
    expect(opened.notes).toHaveLength(1);
    expect(opened.notes[0]).toContain(BONE_RIG.shape);
    expect(opened.notes[0]).toContain('Bind');
  });

  it('lo mismo con la matriz de la propia forma, y una matriz válida no avisa', () => {
    const opened = parseProjectWithNotes(mutate(boneRigExample(), (d) => (ribbon(d).skin!.bind = [1, 2, 2, 4, 0, 0])));
    expect(ribbon(opened.document).skin).toBeUndefined();
    expect(opened.notes).toHaveLength(1);
    expect(parseProjectWithNotes(serializeProject(boneRigExample())).notes).toEqual([]);
  });

  it('un hueso hijo con la x mal escrita se recoloca y se avisa con su nombre', () => {
    const opened = parseProjectWithNotes(mutate(boneRigExample(), (d) => ((((d.artboards[0].children[1] as BoneNode).children[0]) as BoneNode).transform.x = 5)));
    expect(opened.notes).toHaveLength(1);
    expect(opened.notes[0]).toContain(BONE_RIG.bones[1]);
    expect(opened.notes[0]).toContain('punta');
  });

  it('un hueso hijo con la posición correcta no avisa', () => {
    expect(parseProjectWithNotes(serializeProject(boneRigExample())).notes).toEqual([]);
  });
});
