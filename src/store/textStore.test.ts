import { afterEach, describe, expect, it } from 'vitest';
import { findNode } from '../model/tree';
import type { ShapeNode, TextGeometry } from '../model/types';
import { bundledFontBytes as woff, resolveFont, syncDocumentFonts } from '../text/fonts';
import { MISSING_SHORTCUTS, SHORTCUTS } from '../ui/shortcuts';
import { EditorStore } from './editorStore';
import { colorProp } from '../model/testing/paintsTestkit';

const textOf = (store: EditorStore, id: string) => (findNode(store.artboard, id) as ShapeNode).geometry as TextGeometry;

afterEach(() => syncDocumentFonts(undefined));

describe('herramienta Text', () => {
  it('T elige la herramienta y ya no está entre los atajos que faltan', () => {
    const store = new EditorStore();
    const event = new KeyboardEvent('keydown', { code: 'KeyT', key: 't' });
    const shortcut = SHORTCUTS.find((s) => s.match(event))!;
    shortcut.run(store, event);
    expect(store.getState().tool).toBe('text');
    expect(MISSING_SHORTCUTS.some((line) => /\bT Text\b/.test(line))).toBe(false);
  });

  it('addText crea el texto (Auto o fijo), lo selecciona, vuelve a Select y entra en edición con todo seleccionado', () => {
    const store = new EditorStore();
    store.setTool('text');
    const id = store.addText([40, 60]);
    expect(store.getState().selection).toEqual([id]);
    expect(store.getState().tool).toBe('select');
    expect(store.getState().textEdit).toEqual({ nodeId: id, selection: [0, 4], created: true });
    expect(textOf(store, id)).toMatchObject({ text: 'Text', width: null });
    expect(findNode(store.artboard, id)!.transform).toMatchObject({ x: 40, y: 60 });
    store.endTextEdit();
    const fixed = store.addText([0, 0], 180);
    expect(textOf(store, fixed).width).toBe(180);
  });

  it('crear y escribir es un solo paso de deshacer; rehacer lo devuelve', () => {
    const store = new EditorStore();
    const id = store.addText([10, 10]);
    store.editText('b', [1, 1]);
    store.editText('bu', [2, 2]);
    store.editText('button', [6, 6]);
    expect(store.getState().textEdit!.selection).toEqual([6, 6]);
    store.endTextEdit();
    expect(store.getState().textEdit).toBeNull();
    expect(textOf(store, id).text).toBe('button');
    expect(store.getState().history.past).toHaveLength(1);
    store.undo();
    expect(findNode(store.artboard, id)).toBeNull();
    store.redo();
    expect(textOf(store, id).text).toBe('button');
  });

  it('un texto nuevo que se queda vacío desaparece sin dejar paso de deshacer', () => {
    const store = new EditorStore();
    const id = store.addText([10, 10]);
    store.editText('', [0, 0]);
    store.endTextEdit();
    expect(findNode(store.artboard, id)).toBeNull();
    expect(store.getState().history.past).toHaveLength(0);
    expect(store.getState().selection).toEqual([]);
  });

  it('editar un texto existente no toca su transform y Enter mete un salto de línea', () => {
    const store = new EditorStore();
    const id = store.addText([10, 10], null, 'Hola');
    store.endTextEdit();
    store.setProperties(id, { rotation: 30, scaleX: 2 });
    const before = structuredClone(findNode(store.artboard, id)!.transform);
    expect(store.startTextEdit(id)).toBe(true);
    expect(store.getState().textEdit).toEqual({ nodeId: id, selection: [0, 4], created: false });
    store.editText('Hola\nmundo', [10, 10]);
    store.endTextEdit();
    expect(textOf(store, id).text).toBe('Hola\nmundo');
    expect(findNode(store.artboard, id)!.transform).toEqual(before);
    store.undo();
    expect(textOf(store, id).text).toBe('Hola');
  });

  it('no edita formas que no son texto ni capas bloqueadas', () => {
    const store = new EditorStore();
    const rect = store.addShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {});
    expect(store.startTextEdit(rect)).toBe(false);
    const id = store.addText([0, 0], null, 'x');
    store.endTextEdit();
    store.toggleLock(id);
    expect(store.startTextEdit(id)).toBe(false);
  });

  it('deshacer durante la edición termina la edición primero', () => {
    const store = new EditorStore();
    const id = store.addText([0, 0], null, 'a');
    store.editText('ab', [2, 2]);
    store.undo();
    expect(store.getState().textEdit).toBeNull();
    expect(findNode(store.artboard, id)).toBeNull();
  });
});

