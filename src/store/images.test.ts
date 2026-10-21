import { afterEach, describe, expect, it } from 'vitest';
import { resolveArtboard } from '../engine/evaluate';
import { hitImagePixels, hitTestNode, solidMaskFromAlpha } from '../geometry/hitTest';
import { makePng, makeTestPng } from '../importers/testing/pngFixture';
import { boundsInParent } from '../model/editing';
import { findNode, walkNodes } from '../model/tree';
import type { ImageNode } from '../model/types';
import { parseProject, serializeProject } from '../persistence/projectFile';
import { PRESETS, presetAppliesTo } from '../presets/animationPresets';
import { forgetDecodedImages, registerDecodedImage } from '../render/imageStore';
import { worldMatrixOf } from '../render/scene';
import { marqueeHits, pickableItems } from '../features/stage/stageGeometry';
import { bytesToBase64 } from '../text/fonts';
import { EditorStore } from './editorStore';

const file = (name: string, bytes = makeTestPng()) => ({ name, bytes });
const imageNodes = (store: EditorStore) => {
  const nodes: ImageNode[] = [];
  walkNodes(store.artboard.children, (node) => node.type === 'image' && nodes.push(node));
  return nodes;
};

afterEach(() => forgetDecodedImages());

describe('importar imágenes', () => {
  it('crea una capa Image centrada en el artboard con el asset embebido y el origen en el centro del bitmap', () => {
    const store = new EditorStore();
    const [id] = store.addImages([file('cuerpo.png')]);
    const node = findNode(store.artboard, id) as ImageNode;
    expect(node).toMatchObject({ type: 'image', name: 'cuerpo', width: 48, height: 40 });
    expect(node.transform).toMatchObject({ x: 195, y: 422, originX: 24, originY: 20, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1 });
    const asset = store.document.images![0];
    expect(asset).toMatchObject({ id: node.assetId, name: 'cuerpo.png', format: 'png', width: 48, height: 40 });
    expect(asset.data).toBe(bytesToBase64(makeTestPng().slice().buffer));
    expect(store.getState().selection).toEqual([id]);
  });

  it('la imagen se centra en el punto indicado (el sitio del drop)', () => {
    const store = new EditorStore();
    const [id] = store.addImages([file('a.png')], [100, 60]);
    const node = findNode(store.artboard, id) as ImageNode;
    expect(node.transform).toMatchObject({ x: 100, y: 60 });
    // La caja del bitmap queda centrada en el punto.
    expect(boundsInParent(node)).toEqual({ minX: 76, minY: 40, maxX: 124, maxY: 80 });
  });

  it('varios archivos a la vez: una capa por archivo, un solo paso de deshacer y todas seleccionadas', () => {
    const store = new EditorStore();
    const ids = store.addImages([file('cabeza.png', makePng(10, 10, () => [255, 0, 0, 255])), file('brazo.png', makePng(6, 20, () => [0, 255, 0, 128])), file('pie.png', makePng(8, 4, () => [0, 0, 255, 255]))]);
    expect(ids).toHaveLength(3);
    expect(store.artboard.children.map((n) => n.name)).toEqual(['cabeza', 'brazo', 'pie']);
    expect(store.document.images).toHaveLength(3);
    expect(store.getState().selection).toEqual(ids);
    store.undo();
    expect(store.artboard.children).toHaveLength(0);
    expect(store.document.images).toBeUndefined();
  });

  it('el mismo archivo dos veces comparte un solo asset', () => {
    const store = new EditorStore();
    store.addImages([file('ojo.png')]);
    store.addImages([file('ojo-copia.png')], [10, 10]);
    expect(imageNodes(store)).toHaveLength(2);
    expect(store.document.images).toHaveLength(1);
    expect(new Set(imageNodes(store).map((n) => n.assetId)).size).toBe(1);
    expect(store.getState().notice?.text).toContain('ya estaba en el documento');
  });

  it('una copia por Insertar (Assets) o duplicar tampoco duplica los bytes', () => {
    const store = new EditorStore();
    const [id] = store.addImages([file('a.png')]);
    store.addImageFromAsset(store.document.images![0].id, [5, 5]);
    store.select([id]);
    store.duplicateSelection();
    expect(imageNodes(store)).toHaveLength(3);
    expect(store.document.images).toHaveLength(1);
  });

  it('lo que no es una imagen se avisa y no crea nada; el resto sí entra', () => {
    const store = new EditorStore();
    const ids = store.addImages([{ name: 'nota.txt', bytes: new TextEncoder().encode('hola') }, file('ok.png')]);
    expect(ids).toHaveLength(1);
    expect(store.getState().notice).toMatchObject({ tone: 'error' });
    expect(store.getState().notice?.text).toContain('nota.txt');
    expect(new EditorStore().addImages([{ name: 'x.bin', bytes: new Uint8Array(4) }])).toEqual([]);
  });

  it('avisa del peso por encima de 1 MB, como las fuentes embebidas', () => {
    const store = new EditorStore();
    // Un PNG de ruido (no comprime) de más de 1 MB.
    let seed = 7;
    const noise = makePng(560, 560, () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return [seed & 255, (seed >>> 8) & 255, (seed >>> 16) & 255, 255];
    });
    expect(noise.byteLength).toBeGreaterThan(1024 * 1024);
    store.addImages([file('grande.png', noise)]);
    expect(store.getState().notice).toMatchObject({ tone: 'error' });
    expect(store.getState().notice?.text).toContain('Pesa más de 1 MB');
    store.addImages([file('pequena.png')]);
    expect(store.getState().notice).toMatchObject({ tone: 'info' });
  });

  it('un asset solo se quita si ninguna capa lo usa', () => {
    const store = new EditorStore();
    store.addImages([file('a.png')]);
    const assetId = store.document.images![0].id;
    expect(store.removeImageAsset(assetId)).toBe(false);
    store.deleteSelection();
    expect(store.document.images).toHaveLength(1);
    expect(store.removeImageAsset(assetId)).toBe(true);
    expect(store.document.images).toBeUndefined();
  });
});

