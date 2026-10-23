import { describe, expect, it } from 'vitest';
import { DEFAULT_ELASTIC } from '../engine/easing';
import { findNode } from '../model/tree';
import type { KeyframeValue, ShapeNode } from '../model/types';
import { duplicateCurrentSelection, keysAreTheContext } from '../ui/shortcuts';
import { EditorStore } from './editorStore';
import { colorProp } from '../model/testing/paintsTestkit';

function setup() {
  const store = new EditorStore();
  const a = store.addShape({ kind: 'rectangle', width: 40, height: 40, cornerRadius: 0 }, { x: 50, y: 50 });
  const b = store.addShape({ kind: 'rectangle', width: 40, height: 40, cornerRadius: 0 }, { x: 150, y: 50 });
  store.addAnimation();
  store.updateAnimation(store.animation!.id, { durationFrames: 60 });
  store.setMode('animate');
  const keyAt = (node: string, property: 'x' | 'opacity' | 'fillColor', frame: number, value: KeyframeValue) => {
    store.setPlayhead(frame);
    store.setProperty(node, property === 'fillColor' ? fillColorProperty(store, node) : property, value);
  };
  keyAt(a, 'x', 10, 100);
  keyAt(a, 'x', 20, 200);
  keyAt(a, 'opacity', 20, 0.5);
  store.select([a]);
  return { store, a, b, keyAt };
}

/** La pista de color del Fill de una forma. */
const fillColorProperty = (store: EditorStore, node: string) => colorProp(findNode(store.artboard, node) as ShapeNode, 'fill');
const track = (store: EditorStore, node: string, property: string) => store.animation!.tracks.find((t) => t.nodeId === node && t.property === property);
const frames = (store: EditorStore, node: string, property: string) => track(store, node, property)?.keyframes.map((k) => k.frame);
const ids = (store: EditorStore, node: string, property: string) => track(store, node, property)!.keyframes.map((k) => k.id);

describe('copiar y pegar keys', () => {
  it('pega en el playhead conservando el espaciado, valor e interpolación Elastic', () => {
    const { store, a } = setup();
    store.selectKeys([ids(store, a, 'x')[0]]);
    store.setInterpolation({ ...DEFAULT_ELASTIC });
    store.selectKeys(ids(store, a, 'x'));
    expect(store.copySelectedKeys()).toBe(2);
    store.setPlayhead(30);
    store.pasteKeys();
    const pasted = track(store, a, 'x')!.keyframes;
    expect(pasted.map((k) => [k.frame, k.value])).toEqual([[10, 100], [20, 200], [30, 100], [40, 200]]);
    expect(pasted[2].interpolation).toEqual(DEFAULT_ELASTIC);
    expect(pasted[2].interpolation).not.toBe(pasted[0].interpolation);
    expect(store.getState().selectedKeyIds).toEqual([pasted[2].id, pasted[3].id]);
  });

  it('todo el pegado es un solo paso de deshacer y alarga la duración si hace falta', () => {
    const { store, a } = setup();
    store.selectKeys(ids(store, a, 'x'));
    store.copySelectedKeys();
    store.setPlayhead(60);
    store.pasteKeys();
    expect(store.animation!.durationFrames).toBe(70);
    store.undo();
    expect(frames(store, a, 'x')).toEqual([10, 20]);
    expect(store.animation!.durationFrames).toBe(60);
  });

  it('una key ya existente en el frame de destino se sustituye entera', () => {
    const { store, a } = setup();
    store.selectKeys([ids(store, a, 'x')[0]]);
    store.setInterpolation({ type: 'hold' });
    store.copySelectedKeys();
    store.setPlayhead(20);
    store.pasteKeys();
    const keys = track(store, a, 'x')!.keyframes;
    expect(keys).toHaveLength(2);
    expect(keys[1]).toMatchObject({ frame: 20, value: 100, interpolation: { type: 'hold' } });
  });

  it('con otra capa seleccionada y keys de una sola capa, pega en sus propiedades equivalentes', () => {
    const { store, a, b } = setup();
    store.selectKeys([...ids(store, a, 'x'), ...ids(store, a, 'opacity')]);
    store.copySelectedKeys();
    store.select([b]);
    store.setPlayhead(5);
    store.pasteKeys();
    expect(frames(store, b, 'x')).toEqual([5, 15]);
    expect(frames(store, b, 'opacity')).toEqual([15]);
    expect(frames(store, a, 'x')).toEqual([10, 20]);
  });

  it('omite las propiedades que la capa de destino no tiene y avisa de cuántas', () => {
    const { store, a, b, keyAt } = setup();
    keyAt(a, 'fillColor', 20, [1, 0, 0, 1]);
    store.select([b]);
    store.groupSelection();
    const group = store.artboard.children.find((n) => n.type === 'group')!.id;
    store.selectKeys([...ids(store, a, 'x'), ...ids(store, a, fillColorProperty(store, a))]);
    store.copySelectedKeys();
    store.select([group]);
    store.setPlayhead(0);
    store.pasteKeys();
    expect(frames(store, group, 'x')).toEqual([0, 10]);
    expect(track(store, group, fillColorProperty(store, a))).toBeUndefined();
    expect(store.getState().notice?.text).toContain('1 key omitida');
  });

  it('con keys de varias capas pega siempre en las mismas pistas, aunque haya otra capa seleccionada', () => {
    const { store, a, b, keyAt } = setup();
    keyAt(b, 'x', 30, 5);
    store.selectKeys([ids(store, a, 'x')[0], ids(store, b, 'x')[0]]);
    store.copySelectedKeys();
    store.select([b]);
    store.setPlayhead(40);
    store.pasteKeys();
    expect(frames(store, a, 'x')).toEqual([10, 20, 40]);
    expect(frames(store, b, 'x')).toEqual([30, 60]);
  });

  it('sin portapapeles de keys no hace nada', () => {
    const { store, a } = setup();
    store.pasteKeys();
    expect(frames(store, a, 'x')).toEqual([10, 20]);
    expect(store.hasKeyClip).toBe(false);
  });
});

