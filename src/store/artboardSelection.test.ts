import { describe, expect, it } from 'vitest';
import { hitArtboardLabel } from '../features/stage/artboardResize';
import { EditorStore } from './editorStore';

const rect = (store: EditorStore, x: number, y: number) => store.addShape({ kind: 'rectangle', width: 40, height: 40, cornerRadius: 0 }, { x, y });

describe('selección del artboard', () => {
  it('sin selección el artboard no está seleccionado: hay que pedirlo', () => {
    const store = new EditorStore();
    expect(store.getState().selection).toEqual([]);
    expect(store.getState().artboardSelected).toBe(false);
    store.selectArtboard();
    expect(store.getState().artboardSelected).toBe(true);
    expect(store.getState().selection).toEqual([]);
  });

  it('seleccionar una capa o deseleccionar todo lo deselecciona', () => {
    const store = new EditorStore();
    const a = rect(store, 50, 50);
    store.selectArtboard();
    store.select([a]);
    expect(store.getState().artboardSelected).toBe(false);
    store.selectArtboard();
    store.toggleSelection(a);
    expect(store.getState().artboardSelected).toBe(false);
    store.selectArtboard();
    store.select([]);
    expect(store.getState().artboardSelected).toBe(false);
  });

  it('Esc desde una capa de primer nivel selecciona el artboard', () => {
    const store = new EditorStore();
    const a = rect(store, 50, 50);
    store.select([a]);
    store.selectParent();
    expect(store.getState().selection).toEqual([]);
    expect(store.getState().artboardSelected).toBe(true);
  });

  it('el nombre encima del Stage se detecta como zona del artboard', () => {
    const board = { name: 'Button', width: 390, height: 844 };
    const view = { panX: 100, panY: 100, zoom: 1 };
    expect(hitArtboardLabel(board, view, [110, 88])).toBe(true);
    expect(hitArtboardLabel(board, view, [110, 120])).toBe(false);
    expect(hitArtboardLabel(board, view, [90, 88])).toBe(false);
  });
});
