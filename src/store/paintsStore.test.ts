// Pinturas sobre el store: pegar keys en otra capa y el preset Draw Stroke con la lista de pinturas.
import { describe, expect, it } from 'vitest';
import { firstFill, firstStroke, paintProperty, trimProperties } from '../model/paints';
import { findNode } from '../model/tree';
import type { ShapeNode } from '../model/types';
import { applyPreset, presetAppliesTo, PRESETS } from '../presets/animationPresets';
import { EditorStore } from './editorStore';

function setup() {
  const store = new EditorStore();
  const id = store.addShape({ kind: 'rectangle', width: 40, height: 40, cornerRadius: 0 }, { x: 50, y: 50 });
  const shape = () => findNode(store.artboard, id) as ShapeNode;
  store.addShapePaint(id, 'stroke');
  return { store, id, shape };
}

describe('pegar keys de pintura en otra capa', () => {
  it('van a la pintura equivalente de la forma de destino', () => {
    const { store, id, shape } = setup();
    const other = store.addShape({ kind: 'ellipse', width: 30, height: 30 }, { x: 200, y: 50 });
    store.addAnimation();
    store.setMode('animate');
    store.setPlayhead(10);
    store.setProperty(id, paintProperty(firstFill(shape())!.id, 'color'), [0, 1, 0, 1]);
    store.selectKeys(store.animation!.tracks[0].keyframes.map((key) => key.id));
    store.copySelectedKeys();
    store.select([other]);
    store.setPlayhead(20);
    store.pasteKeys();
    const target = findNode(store.artboard, other) as ShapeNode;
    const pasted = store.animation!.tracks.find((track) => track.nodeId === other)!;
    expect(pasted.property).toBe(paintProperty(firstFill(target)!.id, 'color'));
    expect(pasted.keyframes.map((key) => [key.frame, key.value])).toEqual([[20, [0, 1, 0, 1]]]);
    expect(store.getState().notice).toBeNull();
  });
});

describe('Draw Stroke sobre una forma con un solo Fill', () => {
  const draw = (store: EditorStore, id: string) => {
    store.select([id]);
    store.applyPreset('drawStroke', 'new');
    return store.animation!;
  };

  it('crea el Stroke con el color del Fill y anima el recorte de todas las pinturas', () => {
    const { store, id, shape } = setup();
    store.updateNode(id, (node) => node.type === 'shape' && node.paints.splice(1, 1));
    const animation = draw(store, id);
    expect(shape().paints.map((paint) => paint.kind)).toEqual(['fill', 'stroke']);
    expect(firstStroke(shape())).toMatchObject({ enabled: true, paint: firstFill(shape())!.paint });
    const trimEnds = trimProperties(shape(), 'trimEnd');
    expect(trimEnds).toHaveLength(2);
    for (const property of trimEnds) expect(animation.tracks.find((track) => track.property === property)?.keyframes.map((key) => key.value)).toEqual([0, 1]);
    expect(animation.tracks.some((track) => track.property === paintProperty(firstFill(shape())!.id, 'color'))).toBe(true);
  });

  it('no es aplicable a un texto', () => {
    const store = new EditorStore();
    const id = store.addText([0, 0], null, 'a');
    store.endTextEdit();
    const preset = PRESETS.find((candidate) => candidate.id === 'drawStroke')!;
    expect(presetAppliesTo(preset, findNode(store.artboard, id)!)).toBe(false);
    expect(() => applyPreset(store.document, { artboardId: store.artboard.id, nodeId: id, presetId: 'drawStroke', target: 'new', playheadFrame: 0 })).toThrow();
  });
});