describe('mover, borrar y deshacer', () => {
  it('importar, mover y borrar se deshacen y rehacen paso a paso', () => {
    const store = new EditorStore();
    const [id] = store.addImages([file('a.png')], [50, 50]);
    store.setProperty(id, 'x', 80);
    store.deleteSelection();
    expect(store.artboard.children).toHaveLength(0);
    store.undo();
    expect((findNode(store.artboard, id) as ImageNode).transform.x).toBe(80);
    store.undo();
    expect((findNode(store.artboard, id) as ImageNode).transform.x).toBe(50);
    store.undo();
    expect(store.artboard.children).toHaveLength(0);
    store.redo();
    store.redo();
    expect((findNode(store.artboard, id) as ImageNode).transform.x).toBe(80);
    store.redo();
    expect(store.artboard.children).toHaveLength(0);
  });

  it('arrastrar la imagen no copia los bytes del asset en cada paso (comparte el array de assets)', () => {
    const store = new EditorStore();
    const [id] = store.addImages([file('a.png')]);
    const before = store.document.images;
    store.beginTransaction();
    for (let x = 0; x < 20; x++) store.setProperties(id, { x });
    store.endTransaction();
    expect(store.document.images).toBe(before);
  });
});

describe('animar una imagen', () => {
  it('posición, escala, rotación y opacidad se animan y se evalúan como en una forma', () => {
    const store = new EditorStore();
    const [id] = store.addImages([file('a.png')], [100, 100]);
    store.addAnimation();
    store.setMode('animate');
    store.setPlayhead(0);
    store.setProperties(id, { x: 100, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1 });
    store.setPlayhead(30);
    store.setProperties(id, { x: 200, scaleX: 2, scaleY: 2, rotation: 90, opacity: 0.5 });
    const animation = store.animation!;
    expect(animation.tracks.map((t) => t.property).sort()).toEqual(['opacity', 'rotation', 'scaleX', 'scaleY', 'x']);
    const half = findNode(resolveArtboard(store.artboard, animation, 15), id) as ImageNode;
    expect(half.transform).toMatchObject({ x: 150, scaleX: 1.5, scaleY: 1.5, rotation: 45, opacity: 0.75 });
    // El diseño no cambia: solo la pista.
    expect((findNode(store.artboard, id) as ImageNode).transform.x).toBe(100);
  });

  it('el pivote (origen) se mueve sin que la imagen se desplace, como en una forma', () => {
    const store = new EditorStore();
    const [id] = store.addImages([file('a.png')], [100, 100]);
    store.setOrigin(id, [0, 0]);
    const node = findNode(store.artboard, id) as ImageNode;
    expect(node.transform).toMatchObject({ originX: 0, originY: 0, x: 76, y: 80 });
  });
});

