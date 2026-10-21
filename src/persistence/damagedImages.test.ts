import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { exportLottie } from '../export/lottie';
import { exportRiv } from '../export/riv/serialize';
import { IDENTITY } from '../geometry/matrix';
import { inspectImageAsset } from '../importers/imageFile';
import { makeTestPng } from '../importers/testing/pngFixture';
import { createAnimation, createArtboard, createDocument, createImage } from '../model/factory';
import type { AnimDocument, ImageAsset } from '../model/types';
import { drawArtboard } from '../render/canvasRenderer';
import { forgetDecodedImages, getDecodedImage, isImageDamaged, registerDecodedImage, releaseDecodedImage, subscribeImageErrors, syncImages } from '../render/imageStore';
import { EditorStore } from '../store/editorStore';
import { bytesToBase64 } from '../text/fonts';
import { parseProjectWithNotes, serializeProject } from './projectFile';

const png = makeTestPng(48, 40);
const good = (): ImageAsset => ({ id: 'img_bien', name: 'bien.png', format: 'png', width: 48, height: 40, data: bytesToBase64(png) });
const withData = (data: string, changes: Partial<ImageAsset> = {}): ImageAsset => ({ ...good(), id: 'img_mal', name: 'mal.png', data, ...changes });

afterEach(() => {
  forgetDecodedImages();
  vi.unstubAllGlobals();
});

describe('qué cuenta como imagen dañada', () => {
  it('una imagen buena no tiene problema', () => {
    expect(inspectImageAsset(good())).toBeNull();
  });

  it.each([
    ['base64 de longitud inválida ("A")', withData('A'), 'base64'],
    ['base64 de longitud inválida ("AAA")', withData('AAA'), 'base64'],
    ['caracteres que no son base64', withData('no es base64!'), 'base64'],
    ['sin contenido', withData(''), 'no tiene contenido'],
    ['bytes basura ("AAAA")', withData('AAAA'), 'PNG, JPG o WebP'],
    ['bytes basura largos', withData(bytesToBase64(new Uint8Array(500).map((_, i) => (i * 37) & 255))), 'PNG, JPG o WebP'],
    ['cabecera PNG truncada (20 bytes)', withData(bytesToBase64(png.slice(0, 20))), 'cabecera'],
    ['solo la firma PNG', withData(bytesToBase64(png.slice(0, 8))), 'cabecera'],
    ['el MIME no coincide con los bytes (PNG declarado como JPEG)', withData(bytesToBase64(png), { format: 'jpeg' }), 'es PNG pero el proyecto lo declara como JPEG'],
    ['el tamaño no coincide con la cabecera', withData(bytesToBase64(png), { width: 100 }), '48×40'],
  ])('%s', (_name, asset, fragment) => {
    expect(inspectImageAsset(asset)).toContain(fragment);
  });
});

/** Un proyecto con una forma, una imagen buena y otra cuyo contenido se estropea después de guardar. */
function projectWithDamagedImage(data: string, changes: Partial<ImageAsset> = {}) {
  const store = new EditorStore();
  store.addShape({ kind: 'rectangle', width: 30, height: 20, cornerRadius: 0 }, {});
  store.addImages([{ name: 'bien.png', bytes: png }]);
  store.addImages([{ name: 'rota.png', bytes: makeTestPng(10, 10) }]);
  const file = JSON.parse(serializeProject(store.document));
  Object.assign(file.document.images[1], { data }, changes);
  return JSON.stringify(file);
}