describe('duplicar keys', () => {
  it('coloca el bloque justo después de la última key seleccionada y lo deja seleccionado', () => {
    const { store, a } = setup();
    store.selectKeys(ids(store, a, 'x'));
    store.duplicateSelectedKeys();
    expect(frames(store, a, 'x')).toEqual([10, 20, 21, 31]);
    expect(store.getState().selectedKeyIds).toHaveLength(2);
    expect(store.hasKeyClip).toBe(false);
  });

  it('es un solo paso de deshacer', () => {
    const { store, a } = setup();
    store.selectKeys(ids(store, a, 'x'));
    store.duplicateSelectedKeys();
    store.undo();
    expect(frames(store, a, 'x')).toEqual([10, 20]);
  });
});

describe('qué duplica Ctrl+D y cuándo mandan las keys', () => {
  it('con keys seleccionadas en Animate duplica las keys y no la capa', () => {
    const { store, a } = setup();
    store.selectKeys(ids(store, a, 'x'));
    expect(keysAreTheContext(store)).toBe(true);
    const layers = store.artboard.children.length;
    duplicateCurrentSelection(store);
    expect(store.artboard.children).toHaveLength(layers);
    expect(frames(store, a, 'x')).toEqual([10, 20, 21, 31]);
  });

  it('sin keys seleccionadas, o en Design, duplica la capa como siempre', () => {
    const { store, a } = setup();
    const layers = store.artboard.children.length;
    duplicateCurrentSelection(store);
    expect(store.artboard.children).toHaveLength(layers + 1);
    store.selectKeys(ids(store, a, 'x'));
    store.setMode('design');
    expect(keysAreTheContext(store)).toBe(false);
  });

  it('elegir otra capa suelta las keys de la anterior, y Ctrl+D duplica la capa elegida', () => {
    const { store, a, b } = setup();
    store.selectKeys(ids(store, a, 'x'));
    store.select([b]);
    expect(store.getState().selectedKeyIds).toEqual([]);
    const layers = store.artboard.children.length;
    duplicateCurrentSelection(store);
    expect(store.artboard.children).toHaveLength(layers + 1);
    expect(frames(store, a, 'x')).toEqual([10, 20]);
  });

  it('las keys de capas que siguen seleccionadas se conservan', () => {
    const { store, a, b } = setup();
    store.selectKeys([...ids(store, a, 'x'), ...ids(store, a, 'opacity')]);
    store.toggleSelection(b);
    expect(store.getState().selectedKeyIds).toHaveLength(3);
    store.clickLayer(b, 'replace', []);
    expect(store.getState().selectedKeyIds).toEqual([]);
    store.selectKeys(ids(store, a, 'x'));
    store.selectArtboard();
    expect(store.getState().selectedKeyIds).toEqual([]);
  });
});
