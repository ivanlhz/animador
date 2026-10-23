// Recortes (F79) en el archivo de proyecto: ida y vuelta, validación y compatibilidad con los archivos anteriores.
import { describe, expect, it } from 'vitest';
import { gatoOjosExample } from '../examples/gatoOjosExample';
import { createArtboard, createBone, createDocument, createShape, createText } from '../model/factory';
import type { AnimDocument, Clip, SceneNode } from '../model/types';
import { parseProject, serializeProject } from './projectFile';

function documentWithClip(clip: Partial<Clip> = {}): { document: AnimDocument; clipped: SceneNode; source: SceneNode } {
  const document = createDocument();
  const artboard = document.artboards[0];
  const clipped = createShape({ kind: 'rectangle', width: 100, height: 60, cornerRadius: 0 }, {}, 'Recortada');
  const source = createShape({ kind: 'ellipse', width: 40, height: 40 }, {}, 'Fuente');
  clipped.clips = [{ id: 'k1', sourceId: source.id, invert: true, ...clip }];
  artboard.children.push(clipped, source);
  return { document, clipped, source };
}

const mutate = (document: AnimDocument, change: (clip: Record<string, unknown>) => void) => {
  const copy = JSON.parse(serializeProject(document));
  change(copy.document.artboards[0].children[0].clips[0]);
  return JSON.stringify(copy);
};

describe('archivo con recortes', () => {
  it('se guardan y se abren sin pérdidas, con enabled y con un recorte sin forma', () => {
    const { document, clipped } = documentWithClip({ enabled: false });
    clipped.clips!.push({ id: 'k2', sourceId: null, invert: false });
    expect(parseProject(serializeProject(document))).toEqual(document);
  });

  it('un documento anterior a F79 abre igual (sin clips)', () => {
    const document = gatoOjosExample();
    expect(JSON.stringify(document)).not.toContain('"clips"');
    expect(parseProject(serializeProject(document))).toEqual(document);
  });

  it('rechaza una forma que no existe, que es el propio nodo o que es texto', () => {
    const { document } = documentWithClip();
    expect(() => parseProject(mutate(document, (clip) => (clip.sourceId = 'nada')))).toThrow('Recorte no válido');
    expect(() => parseProject(mutate(document, (clip) => (clip.sourceId = document.artboards[0].children[0].id)))).toThrow('Recorte no válido');
    const withText = documentWithClip();
    const text = createText('Hola');
    withText.document.artboards[0].children.push(text);
    expect(() => parseProject(mutate(withText.document, (clip) => (clip.sourceId = text.id)))).toThrow('Recorte no válido');
  });

  it('rechaza invert o enabled que no son booleanos, y clips que no son una lista', () => {
    const { document } = documentWithClip();
    expect(() => parseProject(mutate(document, (clip) => (clip.invert = 'sí')))).toThrow('Recorte no válido');
    expect(() => parseProject(mutate(document, (clip) => (clip.enabled = 1)))).toThrow('Recorte no válido');
    const copy = JSON.parse(serializeProject(document));
    copy.document.artboards[0].children[0].clips = { id: 'k' };
    expect(() => parseProject(JSON.stringify(copy))).toThrow('Recorte no válido');
  });

  it('un hueso no puede llevar recortes', () => {
    const document = createDocument();
    const artboard: ReturnType<typeof createArtboard> = document.artboards[0];
    const bone = createBone(50);
    const source = createShape({ kind: 'ellipse', width: 40, height: 40 });
    bone.clips = [{ id: 'k', sourceId: source.id, invert: false }];
    artboard.children.push(bone, source);
    expect(() => parseProject(serializeProject(document))).toThrow('Recorte no válido');
  });
});