describe('presets', () => {
  it('los presets de movimiento valen para una imagen; Draw Stroke (Trim Path) no', () => {
    const store = new EditorStore();
    const [id] = store.addImages([file('a.png')]);
    store.applyPreset('pop', 'new');
    expect(store.animation!.tracks.filter((t) => t.nodeId === id).length).toBeGreaterThan(0);
    const node = findNode(store.artboard, id)!;
    expect(presetAppliesTo(PRESETS.find((p) => p.id === 'drawStroke')!, node)).toBe(false);
    expect(presetAppliesTo(PRESETS.find((p) => p.id === 'pop')!, node)).toBe(true);
  });
});

describe('selección y hit-test', () => {
  /** Bitmap de 8x8: solo la mitad izquierda es opaca. */
  const halfOpaque = (store: EditorStore) => {
    const [id] = store.addImages([file('mitad.png', makePng(8, 8, (x) => (x < 4 ? [255, 0, 0, 255] : [0, 0, 0, 0])))], [50, 50]);
    const node = findNode(store.artboard, id) as ImageNode;
    const bitmap = { solid: solidMaskFromAlpha(new Uint8Array(64).map((_, i) => (i % 8 < 4 ? 255 : 0))), width: 8, height: 8 };
    registerDecodedImage(node.assetId, { source: {} as CanvasImageSource, ...bitmap });
    return { id, node, bitmap };
  };

  it('en el Stage se elige por los píxeles opacos: el clic sobre lo transparente pasa a lo de detrás', () => {
    const store = new EditorStore();
    const { id, node, bitmap } = halfOpaque(store);
    const matrix = worldMatrixOf(store.artboard, id)!;
    // Zoom alto para que la ventana de tolerancia sea de un píxel: el bitmap va de (46, 46) a (54, 54).
    expect(hitImagePixels(node, bitmap, matrix, [47, 50], 8)).toBe(true);
    expect(hitImagePixels(node, bitmap, matrix, [53, 50], 8)).toBe(false);
    expect(hitImagePixels(node, bitmap, matrix, [30, 50], 8)).toBe(false);
    // Sin bitmap decodificado todavía vale la caja entera.
    expect(hitImagePixels(node, undefined, matrix, [53, 50], 8)).toBe(true);
    expect(pickableItems(store.artboard)).toHaveLength(1);
  });

  it('para el runtime (listeners de la State Machine) una imagen responde en toda su caja, como Image::hitTest de Rive', () => {
    const store = new EditorStore();
    const { id } = halfOpaque(store);
    expect(hitTestNode(store.artboard, id, [53, 50])).toBe(true);
    expect(hitTestNode(store.artboard, id, [60, 50])).toBe(false);
  });

  it('el marquee la selecciona por su caja y una imagen bloqueada no se selecciona', () => {
    const store = new EditorStore();
    const { id } = halfOpaque(store);
    expect(marqueeHits(store.artboard, { minX: 40, minY: 40, maxX: 48, maxY: 48 }, [])).toEqual([id]);
    expect(marqueeHits(store.artboard, { minX: 0, minY: 0, maxX: 10, maxY: 10 }, [])).toEqual([]);
    store.toggleLock(id);
    expect(marqueeHits(store.artboard, { minX: 40, minY: 40, maxX: 48, maxY: 48 }, [])).toEqual([]);
    expect(pickableItems(store.artboard)).toHaveLength(0);
  });
});

describe('guardar y abrir', () => {
  it('el .anim.json lleva el asset una sola vez y se abre igual', () => {
    const store = new EditorStore();
    store.addImages([file('a.png')], [10, 20]);
    store.addImageFromAsset(store.document.images![0].id, [30, 40]);
    const text = serializeProject(store.document);
    expect(text.split(store.document.images![0].data.slice(0, 60)).length - 1).toBe(1);
    const reopened = parseProject(text);
    expect(reopened.images).toEqual(store.document.images);
    expect(reopened.artboards[0].children).toEqual(store.artboard.children);
  });

  it('un documento antiguo, sin imágenes, se abre y se vuelve a guardar sin el campo', () => {
    const store = new EditorStore();
    store.addShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {});
    const text = serializeProject(store.document);
    expect(text).not.toContain('"images"');
    expect(parseProject(text).images).toBeUndefined();
  });

  it('rechaza una imagen sin su asset o un asset sin forma con un error legible (el contenido dañado no: ver damagedImages.test.ts)', () => {
    const store = new EditorStore();
    store.addImages([file('a.png')]);
    const broken = JSON.parse(serializeProject(store.document));
    broken.document.images = [];
    expect(() => parseProject(JSON.stringify(broken))).toThrow('Imagen sin su asset');
    const corrupt = JSON.parse(serializeProject(store.document));
    corrupt.document.images[0].width = 0;
    expect(() => parseProject(JSON.stringify(corrupt))).toThrow('Imagen no válida');
  });
});
