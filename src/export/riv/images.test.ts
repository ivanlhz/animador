import { describe, expect, it } from 'vitest';
import { makePng, makeTestPng } from '../../importers/testing/pngFixture';
import { createAnimation, createArtboard, createGroup, createImage, createShape, createText } from '../../model/factory';
import { upsertKeyframe } from '../../model/keyframes';
import { base64ToBytes, bundledFontBytes, bytesToBase64 } from '../../text/fonts';
import type { AnimDocument, FontAsset, ImageAsset, SceneNode } from '../../model/types';
import { classDef, findProperty, type RivClassName } from './defs';
import { RIV_CLASSES } from './defs.generated';
import { decodeRiv } from './file';
import { exportRiv } from './serialize';

const typeName = new Map<number, string>();
for (const name of Object.keys(RIV_CLASSES) as RivClassName[]) typeName.set(classDef(name).typeKey, name);

const png = makeTestPng(48, 40);
const asset = (id: string, name: string, bytes: Uint8Array, width: number, height: number): ImageAsset => ({ id, name, format: 'png', width, height, data: bytesToBase64(bytes.slice().buffer) });
const cuerpo = asset('img_cuerpo', 'cuerpo.png', png, 48, 40);
const brazo = asset('img_brazo', 'brazo.png', makePng(6, 20, () => [0, 255, 0, 128]), 6, 20);

