// Tipos de vértice y pistas de vértices en el archivo (F76): ida y vuelta, validación y archivos anteriores.
import { describe, expect, it } from 'vitest';
import { createAnimation, createDocument, createId, createShape } from '../model/factory';
import { upsertKeyframe } from '../model/keyframes';
import type { AnimDocument, BezierPath, ShapeNode, Vec2 } from '../model/types';
import { parseProject, parseProjectWithNotes, serializeProject } from './projectFile';

const zero: Vec2 = [0, 0];

function sample(path: Partial<BezierPath> = {}): { document: AnimDocument; shape: ShapeNode } {
  const document = createDocument();
  const shape = createShape({ kind: 'path', paths: [{ vertices: [[0, 0], [100, 0], [200, 0]], inTangents: [zero, [-20, 0], zero], outTangents: [zero, [20, 0], zero], closed: false, ...path }] });
  const animation = createAnimation('Anim');
  for (const property of ['vertex:0:0:x', 'vertex:0:1:outDistance'] as const) {
    upsertKeyframe(animation, shape.id, property, { id: createId('key'), frame: 0, value: 5, interpolation: { type: 'linear' } });
  }
  document.artboards[0].children.push(shape);
  document.artboards[0].animations.push(animation);
  return { document, shape };
}

const roundTrip = (document: AnimDocument) => parseProjectWithNotes(serializeProject(document));

describe('vértices en el archivo', () => {
  it('ida y vuelta sin pérdida con tipos y pistas de vértices', () => {
    const { document } = sample({ types: ['straight', 'detached', 'straight'] });
    const opened = roundTrip(document);
    expect(opened.document).toEqual(document);
    expect(opened.notes).toEqual([]);
  });

  it('un documento sin tipos ni pistas de vértices abre igual y no escribe campos nuevos', () => {
    const document = createDocument();
    document.artboards[0].children.push(createShape({ kind: 'path', paths: [{ vertices: [[0, 0], [10, 10]], inTangents: [zero, zero], outTangents: [zero, zero], closed: false }] }));
    const text = serializeProject(document);
    expect(text).not.toContain('"types"');
    expect(text).not.toContain('vertex:');
    expect(parseProject(text)).toEqual(document);
  });

  it('descarta unos tipos que no son válidos y lo avisa', () => {
    for (const types of [['straight', 'zigzag', 'straight'], ['straight'], 'mirrored']) {
      const { document, shape } = sample();
      (shape.geometry as unknown as { paths: Record<string, unknown>[] }).paths[0].types = types;
      const opened = roundTrip(document);
      const path = (opened.document.artboards[0].children[0] as ShapeNode).geometry;
      expect(path.kind === 'path' && path.paths[0].types).toBeUndefined();
      expect(opened.notes.join(' ')).toMatch(/tipos de vértice/);
    }
  });

  it('quita las pistas de un vértice que no existe, de un canal que su tipo no admite o con un nombre roto', () => {
    const { document, shape } = sample();
    const animation = document.artboards[0].animations[0];
    for (const property of ['vertex:0:9:x', 'vertex:3:0:x', 'vertex:0:0:outDistance', 'vertex:cero', 'vertex:0:1:zoom'] as const) {
      animation.tracks.push({ nodeId: shape.id, property: property as never, keyframes: [{ id: createId('key'), frame: 0, value: 1, interpolation: { type: 'linear' } }] });
    }
    const opened = roundTrip(document);
    expect(opened.document.artboards[0].animations[0].tracks.map((t) => t.property)).toEqual(['vertex:0:0:x', 'vertex:0:1:outDistance']);
    expect(opened.notes.join(' ')).toMatch(/3 pistas|5 pistas/);
  });

  it('quita las pistas de vértices de un nodo que ya no es un trazado', () => {
    const { document, shape } = sample();
    shape.geometry = { kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 };
    const opened = roundTrip(document);
    expect(opened.document.artboards[0].animations[0].tracks).toHaveLength(0);
  });
});
