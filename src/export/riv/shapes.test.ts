import { describe, expect, it } from 'vitest';
import { createAnimation, createArtboard, createGroup, createId, createShape } from '../../model/factory';
import { upsertKeyframe } from '../../model/keyframes';
import type { AnimDocument, BezierPath, Geometry, Interpolation, KeyframeValue, SceneNode, TrimPath } from '../../model/types';
import { classDef, findProperty, type RivClassName } from './defs';
import { RIV_CLASSES } from './defs.generated';
import { decodeRiv } from './file';
import { exportRiv } from './serialize';

import { createDashEffect, paintProperty, trimProperties } from '../../model/paints';
import { colorProp, fillOf, setTrim, strokeOf } from '../../model/testing/paintsTestkit';
const typeName = new Map<number, string>();
for (const name of Object.keys(RIV_CLASSES) as RivClassName[]) typeName.set(classDef(name).typeKey, name);

interface Decoded {
  type: string;
  get: (cls: RivClassName, property: string) => number | string | undefined;
}

function exportNodes(children: SceneNode[], tweak?: (artboard: ReturnType<typeof createArtboard>) => void) {
  const artboard = createArtboard('A', 400, 300);
  artboard.children.push(...children);
  tweak?.(artboard);
  const document: AnimDocument = { version: 2, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
  const { bytes, warnings } = exportRiv(document);
  const objects: Decoded[] = decodeRiv(bytes).objects.map((o) => ({
    type: typeName.get(o.typeKey)!,
    get: (cls, property) => o.properties.get(findProperty(cls, property).key),
  }));
  return { objects, warnings };
}

const ofType = (objects: Decoded[], type: string) => objects.filter((o) => o.type === type);
const shapeOf = (geometry: Geometry, transform = {}, name = 'S') => createShape(geometry, transform, name);

describe('geometría', () => {
  it('elipse, polígono y estrella usan sus clases con el tamaño del bounding box centrado', () => {
    const { objects, warnings } = exportNodes([
      shapeOf({ kind: 'ellipse', width: 90, height: 50 }),
      shapeOf({ kind: 'polygon', points: 6, radius: 36 }),
      shapeOf({ kind: 'star', points: 5, outerRadius: 40, innerRadius: 18 }),
    ].reverse());
    expect(warnings).toEqual([]);
    const [ellipse] = ofType(objects, 'Ellipse');
    expect([ellipse.get('Ellipse', 'width'), ellipse.get('Ellipse', 'height'), ellipse.get('Ellipse', 'originX')]).toEqual([90, 50, 0.5]);
    const [polygon] = ofType(objects, 'Polygon');
    expect([polygon.get('Polygon', 'width'), polygon.get('Polygon', 'height'), polygon.get('Polygon', 'points')]).toEqual([72, 72, 6]);
    const [star] = ofType(objects, 'Star');
    expect([star.get('Star', 'width'), star.get('Star', 'points')]).toEqual([80, 5]);
    // El radio interior de Rive es una proporción del exterior.
    expect(star.get('Star', 'innerRadius')).toBeCloseTo(0.45, 6);
  });

  it('un polígono con menos de 3 puntos se queda en 3, como en el motor', () => {
    const { objects } = exportNodes([shapeOf({ kind: 'polygon', points: 2.7, radius: 10 })]);
    expect(ofType(objects, 'Polygon')[0].get('Polygon', 'points')).toBe(3);
  });

  it('el origen de la forma desplaza el trazado', () => {
    const { objects } = exportNodes([shapeOf({ kind: 'ellipse', width: 10, height: 10 }, { originX: 4, originY: -6 })]);
    const ellipse = ofType(objects, 'Ellipse')[0];
    expect([ellipse.get('Ellipse', 'x'), ellipse.get('Ellipse', 'y')]).toEqual([-4, 6]);
  });
});

describe('trazados de la pluma', () => {
  const path: BezierPath = {
    vertices: [[0, 0], [10, 0], [10, 10]],
    inTangents: [[0, 0], [-3, 0], [0, 0]],
    outTangents: [[0, 0], [0, 4], [0, 0]],
    closed: false,
  };

  it('un vértice sin tangentes es recto y uno con tangentes es cúbico con rotación y distancia por lado', () => {
    const { objects, warnings } = exportNodes([shapeOf({ kind: 'path', paths: [path, { ...path, closed: true }] }, { originX: 2, originY: 3 })]);
    expect(warnings).toEqual([]);
    const paths = ofType(objects, 'PointsPath');
    expect(paths.map((p) => p.get('PointsPath', 'isClosed'))).toEqual([0, 1]);
    expect([paths[0].get('PointsPath', 'x'), paths[0].get('PointsPath', 'y')]).toEqual([-2, -3]);
    expect(ofType(objects, 'StraightVertex')).toHaveLength(4);
    const cubic = ofType(objects, 'CubicDetachedVertex');
    expect(cubic).toHaveLength(2);
    expect(cubic[0].get('CubicDetachedVertex', 'inRotation')).toBeCloseTo(Math.PI, 6);
    expect(cubic[0].get('CubicDetachedVertex', 'inDistance')).toBeCloseTo(3, 6);
    expect(cubic[0].get('CubicDetachedVertex', 'outRotation')).toBeCloseTo(Math.PI / 2, 6);
    expect(cubic[0].get('CubicDetachedVertex', 'outDistance')).toBeCloseTo(4, 6);
  });

  it('los vértices cuelgan de su trazado, en orden', () => {
    const { objects } = exportNodes([shapeOf({ kind: 'path', paths: [path] })]);
    const index = objects.findIndex((o) => o.type === 'PointsPath');
    const vertices = objects.slice(index + 1, index + 4);
    expect(vertices.map((v) => v.type)).toEqual(['StraightVertex', 'CubicDetachedVertex', 'StraightVertex']);
    // El id de un componente es su índice en el artboard (el Backboard va delante y no cuenta).
    expect(vertices.map((v) => v.get('StraightVertex', 'parentId'))).toEqual([index - 1, index - 1, index - 1]);
  });
});

describe('relleno, trazo y degradados', () => {
  it('trazo con grosor, cap y join; sin grosor o desactivado no se ve', () => {
    const round = shapeOf({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {}, 'A');
    Object.assign(strokeOf(round), { enabled: true, paint: { kind: 'solid', color: [0, 0, 0, 1] }, width: 6, cap: 'square', join: 'bevel' });
    const hairline = shapeOf({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {}, 'B');
    Object.assign(strokeOf(hairline), { width: 0 });
    const off = shapeOf({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {}, 'C');
    fillOf(off).enabled = false;
    strokeOf(off);
    const { objects } = exportNodes([round, hairline, off]);
    // Rive pinta lo primero encima: salen en orden inverso (C, B, A).
    const strokes = ofType(objects, 'Stroke');
    expect(strokes.map((s) => s.get('Stroke', 'isVisible'))).toEqual([0, 0, 1]);
    expect(strokes[2].get('Stroke', 'thickness')).toBe(6);
    expect([strokes[2].get('Stroke', 'cap'), strokes[2].get('Stroke', 'join')]).toEqual([2, 2]);
    expect(ofType(objects, 'Fill').map((f) => f.get('Fill', 'isVisible'))).toEqual([1, 0, 1, 1]);
  });

  it('degradado lineal y radial con sus stops, desplazados por el origen de la forma', () => {
    const linear = shapeOf({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, { originX: 5, originY: 1 }, 'L');
    fillOf(linear).paint = { kind: 'linear', start: [-10, 0], end: [10, 4], stops: [{ offset: 0, color: [1, 0, 0, 1] }, { offset: 1.4, color: [0, 0, 1, 0.5] }] };
    const radial = shapeOf({ kind: 'ellipse', width: 10, height: 10 }, {}, 'R');
    Object.assign(strokeOf(radial), { enabled: true, paint: { kind: 'radial', center: [2, 3], radius: 7, stops: [{ offset: 0.5, color: [1, 1, 1, 1] }] }, width: 2, cap: 'butt', join: 'miter' });
    const { objects } = exportNodes([radial, linear]);
    const [line] = ofType(objects, 'LinearGradient');
    expect([line.get('LinearGradient', 'startX'), line.get('LinearGradient', 'startY'), line.get('LinearGradient', 'endX'), line.get('LinearGradient', 'endY')]).toEqual([-15, -1, 5, 3]);
    const [circle] = ofType(objects, 'RadialGradient');
    expect([circle.get('RadialGradient', 'startX'), circle.get('RadialGradient', 'startY'), circle.get('RadialGradient', 'endX'), circle.get('RadialGradient', 'endY')]).toEqual([2, 3, 9, 3]);
    const stops = ofType(objects, 'GradientStop');
    expect(stops.map((s) => s.get('GradientStop', 'position'))).toEqual([0, 1, 0.5]);
    expect(stops[1].get('GradientStop', 'colorValue')).toBe(0x800000ff);
  });
});

describe('Trim Path', () => {
  const ring = (trim: Partial<TrimPath>) => {
    const node = shapeOf({ kind: 'ellipse', width: 50, height: 50 });
    Object.assign(strokeOf(node), { enabled: true, paint: { kind: 'solid', color: [0, 0, 0, 1] }, width: 4, cap: 'round', join: 'round' });
    setTrim(node, { start: 0, end: 1, offset: 0, mode: 'synced', ...trim });
    return node;
  };

  it('solo hay TrimPath si recorta o si se anima, en el relleno y en el trazo activos', () => {
    expect(ofType(exportNodes([ring({})]).objects, 'TrimPath')).toHaveLength(0);
    const { objects } = exportNodes([ring({ start: 0.2, end: 0.7, offset: 0.1, mode: 'sequential' })]);
    const trims = ofType(objects, 'TrimPath');
    expect(trims).toHaveLength(2);
    expect([trims[0].get('TrimPath', 'start'), trims[0].get('TrimPath', 'end'), trims[0].get('TrimPath', 'offset'), trims[0].get('TrimPath', 'modeValue')]).toEqual([expect.closeTo(0.2, 6), expect.closeTo(0.7, 6), expect.closeTo(0.1, 6), 1]);
    expect(ofType(exportNodes([ring({ mode: 'synced', start: 0.1 })]).objects, 'TrimPath')[0].get('TrimPath', 'modeValue')).toBe(2);
  });

  it('una pista de trimEnd se aplica a cada TrimPath; start y end se recortan a 0..1 con aviso', () => {
    const node = ring({});
    const { objects, warnings } = exportNodes([node], (artboard) => {
      const animation = createAnimation('Dibujar');
      const linear: Interpolation = { type: 'linear' };
      for (const property of trimProperties(node, 'trimEnd')) {
        for (const [frame, value] of [[0, -0.5], [60, 1]] as [number, KeyframeValue][]) upsertKeyframe(animation, node.id, property, { id: createId('key'), frame, value, interpolation: linear });
      }
      artboard.animations.push(animation);
    });
    expect(ofType(objects, 'TrimPath')).toHaveLength(2);
    expect(ofType(objects, 'KeyedObject')).toHaveLength(2);
    expect(ofType(objects, 'KeyedProperty')[0].get('KeyedProperty', 'propertyKey')).toBe(findProperty('TrimPath', 'end').key);
    expect(ofType(objects, 'KeyFrameDouble')[0].get('KeyFrameDouble', 'value')).toBe(0);
    expect(warnings).toEqual(['A: Dibujar: Fill · Trim End fuera de 0..1 en el frame 0; se recorta a 0', 'A: Dibujar: Stroke · Trim End fuera de 0..1 en el frame 0; se recorta a 0']);
  });
});

describe('visibilidad y pistas de color', () => {
  it('una forma oculta, o dentro de un grupo oculto, lleva el flag Hidden; las demás no', () => {
    const hidden = shapeOf({ kind: 'ellipse', width: 10, height: 10 }, {}, 'Oculta');
    hidden.visible = false;
    const child = shapeOf({ kind: 'ellipse', width: 10, height: 10 }, {}, 'Hija');
    const group = createGroup([child], {}, 'Grupo');
    group.visible = false;
    const shown = shapeOf({ kind: 'ellipse', width: 10, height: 10 }, {}, 'Visible');
    const { objects, warnings } = exportNodes([hidden, group, shown]);
    expect(warnings).toEqual([]);
    expect(ofType(objects, 'Shape').map((s) => s.get('Shape', 'drawableFlags'))).toEqual([undefined, 1, 1]);
  });

  it('strokeColor se anima en el SolidColor del trazo y el color de un degradado se avisa', () => {
    const solid = shapeOf({ kind: 'ellipse', width: 10, height: 10 }, {}, 'Solida');
    Object.assign(strokeOf(solid), { enabled: true, paint: { kind: 'solid', color: [0, 0, 0, 1] }, width: 2, cap: 'butt', join: 'miter' });
    const gradient = shapeOf({ kind: 'ellipse', width: 10, height: 10 }, {}, 'Degradado');
    fillOf(gradient).paint = { kind: 'linear', start: [0, 0], end: [1, 0], stops: [{ offset: 0, color: [1, 0, 0, 1] }] };
    const { objects, warnings } = exportNodes([solid, gradient], (artboard) => {
      const animation = createAnimation('Color');
      upsertKeyframe(animation, solid.id, colorProp(solid, 'stroke'), { id: createId('key'), frame: 0, value: [1, 0, 0, 1], interpolation: { type: 'linear' } });
      upsertKeyframe(animation, gradient.id, colorProp(gradient, 'fill'), { id: createId('key'), frame: 0, value: [1, 0, 0, 1], interpolation: { type: 'linear' } });
      artboard.animations.push(animation);
    });
    expect(warnings).toEqual(['A: Color: la pista Fill · Color no se exporta: el nodo no tiene un color sólido ni un Trim Path al que aplicarla']);
    expect(ofType(objects, 'KeyedObject')).toHaveLength(1);
    expect(ofType(objects, 'KeyedProperty')[0].get('KeyedProperty', 'propertyKey')).toBe(findProperty('SolidColor', 'colorValue').key);
    expect(ofType(objects, 'KeyFrameColor')[0].get('KeyFrameColor', 'value')).toBe(0xffff0000);
  });
});

describe('esquinas redondeadas', () => {
  it('Polygon y Star llevan su cornerRadius nativo', () => {
    const { objects } = exportNodes([
      shapeOf({ kind: 'polygon', points: 3, radius: 40, cornerRadius: 8 }, {}, 'P'),
      shapeOf({ kind: 'star', points: 5, outerRadius: 40, innerRadius: 18, cornerRadius: 5 }, {}, 'S'),
      shapeOf({ kind: 'polygon', points: 4, radius: 40 }, {}, 'Q'),
    ]);
    // Rive pinta lo primero encima: salen en orden inverso (Q, S, P).
    expect(objects.filter((o) => o.type === 'Polygon').map((o) => o.get('Polygon', 'cornerRadius'))).toEqual([0, 8]);
    expect(objects.find((o) => o.type === 'Star')!.get('Star', 'cornerRadius')).toBe(5);
  });

  it('un trazado lleva StraightVertex.radius en sus vértices rectos interiores; extremos, curvos y radio 0 no', () => {
    const path: BezierPath = {
      vertices: [[0, 0], [10, 0], [10, 10], [0, 10]],
      inTangents: [[0, 0], [0, 0], [-3, 0], [0, 0]],
      outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
      closed: false,
      radii: [5, 4, 6, 7],
    };
    const { objects } = exportNodes([shapeOf({ kind: 'path', paths: [path, { ...path, closed: true }] })]);
    const straight = objects.filter((o) => o.type === 'StraightVertex').map((o) => o.get('StraightVertex', 'radius'));
    // Abierto: extremos 0 (sin radio), el vértice 1 recto con 4, el 2 curvo es un CubicDetachedVertex. Cerrado: 5, 4, 7.
    expect(straight).toEqual([undefined, 4, undefined, 5, 4, 7]);
    expect(objects.filter((o) => o.type === 'CubicDetachedVertex')).toHaveLength(2);
  });
});

describe('Dash', () => {
  it('una pista de dashOffset se omite con un aviso que dice que el Dash todavía no se exporta', () => {
    const node = shapeOf({ kind: 'ellipse', width: 10, height: 10 }, {}, 'D');
    const stroke = strokeOf(node);
    const dash = createDashEffect();
    stroke.effects.push(dash);
    const { objects, warnings } = exportNodes([node], (artboard) => {
      const animation = createAnimation('Rayas');
      upsertKeyframe(animation, node.id, paintProperty(stroke.id, 'dashOffset', dash.id), { id: createId('key'), frame: 0, value: 4, interpolation: { type: 'linear' } });
      artboard.animations.push(animation);
    });
    expect(warnings).toEqual(['A: D: Stroke lleva más efectos de los que se exportan todavía (solo el primer Trim Path); el resto se omite', 'A: Rayas: la pista Stroke · Dash Offset no se exporta: el Dash todavía no se exporta al .riv']);
    expect(ofType(objects, 'KeyedObject')).toHaveLength(0);
  });
});
