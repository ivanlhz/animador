import { describe, expect, it } from 'vitest';
import { createAnimation, createArtboard, createShape } from '../../model/factory';
import type { AnimDocument } from '../../model/types';
import { classDef } from './defs';
import { decodeRiv } from './file';
import { exportRiv } from './serialize';

const ELASTIC_KEY = classDef('ElasticInterpolator').typeKey;

function documentWith(...interpolations: Parameters<typeof JSON.stringify>[0][]): AnimDocument {
  const artboard = createArtboard('A', 200, 100);
  const shape = createShape({ kind: 'rectangle', width: 20, height: 20, cornerRadius: 0 }, { x: 10, y: 10 });
  artboard.children.push(shape);
  const animation = createAnimation('Mover', { durationFrames: 60 });
  interpolations.forEach((interpolation, i) => {
    animation.tracks.push({
      nodeId: shape.id,
      property: i === 0 ? 'x' : 'y',
      keyframes: [
        { id: `a${i}`, frame: 0, value: 0, interpolation: interpolation as never },
        { id: `b${i}`, frame: 60, value: 100, interpolation: { type: 'linear' } },
      ],
    });
  });
  artboard.animations.push(animation);
  return { version: 1, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
}

describe('exportRiv: Elastic', () => {
  it('escribe un ElasticInterpolator con easingValue, amplitude y period, y la key lo referencia con interpolationType cúbico', () => {
    const { bytes, warnings } = exportRiv(documentWith({ type: 'elastic', amplitude: 1.5, period: 0.3, easing: 'easeInOut' }));
    expect(warnings).toEqual([]);
    const objects = decodeRiv(bytes).objects;
    const elastic = objects.filter((o) => o.typeKey === ELASTIC_KEY);
    expect(elastic).toHaveLength(1);
    expect(elastic[0].properties.get(405)).toBe(2);
    expect(elastic[0].properties.get(406)).toBeCloseTo(1.5, 6);
    expect(elastic[0].properties.get(407)).toBeCloseTo(0.3, 6);
    const frame = objects.find((o) => o.typeKey === classDef('KeyFrameDouble').typeKey)!;
    expect(frame.properties.get(68)).toBe(2);
    const artboardAt = objects.findIndex((o) => o.typeKey === classDef('Artboard').typeKey);
    expect(frame.properties.get(69)).toBe(objects.indexOf(elastic[0]) - artboardAt);
  });

  it('los modos Ease In y Ease Out llevan 0 y 1, como el enum Easing del runtime, y los iguales se comparten', () => {
    const doc = documentWith({ type: 'elastic', amplitude: 1, period: 0.5, easing: 'easeIn' }, { type: 'elastic', amplitude: 1, period: 0.5, easing: 'easeIn' });
    const elastic = decodeRiv(exportRiv(doc).bytes).objects.filter((o) => o.typeKey === ELASTIC_KEY);
    expect(elastic).toHaveLength(1);
    expect(elastic[0].properties.get(405)).toBe(0);
    const out = decodeRiv(exportRiv(documentWith({ type: 'elastic', amplitude: 1, period: 0.5, easing: 'easeOut' })).bytes).objects.filter((o) => o.typeKey === ELASTIC_KEY);
    expect(out[0].properties.get(405)).toBe(1);
  });
});
