// El Inspector de F85 fase B conserva Fill, Stroke y Trim Path sobre la lista de pinturas: lo que el store hace por él.
import { describe, expect, it } from 'vitest';
import { firstFill, firstStroke, paintProperty, setFirstPaintEnabled, trimEffectOf, trimProperties } from '../model/paints';
import { findNode } from '../model/tree';
import type { ShapeNode } from '../model/types';
import { applyPreset, presetAppliesTo, PRESETS } from '../presets/animationPresets';
import { EditorStore } from './editorStore';

function setup() {
  const store = new EditorStore();
  const id = store.addShape({ kind: 'rectangle', width: 40, height: 40, cornerRadius: 0 }, { x: 50, y: 50 });
  const shape = () => findNode(store.artboard, id) as ShapeNode;
  store.updateNode(id, (node) => node.type === 'shape' && setFirstPaintEnabled(node, 'stroke', true));
  return { store, id, shape };
}

const trims = (shape: ShapeNode) => shape.paints.map((paint) => trimEffectOf(paint));

describe('Trim Path del Inspector sobre varias pinturas', () => {
  it('en Design escribe el canal en el Trim de todas las pinturas, creándolo si faltaba, en un solo deshacer', () => {
    const { store, id, shape } = setup();
    expect(trims(shape())).toEqual([undefined, undefined]);
    store.setTrim(id, 'trimEnd', 0.4);
    expect(trims(shape()).map((trim) => trim?.end)).toEqual([0.4, 0.4]);
    store.setTrim(id, 'trimStart', 0.1);
    store.undo();
    expect(trims(shape()).map((trim) => [trim?.start, trim?.end])).toEqual([[0, 0.4], [0, 0.4]]);
    store.undo();
    expect(trims(shape())).toEqual([undefined, undefined]);
  });

  it('el modo se escribe en todas', () => {
    const { store, id, shape } = setup();
    store.setTrimMode(id, 'sequential');
    expect(trims(shape()).map((trim) => trim?.mode)).toEqual(['sequential', 'sequential']);
  });

  it('en Animate cada pintura recibe su key en el mismo paso de deshacer', () => {
    const { store, id, shape } = setup();
    store.addAnimation();
    store.setMode('animate');
    store.setPlayhead(10);
    store.setTrim(id, 'trimEnd', 0.5);
    const properties = trimProperties(shape(), 'trimEnd');
    expect(properties).toHaveLength(2);
    expect(store.animation!.tracks.map((track) => track.property).sort()).toEqual([...properties].sort());
    expect(store.animation!.tracks.every((track) => track.keyframes.length === 1 && track.keyframes[0].frame === 10 && track.keyframes[0].value === 0.5)).toBe(true);
    // El diseño no cambia: la key lleva el valor.
    expect(trims(shape()).map((trim) => trim?.end)).toEqual([1, 1]);
    store.undo();
    expect(store.animation!.tracks).toEqual([]);
  });

  it('el botón de key del Trim pone y quita la key en las dos pinturas', () => {
    const { store, id, shape } = setup();
    store.addAnimation();
    store.setMode('animate');
    store.setPlayhead(5);
    store.toggleTrimKey(id, 'trimOffset');
    expect(store.animation!.tracks).toHaveLength(2);
    expect(store.animation!.tracks.every((track) => track.keyframes.length === 1)).toBe(true);
    expect(trimProperties(shape(), 'trimOffset')).toHaveLength(2);
    store.toggleTrimKey(id, 'trimOffset');
    expect(store.animation!.tracks.flatMap((track) => track.keyframes)).toEqual([]);
  });

  it('un texto no tiene Trim Path', () => {
    const store = new EditorStore();
    const id = store.addText([0, 0], null, 'a');
    store.endTextEdit();
    store.setTrim(id, 'trimEnd', 0.5);
    store.setTrimMode(id, 'synced');
    expect((findNode(store.artboard, id) as ShapeNode).paints.every((paint) => paint.effects.length === 0)).toBe(true);
  });
});

describe('Fill y Stroke del Inspector', () => {
  it('activar el Stroke de una forma nueva lo crea, apagarlo lo apaga y volver a activarlo no lo duplica', () => {
    const { store, id, shape } = setup();
    expect(shape().paints.map((paint) => paint.kind)).toEqual(['fill', 'stroke']);
    store.updateNode(id, (node) => node.type === 'shape' && setFirstPaintEnabled(node, 'stroke', false));
    store.updateNode(id, (node) => node.type === 'shape' && setFirstPaintEnabled(node, 'stroke', true));
    expect(shape().paints).toHaveLength(2);
    expect(firstStroke(shape())).toMatchObject({ enabled: true, width: 4 });
  });

  it('el color del Fill se anima por la pista de su pintura', () => {
    const { store, id, shape } = setup();
    store.addAnimation();
    store.setMode('animate');
    const property = paintProperty(firstFill(shape())!.id, 'color');
    store.setPlayhead(8);
    store.setProperty(id, property, [1, 0, 0, 1]);
    expect(store.animation!.tracks.map((track) => track.property)).toEqual([property]);
    expect(store.displayedValue(shape(), property)).toEqual([1, 0, 0, 1]);
  });
});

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