describe('abrir un proyecto con una imagen dañada', () => {
  it.each([
    ['base64 de longitud inválida', 'A'],
    ['bytes basura', 'AAAA'],
    ['cabecera PNG truncada', bytesToBase64(makeTestPng(10, 10).slice(0, 20))],
  ])('%s: el proyecto se abre, la imagen queda marcada y el aviso dice cuál es', (_name, data) => {
    const { document, notes } = parseProjectWithNotes(projectWithDamagedImage(data));
    expect(document.images).toHaveLength(2);
    expect(inspectImageAsset(document.images![0])).toBeNull();
    expect(inspectImageAsset(document.images![1])).not.toBeNull();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain('"rota.png"');
    expect(notes[0]).toContain('dañada');
    // El resto del proyecto sigue ahí: la forma y las dos capas Image.
    expect(document.artboards[0].children.map((n) => n.type)).toEqual(['shape', 'image', 'image']);
  });

  it('el MIME que no coincide con los bytes también se avisa', () => {
    const { notes } = parseProjectWithNotes(projectWithDamagedImage(bytesToBase64(makeTestPng(10, 10)), { format: 'webp' }));
    expect(notes[0]).toContain('"rota.png"');
    expect(notes[0]).toContain('PNG pero el proyecto lo declara como WEBP');
  });

  it('un proyecto sano no trae avisos', () => {
    expect(parseProjectWithNotes(serializeProject(new EditorStore().document)).notes).toEqual([]);
  });

  it('lo que no tiene arreglo (un formato desconocido) sigue rechazando el archivo', () => {
    const file = JSON.parse(projectWithDamagedImage('AAAA'));
    file.document.images[1].format = 'gif';
    expect(() => parseProjectWithNotes(JSON.stringify(file))).toThrow('Imagen no válida');
  });
});

function documentUsing(...assets: ImageAsset[]): AnimDocument {
  const document = createDocument();
  document.images = assets;
  document.artboards[0].children.push(...assets.map((asset) => createImage(asset)));
  return document;
}

describe('exportar con una imagen dañada en uso', () => {
  // Decisión: se bloquea con un mensaje (no se omite con aviso): un .riv o un Lottie sin una capa es un archivo
  // distinto del que se ve en el Stage, el aviso se pasa por alto y quitar la capa dañada es un solo paso.
  const broken = withData('AAAA');

  it('el .riv se bloquea y el mensaje dice qué imagen y qué hacer', () => {
    expect(() => exportRiv(documentUsing(good(), broken))).toThrow(/"mal\.png".*PNG, JPG o WebP.*vuelve a exportar/);
  });

  it('el Lottie se bloquea igual', () => {
    const document = documentUsing(good(), broken);
    expect(() => exportLottie(document.artboards[0], null, { images: document.images })).toThrow('"mal.png"');
  });

  it('con varias, las lista todas', () => {
    const document = documentUsing(withData('A', { id: 'a', name: 'a.png' }), withData('AAAA', { id: 'b', name: 'b.png' }));
    expect(() => exportRiv(document)).toThrow(/2 imágenes dañadas.*"a\.png".*"b\.png"/);
  });

  it('una dañada que ninguna capa usa no estorba', () => {
    const document = documentUsing(good());
    document.images!.push(broken);
    expect(() => exportRiv(document)).not.toThrow();
    expect(() => exportLottie(document.artboards[0], createAnimation(), { images: document.images })).not.toThrow();
  });
});

describe('el Stage con una imagen dañada', () => {
  /** Contexto 2D que apunta las llamadas: jsdom no tiene canvas. */
  function recorder() {
    const calls: string[] = [];
    const ctx = new Proxy({}, { get: (_target, name: string) => (...args: unknown[]) => void calls.push(`${name}(${args.length})`), set: () => true }) as unknown as CanvasRenderingContext2D;
    return { ctx, calls };
  }
  const artboardWith = (asset: ImageAsset) => {
    const artboard = createArtboard('A', 100, 100);
    artboard.children.push(createImage(asset));
    return artboard;
  };

  it('pinta un marcador (caja discontinua y cruz) en vez de nada', async () => {
    const asset = withData('AAAA');
    await syncImages([asset]);
    expect(isImageDamaged(asset.id)).toBe(true);
    expect(getDecodedImage(asset.id)).toBeUndefined();
    const { ctx, calls } = recorder();
    drawArtboard(ctx, artboardWith(asset), IDENTITY);
    expect(calls).toContain('setLineDash(1)');
    expect(calls).toContain('strokeRect(4)');
    expect(calls.filter((c) => c.startsWith('lineTo'))).toHaveLength(2);
    expect(calls).not.toContain('drawImage(5)');
  });

  it('una imagen sana ya decodificada se pinta como bitmap, sin marcador', async () => {
    const asset = good();
    await syncImages([asset]);
    registerDecodedImage(asset.id, { source: {} as CanvasImageSource, width: 48, height: 40, solid: new Uint8Array(240) });
    const { ctx, calls } = recorder();
    drawArtboard(ctx, artboardWith(asset), IDENTITY);
    expect(calls).toContain('drawImage(5)');
    expect(calls).not.toContain('strokeRect(4)');
  });

  it('si el navegador no puede decodificar un asset con cabecera buena, se avisa una sola vez y se marca dañado', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('The source image could not be decoded.')));
    const asset = good();
    const messages: string[] = [];
    subscribeImageErrors((message) => messages.push(message));
    await syncImages([asset]);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('"bien.png"');
    expect(inspectImageAsset(asset)).toContain('decodificarla');
    // Cada vez que cambia la lista de imágenes se vuelve a llamar a syncImages: no se reintenta ni se repite el aviso.
    await syncImages([asset]);
    await syncImages([asset, withData('AAAA')]);
    expect(messages).toHaveLength(1);
    expect(createImageBitmap).toHaveBeenCalledTimes(1);
  });
});