describe('estilo del texto', () => {
  it('setTextStyle cambia tamaño, interlineado, espaciado, alineación y ancho en un paso', () => {
    const store = new EditorStore();
    const id = store.addText([0, 0], null, 'a');
    store.endTextEdit();
    store.setTextStyle(id, { fontSize: 48, lineHeight: 60, letterSpacing: 2, align: 'center', width: 200 });
    expect(textOf(store, id)).toMatchObject({ fontSize: 48, lineHeight: 60, letterSpacing: 2, align: 'center', width: 200 });
    store.undo();
    expect(textOf(store, id)).toMatchObject({ fontSize: 32, align: 'left', width: null });
  });

  it('al cambiar de familia el peso pasa al más cercano que tenga', () => {
    const store = new EditorStore();
    const id = store.addText([0, 0], null, 'a');
    store.endTextEdit();
    store.setTextStyle(id, { fontWeight: 600 });
    store.setTextStyle(id, { fontFamily: 'Space Grotesk' });
    expect(textOf(store, id)).toMatchObject({ fontFamily: 'Space Grotesk', fontWeight: 500 });
  });

  it('el color del texto se anima como el de cualquier forma', () => {
    const store = new EditorStore();
    const id = store.addText([0, 0], null, 'a');
    store.endTextEdit();
    store.addAnimation();
    store.setMode('animate');
    const color = colorProp(store.artboard.children.find((node) => node.id === id) as ShapeNode, 'fill');
    store.setProperty(id, color, [1, 0, 0, 1]);
    store.setProperty(id, 'paint:nope:efecto:trimEnd', 0.5);
    expect(store.animation!.tracks.map((t) => t.property)).toEqual([color]);
  });
});

describe('fuente local', () => {
  it('addFontAsset la embebe, la aplica al texto en el mismo paso y avisa del tamaño', () => {
    const store = new EditorStore();
    const id = store.addText([0, 0], null, 'a');
    store.endTextEdit();
    const assetId = store.addFontAsset('SG Bold.woff', woff('space-grotesk-latin-700-normal.woff'), id);
    const fonts = store.document.fonts!;
    expect(fonts).toHaveLength(1);
    expect(fonts[0]).toMatchObject({ id: assetId, name: 'SG Bold.woff', family: 'Space Grotesk', weight: 700, format: 'woff' });
    expect(textOf(store, id)).toMatchObject({ fontFamily: 'Space Grotesk', fontWeight: 700 });
    expect(store.getState().notice?.text).toMatch(/Space Grotesk 700.*16 KB/);
    // El documento registra la fuente: se resuelve la embebida, no la incluida.
    expect(resolveFont('Space Grotesk', 700).key).toBe(`asset:${assetId}`);
    store.undo();
    expect(store.document.fonts ?? []).toHaveLength(0);
    expect(textOf(store, id).fontFamily).toBe('Inter');
    expect(resolveFont('Space Grotesk', 700).key).toMatch(/^bundled:/);
  });

  it('más de 1 MB: avisa de que pesa en cada copia del autoguardado', () => {
    const store = new EditorStore();
    const big = new Uint8Array(1_200_000);
    big.set(new Uint8Array(woff('inter-latin-400-normal.woff')));
    store.addFontAsset('Grande.woff', big.buffer);
    expect(store.getState().notice?.text).toContain('más de 1 MB');
  });

  it('un archivo ilegible da un error y no cambia el documento', () => {
    const store = new EditorStore();
    const before = store.document;
    expect(store.addFontAsset('roto.ttf', new TextEncoder().encode('nada').buffer as ArrayBuffer)).toBeNull();
    expect(store.document).toBe(before);
    expect(store.getState().notice).toMatchObject({ tone: 'error' });
    expect(store.getState().notice!.text).toContain('No se puede leer la fuente');
  });

  it('removeFontAsset la quita; los textos que la usaban caen en Inter', () => {
    const store = new EditorStore();
    const id = store.addText([0, 0], null, 'a');
    store.endTextEdit();
    const assetId = store.addFontAsset('SG.woff', woff('space-grotesk-latin-700-normal.woff'), id)!;
    store.removeFontAsset(assetId);
    expect(store.document.fonts).toEqual([]);
    expect(resolveFont(textOf(store, id).fontFamily, 700).key).toMatch(/^bundled:/);
  });
});
