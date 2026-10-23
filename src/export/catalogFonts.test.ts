// Las fuentes del catálogo se exportan: contornos en Lottie y la fuente embebida (como .ttf) en el .riv.
import { describe, expect, it } from 'vitest';
import { createArtboard, createText } from '../model/factory';
import type { AnimDocument, TextGeometry } from '../model/types';
import { exportLottie, exportWarnings } from './lottie';
import type { LottieShapeLayer } from './lottieTypes';
import { classDef, findProperty } from './riv/defs';
import { decodeRiv } from './riv/file';
import { exportRiv } from './riv/serialize';

const CASES: [string, number][] = [
  ['Roboto', 700],
  ['Pacifico', 400],
  ['JetBrains Mono', 400],
  ['Press Start 2P', 400],
];

function documentWith(cases: [string, number][]): AnimDocument {
  const artboard = createArtboard('Fuentes', 400, 300);
  cases.forEach(([family, weight], i) => {
    const text = createText('Hola ñandú', { x: 10, y: 20 + i * 50 });
    text.name = `T${i}`;
    Object.assign(text.geometry as TextGeometry, { fontFamily: family, fontWeight: weight, fontSize: 28 });
    artboard.children.push(text);
  });
  return { version: 2, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
}

describe('fuentes del catálogo al exportar', () => {
  it('Lottie lleva los contornos de cada fuente (sin depender de la fuente del móvil) y sin avisos', () => {
    const document = documentWith(CASES);
    const json = exportLottie(document.artboards[0], null);
    const shapes = (json.layers[0] as LottieShapeLayer).shapes;
    expect(shapes).toHaveLength(CASES.length);
    const outlines = shapes.map((group) => JSON.stringify(group));
    expect(new Set(outlines).size).toBe(CASES.length);
    expect(outlines.every((o) => o.includes('"ty":"sh"'))).toBe(true);
    expect(exportWarnings(null)).toEqual([]);
  });

  it('el .riv embebe cada fuente como FontAsset con su archivo y no avisa', () => {
    const { bytes, warnings } = exportRiv(documentWith(CASES));
    expect(warnings).toEqual([]);
    const decoded = decodeRiv(bytes).objects;
    const assets = decoded.filter((o) => o.typeKey === classDef('FontAsset').typeKey);
    const nameKey = findProperty('FontAsset', 'name').key;
    expect(assets.map((a) => a.properties.get(nameKey))).toEqual(CASES.map(([family, weight]) => `${family} ${weight}`));
    const contents = decoded.filter((o) => o.typeKey === classDef('FileAssetContents').typeKey);
    expect(contents).toHaveLength(CASES.length);
    const bytesKey = findProperty('FileAssetContents', 'bytes').key;
    for (const content of contents) {
      const data = content.properties.get(bytesKey) as string;
      // Un .ttf (sfnt) tal cual: 0x00010000 o "OTTO", nunca .woff (el runtime lee con HarfBuzz).
      expect(['\u0000\u0001\u0000\u0000', 'OTTO', 'true']).toContain(data.slice(0, 4));
    }
  });

  it('dos textos con la misma fuente comparten un solo FontAsset', () => {
    const { bytes } = exportRiv(documentWith([['Roboto', 700], ['Roboto', 700], ['Roboto', 400]]));
    const assets = decodeRiv(bytes).objects.filter((o) => o.typeKey === classDef('FontAsset').typeKey);
    expect(assets).toHaveLength(2);
  });
});