describe('memoria: los bitmaps se liberan', () => {
  const fake = () => ({ source: { close: vi.fn() } as unknown as CanvasImageSource & { close: Mock }, width: 2, height: 2, solid: new Uint8Array(1) });

  it('al cambiar de documento (New o abrir otro) se cierran todos los bitmaps', () => {
    const store = new EditorStore();
    const first = fake();
    const second = fake();
    registerDecodedImage('a', first);
    registerDecodedImage('b', second);
    store.loadDocument(createDocument());
    expect(first.source.close).toHaveBeenCalledTimes(1);
    expect(second.source.close).toHaveBeenCalledTimes(1);
    expect(getDecodedImage('a')).toBeUndefined();
  });

  it('al quitar un asset se cierra su bitmap y el de los demás sigue abierto', () => {
    const store = new EditorStore();
    store.addImages([{ name: 'a.png', bytes: png }]);
    store.addImages([{ name: 'b.png', bytes: makeTestPng(8, 8) }]);
    const [assetA, assetB] = store.document.images!;
    const bitmapA = fake();
    const bitmapB = fake();
    registerDecodedImage(assetA.id, bitmapA);
    registerDecodedImage(assetB.id, bitmapB);
    // La selección es la capa de b.png (la última importada): se borra y su asset ya se puede quitar.
    store.deleteSelection();
    expect(store.removeImageAsset(assetA.id)).toBe(false);
    expect(store.removeImageAsset(assetB.id)).toBe(true);
    expect(bitmapB.source.close).toHaveBeenCalledTimes(1);
    expect(bitmapA.source.close).not.toHaveBeenCalled();
    expect(getDecodedImage(assetA.id)).toBe(bitmapA);
  });

  it('releaseDecodedImage cierra solo ese bitmap', () => {
    const a = fake();
    const b = fake();
    registerDecodedImage('a', a);
    registerDecodedImage('b', b);
    releaseDecodedImage('a');
    expect(a.source.close).toHaveBeenCalledTimes(1);
    expect(b.source.close).not.toHaveBeenCalled();
    expect(getDecodedImage('b')).toBe(b);
  });

  it('una decodificación que termina después de cambiar de documento se descarta y se cierra', async () => {
    const bitmap = { width: 48, height: 40, close: vi.fn() };
    let finish: (value: unknown) => void = () => undefined;
    vi.stubGlobal('createImageBitmap', vi.fn(() => new Promise((resolve) => (finish = resolve))));
    const errors: string[] = [];
    subscribeImageErrors((message) => errors.push(message));
    const asset = good();
    const job = syncImages([asset]);
    forgetDecodedImages();
    finish(bitmap);
    await job;
    expect(bitmap.close).toHaveBeenCalled();
    expect(getDecodedImage(asset.id)).toBeUndefined();
    expect(errors).toEqual([]);
  });
});
