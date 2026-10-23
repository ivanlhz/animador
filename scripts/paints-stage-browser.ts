// Se empaqueta con Vite y se carga en Chrome (scripts/check-pinturas-render.mjs): reconstruye en el modelo las escenas
// crudas del spike de F85 (scripts/riv/raw-fills-strokes.ts, con sus mismas medidas) y las pinta con NUESTRO renderer
// para medir los píxeles igual que el spike midió el runtime.
import { IDENTITY } from '../src/geometry/matrix';
import { createArtboard, createShape } from '../src/model/factory';
import { addEffect, createDashEffect, createFillPaint, createStrokePaint, createTrimEffect } from '../src/model/paints';
import type { Artboard, BezierPath, Clip, FillPaint, Geometry, Paint, PaintEffect, Rgba, ShapeNode, StrokePaint, Transform } from '../src/model/types';
import { drawArtboard } from '../src/render/canvasRenderer';
import { CLIP_CENTERS, CLIP_SOURCE, COLORS, DASH_BAND, DASH_CASES, DASH_LINE, PAINT_ORDER_CENTERS, TRANSFORM_CASES, TRANSFORM_CENTERS, TRANSFORM_SHAPE, TRIM_CENTERS, TRIM_SHAPE } from './riv/raw-fills-strokes';

type AnyPaint = FillPaint | StrokePaint;
type NamedColor = keyof typeof COLORS;

const rgba = (name: NamedColor): Rgba => {
  const argb = COLORS[name];
  return [((argb >> 16) & 255) / 255, ((argb >> 8) & 255) / 255, (argb & 255) / 255, 1];
};
const fill = (name: NamedColor, enabled = true, effects: PaintEffect[] = []): FillPaint => {
  const paint = createFillPaint(rgba(name), enabled);
  effects.forEach((effect) => addEffect(paint, effect));
  return paint;
};
const stroke = (name: NamedColor | Paint, width: number, effects: PaintEffect[] = [], transformAffectsStroke = true): StrokePaint => {
  const paint = { ...createStrokePaint(typeof name === 'string' ? rgba(name) : undefined, width), cap: 'butt' as const, join: 'miter' as const, transformAffectsStroke };
  if (typeof name !== 'string') paint.paint = name;
  effects.forEach((effect) => addEffect(paint, effect));
  return paint;
};
const trim = (start: number, end: number, offset = 0) => createTrimEffect({ start, end, offset, mode: 'sequential' });
const rect = (width: number, height: number): Geometry => ({ kind: 'rectangle', width, height, cornerRadius: 0 });

function shapeOf(geometry: Geometry, transform: Partial<Transform>, paints: AnyPaint[]): ShapeNode {
  const node = createShape(geometry, transform);
  node.paints = paints;
  return node;
}

function boardOf(width: number, height: number): Artboard {
  const artboard = createArtboard('Escena', width, height);
  artboard.background = [1, 1, 1, 1];
  return artboard;
}

function paintOrder(): Artboard {
  const artboard = boardOf(640, 400);
  const lists: AnyPaint[][] = [
    [fill('red'), fill('blue')],
    [fill('blue'), fill('red')],
    [stroke('orange', 48), stroke('purple', 36)],
    [stroke('purple', 36), stroke('orange', 48)],
    [stroke('black', 48), fill('yellow')],
    [fill('yellow'), stroke('black', 48)],
    [stroke('orange', 48), fill('green'), stroke('purple', 36)],
    [stroke('purple', 36), fill('green'), stroke('orange', 48)],
  ];
  PAINT_ORDER_CENTERS.forEach(([x, y], index) => artboard.children.push(shapeOf(rect(40, 30), { x, y }, lists[index])));
  return artboard;
}

function dash(): Artboard {
  const artboard = boardOf(720, DASH_BAND * DASH_CASES.length + 20);
  DASH_CASES.forEach((spec, index) => {
    const centerY = 20 + DASH_BAND * index + DASH_BAND / 2;
    const paths: BezierPath[] = spec.lines.map((line) => ({
      vertices: [[DASH_LINE.x0, centerY + line.dy], [DASH_LINE.x0 + line.length, centerY + line.dy]],
      inTangents: [[0, 0], [0, 0]],
      outTangents: [[0, 0], [0, 0]],
      closed: false,
    }));
    const effects: PaintEffect[] = [];
    const trimEffect = spec.trim ? trim(spec.trim.start, spec.trim.end) : null;
    if (trimEffect && spec.trim?.first) effects.push(trimEffect);
    if (spec.dashes) {
      const effect = createDashEffect();
      effect.dashes = spec.dashes.map(({ length, percent }) => ({ length, isPercentage: percent === true }));
      effect.offset = spec.offset?.value ?? 0;
      effect.offsetIsPercentage = spec.offset?.percent === true;
      effects.push(effect);
    }
    if (trimEffect && !spec.trim?.first) effects.push(trimEffect);
    artboard.children.push(shapeOf({ kind: 'path', paths }, {}, [stroke('black', spec.lines.length > 1 ? 6 : DASH_LINE.width, effects)]));
  });
  return artboard;
}

