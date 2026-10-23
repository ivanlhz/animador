// Recortes (Clipping de Rive, F79): reglas del modelo, sin pintar nada.
import { describe, expect, it } from 'vitest';
import { duplicateNodes, ungroupNode } from './editing';
import { activeClips, canBeClipped, canBeClipSource, clipSourceAllowed, newClip, pruneClips } from './clips';
import { createArtboard, createBone, createGroup, createImage, createShape, createText } from './factory';
import { findNode, removeNode } from './tree';

const circle = (name = 'Círculo') => createShape({ kind: 'ellipse', width: 60, height: 60 }, { x: 50, y: 50 }, name);
const box = (name = 'Caja') => createShape({ kind: 'rectangle', width: 100, height: 40, cornerRadius: 0 }, { x: 50, y: 50 }, name);

describe('qué se puede recortar y qué recorta', () => {
  it('recortan las formas que no son texto; se recorta cualquier cosa menos un hueso', () => {
    expect(canBeClipSource(circle())).toBe(true);
    expect(canBeClipSource(createText('Hola'))).toBe(false);
    expect(canBeClipSource(createGroup([circle()]))).toBe(false);
    expect(canBeClipSource(createBone(40))).toBe(false);
    for (const node of [circle(), createText('Hola'), createGroup([circle()])]) expect(canBeClipped(node)).toBe(true);
    expect(canBeClipped(createBone(40))).toBe(false);
  });

  it('un nodo no se recorta consigo mismo y la fuente tiene que existir en el artboard', () => {
    const artboard = createArtboard('A');
    const a = box();
    const b = circle();
    const text = createText('x');
    artboard.children.push(a, b, text);
    expect(clipSourceAllowed(artboard, a.id, b.id)).toBe(true);
    expect(clipSourceAllowed(artboard, a.id, a.id)).toBe(false);
    expect(clipSourceAllowed(artboard, a.id, text.id)).toBe(false);
    expect(clipSourceAllowed(artboard, a.id, 'no-existe')).toBe(false);
  });

  it('un recorte nuevo no tiene fuente, no invierte y está activo', () => {
    const clip = newClip();
    expect(clip).toMatchObject({ sourceId: null, invert: false });
    expect(clip.enabled).toBeUndefined();
    expect(newClip().id).not.toBe(clip.id);
  });

  it('solo cuentan los recortes con fuente y no apagados', () => {
    const node = box();
    node.clips = [
      { id: 'a', sourceId: 'x', invert: false },
      { id: 'b', sourceId: null, invert: false },
      { id: 'c', sourceId: 'y', invert: true, enabled: false },
      { id: 'd', sourceId: 'z', invert: true, enabled: true },
    ];
    expect(activeClips(node).map((c) => c.id)).toEqual(['a', 'd']);
    expect(activeClips(circle())).toEqual([]);
  });
});

describe('al borrar, duplicar o desagrupar', () => {
  it('quitar la fuente quita el recorte (también el de un descendiente), y los demás se quedan', () => {
    const artboard = createArtboard('A');
    const clipped = box();
    const inner = box('Interior');
    const group = createGroup([inner]);
    const source = circle();
    const other = circle('Otra');
    clipped.clips = [{ id: 'k1', sourceId: source.id, invert: false }, { id: 'k2', sourceId: other.id, invert: true }];
    inner.clips = [{ id: 'k3', sourceId: source.id, invert: false }];
    artboard.children.push(clipped, group, source, other);
    removeNode(artboard, source.id);
    expect(clipped.clips).toEqual([{ id: 'k2', sourceId: other.id, invert: true }]);
    expect(inner.clips).toBeUndefined();
  });

  it('un recorte sin fuente sobrevive a pruneClips', () => {
    const artboard = createArtboard('A');
    const node = box();
    node.clips = [{ id: 'k', sourceId: null, invert: false }];
    artboard.children.push(node);
    pruneClips(artboard, new Set(['otro']));
    expect(node.clips).toHaveLength(1);
  });

  it('duplicar una forma con recorte da un recorte nuevo con la misma fuente', () => {
    const artboard = createArtboard('A');
    const source = circle();
    const node = box();
    node.clips = [{ id: 'k', sourceId: source.id, invert: true, enabled: false }];
    artboard.children.push(source, node);
    const [copyId] = duplicateNodes(artboard, [node.id]);
    const copy = findNode(artboard, copyId)!;
    expect(copy.clips).toHaveLength(1);
    expect(copy.clips![0]).toMatchObject({ sourceId: source.id, invert: true, enabled: false });
    expect(copy.clips![0].id).not.toBe('k');
  });

  it('duplicar la forma junto con la que recorta hace que la copia use la copia de la fuente', () => {
    const artboard = createArtboard('A');
    const source = circle();
    const node = box();
    node.clips = [{ id: 'k', sourceId: source.id, invert: false }];
    const group = createGroup([source, node]);
    artboard.children.push(group);
    const [copyId] = duplicateNodes(artboard, [group.id]);
    const copy = findNode(artboard, copyId)!;
    if (copy.type !== 'group') throw new Error('Se esperaba un grupo');
    const [copySource, copyNode] = copy.children;
    expect(copyNode.clips![0].sourceId).toBe(copySource.id);
    expect(copySource.id).not.toBe(source.id);
  });

  it('desagrupar un grupo recortado pasa el recorte a cada hijo, antes que los suyos', () => {
    const artboard = createArtboard('A');
    const source = circle();
    const a = box('A');
    const b = box('B');
    b.clips = [{ id: 'propio', sourceId: source.id, invert: true }];
    const group = createGroup([a, b]);
    group.clips = [{ id: 'g', sourceId: source.id, invert: false }];
    artboard.children.push(source, group);
    ungroupNode(artboard, group.id);
    expect(a.clips).toHaveLength(1);
    expect(a.clips![0]).toMatchObject({ sourceId: source.id, invert: false });
    expect(a.clips![0].id).not.toBe('g');
    expect(b.clips!.map((c) => c.invert)).toEqual([false, true]);
  });

  it('una imagen también se recorta', () => {
    expect(canBeClipped(createImage({ id: 'asset', name: 'a.png', format: 'png', width: 10, height: 10, data: '' }))).toBe(true);
  });
});
