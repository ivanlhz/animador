import { describe, expect, it } from 'vitest';
import { findNode } from '../model/tree';
import { worldMatrixOf } from '../render/scene';
import { EditorStore } from './editorStore';

function setup() {
  const store = new EditorStore();
  const id = store.addShape({ kind: 'rectangle', width: 100, height: 50, cornerRadius: 0 }, { x: 150, y: 200 });
  return { store, id, width: store.artboard.width, height: store.artboard.height };
}

describe('redimensionar el artboard por sus bordes', () => {
  it('el borde derecho y el inferior cambian el tamaño sin mover nada', () => {
    const { store, id, width, height } = setup();
    store.resizeArtboardEdges({ l: 0, t: 0, r: 40, b: -10 });
    expect([store.artboard.width, store.artboard.height]).toEqual([width + 40, height - 10]);
    expect(findNode(store.artboard, id)!.transform).toMatchObject({ x: 150, y: 200 });
  });

  it('el borde izquierdo y el superior desplazan los hijos para que no se muevan en el mundo', () => {
    const { store, id, width, height } = setup();
    const before = worldMatrixOf(store.artboard, id)!;
    const worldBefore = [before[4] + store.artboard.width * 0, before[5]];
    store.resizeArtboardEdges({ l: -30, t: -20, r: 0, b: 0 });
    expect([store.artboard.width, store.artboard.height]).toEqual([width + 30, height + 20]);
    const after = worldMatrixOf(store.artboard, id)!;
    // El origen del artboard se ha movido (-30, -20) en el mundo: en coordenadas de artboard el hijo está (30, 20) más allá.
    expect([after[4] - 30, after[5] - 20]).toEqual(worldBefore);
  });

  it('también desplaza las keys de posición de los hijos de primer nivel y no las de otras propiedades', () => {
    const { store, id } = setup();
    store.addAnimation();
    store.setMode('animate');
    store.setPlayhead(0);
    store.setProperty(id, 'x', 150);
    store.setProperty(id, 'opacity', 0.5);
    store.setPlayhead(30);
    store.setProperty(id, 'x', 250);
    store.resizeArtboardEdges({ l: 10, t: 0, r: 0, b: 0 });
    const tracks = store.animation!.tracks;
    expect(tracks.find((t) => t.property === 'x')!.keyframes.map((k) => k.value)).toEqual([140, 240]);
    expect(tracks.find((t) => t.property === 'opacity')!.keyframes.map((k) => k.value)).toEqual([0.5]);
  });

  it('el tamaño es entero y de al menos 1 px', () => {
    const { store } = setup();
    store.resizeArtboardEdges({ l: 0, t: 0, r: -100000, b: -100000 });
    expect([store.artboard.width, store.artboard.height]).toEqual([1, 1]);
  });

  it('un arrastre dentro de una transacción es una sola entrada de deshacer', () => {
    const { store, id, width, height } = setup();
    store.beginTransaction();
    store.resizeArtboardEdges({ l: -10, t: -5, r: 0, b: 0 });
    store.resizeArtboardEdges({ l: -10, t: -5, r: 4, b: 4 });
    store.endTransaction();
    expect([store.artboard.width, store.artboard.height]).toEqual([width + 24, height + 14]);
    store.undo();
    expect([store.artboard.width, store.artboard.height]).toEqual([width, height]);
    expect(findNode(store.artboard, id)!.transform).toMatchObject({ x: 150, y: 200 });
  });
});