function dashUnderFill(): Artboard {
  const artboard = boardOf(480, 200);
  const dashed = () => {
    const effect = createDashEffect();
    effect.dashes = [{ length: 20, isPercentage: false }, { length: 10, isPercentage: false }];
    return effect;
  };
  artboard.children.push(
    shapeOf(rect(100, 70), { x: 80, y: 100 }, [fill('black')]),
    shapeOf(rect(100, 70), { x: 240, y: 100 }, [fill('black', true, [dashed()])]),
    shapeOf(rect(100, 70), { x: 400, y: 100 }, [fill('yellow'), stroke('black', 8, [dashed()])]),
  );
  return artboard;
}

function transformAffectsStroke(): Artboard {
  const artboard = boardOf(820, 360);
  TRANSFORM_CASES.forEach((spec, index) => {
    const [x, y] = TRANSFORM_CENTERS[index];
    const color: NamedColor | Paint = spec.gradient
      ? { kind: 'linear', start: [-20, 0], end: [20, 0], stops: [{ offset: 0, color: rgba('red') }, { offset: 1, color: rgba('blue') }] }
      : 'black';
    artboard.children.push(shapeOf(rect(TRANSFORM_SHAPE.width, TRANSFORM_SHAPE.height), { x, y, scaleX: spec.scale[0], scaleY: spec.scale[1] }, [stroke(color, TRANSFORM_SHAPE.thickness, [], spec.affects)]));
  });
  return artboard;
}

function clipping(): Artboard {
  const artboard = boardOf(640, 500);
  const yellow = (start?: number, end?: number, enabled = true) => fill('yellow', enabled, start === undefined ? [] : [trim(start, end!)]);
  const black = (start?: number, end?: number) => stroke('black', 10, start === undefined ? [] : [trim(start, end!)]);
  const sources: AnyPaint[][] = [
    [yellow()],
    [yellow(0, 0.5)],
    [yellow(0, 0.5), yellow(0.5, 1)],
    [yellow(0.5, 1), yellow(0, 0.5)],
    [yellow(0, 0.5), yellow(0, 0.4)],
    [yellow(0, 0.5), black(0.5, 1)],
    [black()],
    [black(0, 0.5)],
    [yellow(), black(0, 0.5)],
    [yellow(undefined, undefined, false)],
    [yellow(0, 0.5, false), yellow(0.5, 1)],
    [],
  ];
  CLIP_CENTERS.forEach(([x, y], index) => {
    const source = shapeOf(rect(CLIP_SOURCE.width, CLIP_SOURCE.height), { x, y }, sources[index]);
    source.visible = false;
    const target = shapeOf(rect(140, 100), { x, y }, [fill('teal')]);
    const clip: Clip = { id: `clip-${index}`, sourceId: source.id, invert: false };
    target.clips = [clip];
    artboard.children.push(target, source);
  });
  return artboard;
}

function trimPerStroke(): Artboard {
  const artboard = boardOf(700, 200);
  type Spec = [number, number, number?] | null;
  const specs: [Spec, Spec][] = [
    [[0, 0.5], [0, 0.25]],
    [[0, 0.5], null],
    [null, [0.5, 1]],
    [[0, 0.5], [0, 0.5, 0.25]],
  ];
  const effects = (spec: Spec) => (spec ? [trim(spec[0], spec[1], spec[2] ?? 0)] : []);
  TRIM_CENTERS.forEach(([x, y], index) => {
    artboard.children.push(shapeOf(rect(TRIM_SHAPE.width, TRIM_SHAPE.height), { x, y }, [stroke('red', TRIM_SHAPE.wide, effects(specs[index][0])), stroke('blue', TRIM_SHAPE.narrow, effects(specs[index][1]))]));
  });
  return artboard;
}

const SCENES: Record<string, () => Artboard> = {
  'orden-pintura': paintOrder,
  dash,
  'dash-fill': dashUnderFill,
  'transform-affects-stroke': transformAffectsStroke,
  'clip-fills': clipping,
  'trim-por-stroke': trimPerStroke,
};

(window as unknown as { stage: unknown }).stage = {
  /** Pinta la escena a 1x en un canvas por software y devuelve sus píxeles en base64. */
  render(name: string, size: [number, number]) {
    const canvas = document.createElement('canvas');
    canvas.width = size[0];
    canvas.height = size[1];
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    drawArtboard(context, SCENES[name](), IDENTITY);
    const data = context.getImageData(0, 0, size[0], size[1]).data;
    let binary = '';
    for (let i = 0; i < data.length; i += 0x8000) binary += String.fromCharCode(...data.subarray(i, i + 0x8000));
    return { rgba: btoa(binary), png: canvas.toDataURL('image/png') };
  },
};
