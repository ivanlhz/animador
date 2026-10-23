import { parse } from 'opentype.js/dist/opentype.mjs';
import { describe, expect, it } from 'vitest';
import { createAnimation, createArtboard, createId, createText } from '../../model/factory';
import { upsertKeyframe } from '../../model/keyframes';
import { bundledFontBytes } from '../../text/fonts';
import type { AnimDocument, SceneNode, ShapeNode, TextGeometry } from '../../model/types';
import { classDef, findProperty, type RivClassName } from './defs';
import { RIV_CLASSES } from './defs.generated';
import { decodeRiv } from './file';
import { toSfnt } from './font';
import { exportRiv } from './serialize';
import { colorProp } from '../../model/testing/paintsTestkit';

const typeName = new Map<number, string>();
for (const name of Object.keys(RIV_CLASSES) as RivClassName[]) typeName.set(classDef(name).typeKey, name);

function exportNodes(children: SceneNode[], tweak?: (artboard: ReturnType<typeof createArtboard>) => void) {
  const artboard = createArtboard('A', 400, 300);
  artboard.children.push(...children);
  tweak?.(artboard);
  const document: AnimDocument = { version: 2, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
  const { bytes, warnings } = exportRiv(document);
  const objects = decodeRiv(bytes).objects.map((o) => ({ type: typeName.get(o.typeKey)!, get: (cls: RivClassName, property: string) => o.properties.get(findProperty(cls, property).key) }));
  return { objects, types: objects.map((o) => o.type), warnings };
}

const label = (text: string, name = 'label', changes: Partial<TextGeometry> = {}, transform = {}): ShapeNode => {
  const node = createText(text, transform, null);
  node.name = name;
  if (node.geometry.kind === 'text') Object.assign(node.geometry, changes);
  return node;
};

describe('texto en el .riv', () => {
  it('Text con su estilo, el relleno del estilo y un run con el contenido, tras la fuente embebida', () => {
    const { types, warnings } = exportNodes([label('Hola')]);
    expect(warnings).toEqual([]);
    expect(types.slice(types.indexOf('FontAsset'))).toEqual([
      'FontAsset', 'FileAssetContents', 'Artboard', 'Fill', 'SolidColor', 'Text', 'TextStylePaint', 'Fill', 'SolidColor', 'TextValueRun',
    ]);
  });

  it('tamaño, interlineado, espaciado, alineación y ancho', () => {
    const fixed = label('Uno dos tres', 'fijo', { fontSize: 18, lineHeight: 30, letterSpacing: 2, align: 'center', width: 140 });
    const auto = label('Auto', 'auto', { align: 'right' });
    const { objects } = exportNodes([auto, fixed]);
    const texts = objects.filter((o) => o.type === 'Text');
    // Rive pinta lo primero encima: salen en orden inverso (fijo, auto).
    expect(texts.map((t) => [t.get('Text', 'alignValue'), t.get('Text', 'sizingValue'), t.get('Text', 'width')])).toEqual([[2, 1, 140], [1, 0, 0]]);
    const styles = objects.filter((o) => o.type === 'TextStylePaint');
    expect([styles[0].get('TextStylePaint', 'fontSize'), styles[0].get('TextStylePaint', 'lineHeight'), styles[0].get('TextStylePaint', 'letterSpacing')]).toEqual([18, 30, 2]);
    expect(styles[1].get('TextStylePaint', 'lineHeight')).toBe(-1);
  });

  it('el run lleva el nombre del nodo (setTextRunValue) y apunta al estilo', () => {
    const { objects } = exportNodes([label('Aceptar', 'Etiqueta')]);
    const run = objects.find((o) => o.type === 'TextValueRun')!;
    expect([run.get('TextValueRun', 'name'), run.get('TextValueRun', 'text')]).toEqual(['Etiqueta', 'Aceptar']);
    // Componentes del artboard: Artboard 0, Fill 1, SolidColor 2, Text 3, TextStylePaint 4.
    expect(run.get('TextValueRun', 'styleId')).toBe(4);
  });

  it('con origen, un Node lleva la transformación y el texto va desplazado dentro', () => {
    const { objects, types } = exportNodes([label('Hola', 'girado', {}, { x: 50, y: 60, originX: 10, originY: 4, rotation: 90 })]);
    expect(types.slice(types.indexOf('Artboard') + 3, types.indexOf('Artboard') + 5)).toEqual(['Node', 'Text']);
    const text = objects.find((o) => o.type === 'Text')!;
    expect([text.get('Text', 'x'), text.get('Text', 'y')]).toEqual([-10, -4]);
    expect(objects.find((o) => o.type === 'Node')!.get('Node', 'rotation')).toBeCloseTo(Math.PI / 2, 6);
  });

  it('un texto oculto lleva el flag Hidden y las pistas de color van al SolidColor del estilo', () => {
    const hidden = label('Oculto', 'oculto');
    hidden.visible = false;
    const colored = label('Color', 'color');
    const { objects } = exportNodes([hidden, colored], (artboard) => {
      const animation = createAnimation('Color');
      upsertKeyframe(animation, colored.id, colorProp(colored, 'fill'), { id: createId('key'), frame: 0, value: [1, 0, 0, 1], interpolation: { type: 'linear' } });
      artboard.animations.push(animation);
    });
    expect(objects.filter((o) => o.type === 'Text').map((t) => t.get('Text', 'drawableFlags'))).toEqual([undefined, 1]);
    expect(objects.filter((o) => o.type === 'KeyedObject')).toHaveLength(1);
    expect(objects.find((o) => o.type === 'KeyFrameColor')!.get('KeyFrameColor', 'value')).toBe(0xffff0000);
  });

  it('una fuente se embebe una sola vez aunque la usen varios textos, y otra distinta es otro asset', () => {
    const { objects } = exportNodes([label('Uno', 'a'), label('Dos', 'b'), label('Tres', 'c', { fontFamily: 'Space Grotesk', fontWeight: 700 })]);
    expect(objects.filter((o) => o.type === 'FontAsset').map((o) => o.get('FontAsset', 'name'))).toEqual(['Inter 400', 'Space Grotesk 700']);
    const ids = objects.filter((o) => o.type === 'TextStylePaint').map((o) => o.get('TextStylePaint', 'fontAssetId'));
    // Rive pinta lo primero encima: el último texto (Space Grotesk) sale primero.
    expect(ids).toEqual([1, 0, 0]);
  });
});

describe('WOFF a SFNT', () => {
  const buffer = bundledFontBytes('inter-latin-400-normal.woff');

  it('el archivo resultante es un .ttf con los mismos glifos que el .woff', () => {
    const sfnt = toSfnt(buffer);
    expect([...sfnt.slice(0, 4)]).toEqual([0, 1, 0, 0]);
    const original = parse(buffer);
    const converted = parse(sfnt.buffer.slice(sfnt.byteOffset, sfnt.byteOffset + sfnt.byteLength) as ArrayBuffer);
    expect(converted.charToGlyph('g').index).toBe(original.charToGlyph('g').index);
    expect(converted.unitsPerEm).toBe(original.unitsPerEm);
    expect(converted.charToGlyph('A').advanceWidth).toBe(original.charToGlyph('A').advanceWidth);
  });

  it('un .ttf se devuelve tal cual', () => {
    const ttf = toSfnt(buffer);
    expect(toSfnt(ttf.buffer.slice(ttf.byteOffset, ttf.byteOffset + ttf.byteLength) as ArrayBuffer)).toEqual(ttf);
  });
});