function exportNodes(children: SceneNode[], images: ImageAsset[] = [cuerpo, brazo], tweak?: (artboard: ReturnType<typeof createArtboard>) => void) {
  const artboard = createArtboard('A', 400, 300);
  artboard.children.push(...children);
  tweak?.(artboard);
  const document: AnimDocument = { version: 2, images, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
  const { bytes, warnings } = exportRiv(document);
  const decoded = decodeRiv(bytes);
  const objects = decoded.objects.map((o) => ({ type: typeName.get(o.typeKey)!, get: (cls: RivClassName, property: string) => o.properties.get(findProperty(cls, property).key) }));
  return { objects, types: objects.map((o) => o.type), warnings };
}

describe('imágenes en el .riv', () => {
  it('ImageAsset con su FileAssetContents (el PNG tal cual) a nivel de archivo y un Image que lo referencia', () => {
    const node = createImage(cuerpo, { x: 120, y: 90, rotation: 30, scaleX: 2, scaleY: 0.5, opacity: 0.75 }, 'Cuerpo');
    const { types, objects, warnings } = exportNodes([node]);
    expect(warnings).toEqual([]);
    expect(types).toEqual(['Backboard', 'ImageAsset', 'FileAssetContents', 'Artboard', 'Fill', 'SolidColor', 'Image']);
    const imageAsset = objects[1];
    expect([imageAsset.get('ImageAsset', 'name'), imageAsset.get('ImageAsset', 'assetId'), imageAsset.get('ImageAsset', 'width'), imageAsset.get('ImageAsset', 'height')]).toEqual(['cuerpo.png', 0, 48, 40]);
    // Los bytes del PNG viajan sin tocar (el lector de prueba los devuelve como texto latin1, un carácter por byte).
    const contents = objects[2].get('FileAssetContents', 'bytes') as string;
    expect(Uint8Array.from(contents, (c) => c.charCodeAt(0))).toEqual(png);
    const image = objects[6];
    expect(image.get('Image', 'name')).toBe('Cuerpo');
    expect(image.get('Image', 'assetId')).toBe(0);
    expect([image.get('Image', 'x'), image.get('Image', 'y'), image.get('Image', 'scaleX'), image.get('Image', 'scaleY'), image.get('Image', 'opacity')]).toEqual([120, 90, 2, 0.5, 0.75]);
    expect(image.get('Image', 'rotation')).toBeCloseTo((30 * Math.PI) / 180, 6);
  });

  it('el origen en píxeles del bitmap pasa a proporción (Image.originX/Y: 0,5 = centro)', () => {
    const centered = createImage(cuerpo, {}, 'centrada');
    const corner = createImage(cuerpo, { originX: 0, originY: 0 }, 'esquina');
    const custom = createImage(cuerpo, { originX: 12, originY: 30 }, 'pie');
    const { objects } = exportNodes([centered, corner, custom]);
    const images = objects.filter((o) => o.type === 'Image');
    // Rive pinta lo primero encima, así que salen al revés.
    expect(images.map((i) => [i.get('Image', 'originX'), i.get('Image', 'originY')])).toEqual([[0.25, 0.75], [0, 0], [0.5, 0.5]]);
  });

  it('la misma imagen usada dos veces lleva un solo asset; dos imágenes distintas, dos assets numerados', () => {
    const { objects, types } = exportNodes([createImage(cuerpo, {}, 'a'), createImage(brazo, {}, 'b'), createImage(cuerpo, { x: 50 }, 'c')]);
    expect(types.filter((t) => t === 'ImageAsset')).toHaveLength(2);
    const images = objects.filter((o) => o.type === 'Image');
    expect(images.map((i) => i.get('Image', 'name'))).toEqual(['c', 'b', 'a']);
    expect(images.map((i) => i.get('Image', 'assetId'))).toEqual([0, 1, 0]);
  });

  it('solo se embeben los assets que alguna capa usa', () => {
    const { types } = exportNodes([createImage(cuerpo, {}, 'a')], [cuerpo, brazo]);
    expect(types.filter((t) => t === 'ImageAsset')).toHaveLength(1);
  });

  it('las imágenes se numeran detrás de las fuentes: son assets del mismo archivo', () => {
    const label = createText('Hola', { x: 10, y: 10 }, null);
    const { objects, types } = exportNodes([createImage(cuerpo, {}, 'a'), label]);
    expect(types.indexOf('FontAsset')).toBeLessThan(types.indexOf('ImageAsset'));
    expect(objects.find((o) => o.type === 'ImageAsset')!.get('ImageAsset', 'assetId')).toBe(1);
    expect(objects.find((o) => o.type === 'Image')!.get('Image', 'assetId')).toBe(1);
  });

  it('una imagen oculta o dentro de un grupo oculto lleva el flag Hidden; dentro de un grupo cuelga de su Node', () => {
    const hidden = createImage(cuerpo, {}, 'oculta');
    hidden.visible = false;
    const inner = createImage(cuerpo, {}, 'dentro');
    const group = createGroup([inner], { x: 10, y: 20 }, 'Grupo');
    const { objects } = exportNodes([hidden, group]);
    expect(objects.find((o) => o.type === 'Image' && o.get('Image', 'name') === 'oculta')!.get('Image', 'drawableFlags')).toBe(1);
    const nodeIndex = objects.findIndex((o) => o.type === 'Node');
    const imageIndex = objects.findIndex((o) => o.type === 'Image' && o.get('Image', 'name') === 'dentro');
    expect(imageIndex).toBeGreaterThan(nodeIndex);
    // parentId cuenta desde el artboard (índice 0 entre los componentes).
    const artboardIndex = objects.findIndex((o) => o.type === 'Artboard');
    expect(objects[imageIndex].get('Image', 'parentId')).toBe(nodeIndex - artboardIndex);
  });

  it('las animaciones de posición, escala, giro y opacidad apuntan al Image', () => {
    const node = createImage(cuerpo, {}, 'Cuerpo');
    const { objects } = exportNodes([node], [cuerpo], (artboard) => {
      const animation = createAnimation('Mover', { fps: 30, durationFrames: 30 });
      for (const [property, from, to] of [['x', 0, 100], ['scaleX', 1, 2], ['rotation', 0, 90], ['opacity', 1, 0.5]] as const) {
        upsertKeyframe(animation, node.id, property, { id: `${property}0`, frame: 0, value: from, interpolation: { type: 'linear' } });
        upsertKeyframe(animation, node.id, property, { id: `${property}1`, frame: 30, value: to, interpolation: { type: 'linear' } });
      }
      artboard.animations.push(animation);
    });
    const artboardIndex = objects.findIndex((o) => o.type === 'Artboard');
    const imageIndex = objects.findIndex((o) => o.type === 'Image') - artboardIndex;
    const keyed = objects.filter((o) => o.type === 'KeyedObject');
    expect(keyed).toHaveLength(1);
    expect(keyed[0].get('KeyedObject', 'objectId')).toBe(imageIndex);
    expect(objects.filter((o) => o.type === 'KeyedProperty')).toHaveLength(4);
    expect(objects.filter((o) => o.type === 'KeyFrameDouble')).toHaveLength(8);
  });

  it('una imagen sin su asset en el documento se omite con un aviso, sin romper el archivo', () => {
    const orphan = createImage(cuerpo, {}, 'huérfana');
    const { types, warnings } = exportNodes([orphan, createShape({ kind: 'ellipse', width: 10, height: 10 })], []);
    expect(warnings).toEqual(['A: huérfana: la imagen no tiene su asset en el documento; no se exporta']);
    expect(types).not.toContain('Image');
    expect(types).toContain('Shape');
  });

  it('los bytes del asset sobreviven al viaje base64 -> .riv', () => {
    const { objects } = exportNodes([createImage(brazo, {}, 'b')]);
    const contents = objects.find((o) => o.type === 'FileAssetContents')!.get('FileAssetContents', 'bytes') as string;
    expect(Uint8Array.from(contents, (c) => c.charCodeAt(0))).toEqual(new Uint8Array(base64ToBytes(brazo.data)));
  });

  it('las imágenes se numeran detrás de las fuentes usadas, no de las embebidas sin usar: 2 fuentes + 1 sin usar + 2 imágenes', () => {
    const text = (content: string, fontFamily: string, fontWeight: number) => {
      const node = createText(content, {}, null);
      if (node.geometry.kind === 'text') Object.assign(node.geometry, { fontFamily, fontWeight });
      return node;
    };
    const unused: FontAsset = { id: 'font_sin_usar', name: 'sin-usar.woff', family: 'Fuente Sin Usar', weight: 400, format: 'woff', data: bytesToBase64(bundledFontBytes('inter-latin-700-normal.woff')) };
    const artboard = createArtboard('A', 400, 300);
    artboard.children.push(text('Uno', 'Inter', 400), text('Dos', 'Space Grotesk', 700), createImage(cuerpo, {}, 'cuerpo'), createImage(brazo, {}, 'brazo'));
    const document: AnimDocument = { version: 2, fonts: [unused], images: [cuerpo, brazo], viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
    const objects = decodeRiv(exportRiv(document).bytes).objects.map((o) => ({ type: typeName.get(o.typeKey)!, get: (cls: RivClassName, property: string) => o.properties.get(findProperty(cls, property).key) }));
    expect(objects.filter((o) => o.type === 'FontAsset').map((o) => o.get('FontAsset', 'name'))).toEqual(['Inter 400', 'Space Grotesk 700']);
    const imageAssets = objects.filter((o) => o.type === 'ImageAsset');
    expect(imageAssets.map((o) => [o.get('ImageAsset', 'name'), o.get('ImageAsset', 'assetId')])).toEqual([['cuerpo.png', 2], ['brazo.png', 3]]);
    // Rive pinta lo primero encima: brazo (el último de la lista) sale primero.
    expect(objects.filter((o) => o.type === 'Image').map((o) => [o.get('Image', 'name'), o.get('Image', 'assetId')])).toEqual([['brazo', 3], ['cuerpo', 2]]);
  });
});
