// Render por pintura (F85 fase C): cada Fill y Stroke se pinta con su lista de efectos (Trim y Dash), el Dash de un Fill
// se ignora, Apply transform apagado deja el grosor sin escalar y el recorte es la unión de los Fill recortados.
import { describe, expect, it } from 'vitest';
import { pathLength, pathsBounds } from '../geometry/pathOps';
import { createArtboard, createGroup, createShape } from '../model/factory';
import { boundsInParent, localBounds } from '../model/editing';
import { transformToMatrix } from '../geometry/matrix';
import { addEffect, createDashEffect, createFillPaint, createStrokePaint, createTrimEffect } from '../model/paints';
import type { Artboard, Clip, FillPaint, ShapeNode, StrokePaint, TrimEffect } from '../model/types';
import { buildRenderList, clipSourcePaths, type ShapeRenderItem } from './scene';
import { renderLog } from './testing/recordingContext';

const RECT = { kind: 'rectangle', width: 100, height: 70, cornerRadius: 0 } as const;
const PERIMETER = 340;

function shapeWith(paints: (FillPaint | StrokePaint)[], transform: Partial<ShapeNode['transform']> = { x: 100, y: 100 }): { artboard: Artboard; shape: ShapeNode } {
  const artboard = createArtboard('A', 400, 300);
  const shape = createShape(RECT, transform, 'Rect');
  shape.paints = paints;
  artboard.children.push(shape);
  return { artboard, shape };
}

const itemOf = (artboard: Artboard): ShapeRenderItem => buildRenderList(artboard)[0] as ShapeRenderItem;
const totalLength = (paths: ReturnType<ShapeRenderItem['paintPaths']>) => paths.reduce((sum, path) => sum + pathLength(path), 0);
const trim = (start: number, end: number, offset = 0): TrimEffect => createTrimEffect({ start, end, offset, mode: 'sequential' });
const withEffects = <T extends FillPaint | StrokePaint>(paint: T, ...effects: (TrimEffect | ReturnType<typeof createDashEffect>)[]): T => {
  effects.forEach((effect) => addEffect(paint, effect));
  return paint;
};

describe('efectos por pintura', () => {
  it('un v2 con Trim distinto en el Fill y en el Stroke pinta cada uno con el suyo', () => {
    const fill = withEffects(createFillPaint(), trim(0, 0.5));
    const stroke = withEffects(createStrokePaint(undefined, 10), trim(0, 0.25));
    const { artboard } = shapeWith([fill, stroke]);
    const item = itemOf(artboard);
    expect(totalLength(item.paintPaths(fill))).toBeCloseTo(PERIMETER / 2, 0);
    expect(totalLength(item.paintPaths(stroke))).toBeCloseTo(PERIMETER / 4, 0);
    expect(totalLength(item.paths)).toBeCloseTo(PERIMETER, 0);
  });

  it('el lienzo traza cada pintura con su trazado, y las que lo comparten no lo vuelven a trazar', () => {
    const different = shapeWith([withEffects(createFillPaint(), trim(0, 0.5)), withEffects(createStrokePaint(undefined, 10), trim(0, 0.25))]);
    const same = shapeWith([withEffects(createFillPaint(), trim(0, 0.5)), withEffects(createStrokePaint(undefined, 10), trim(0, 0.5))]);
    // Un beginPath es del recorte del artboard.
    const beginPaths = (artboard: Artboard) => renderLog(artboard, null, 0).filter((line) => line === 'beginPath()').length - 1;
    expect(beginPaths(different.artboard)).toBe(2);
    expect(beginPaths(same.artboard)).toBe(1);
  });

  it('un Stroke sin efectos recibe el trazado de la forma y el de otro con Trim lo comparte con quien tenga el mismo', () => {
    const plain = createStrokePaint(undefined, 4);
    const first = withEffects(createStrokePaint(undefined, 8), trim(0.1, 0.6));
    const second = withEffects(createStrokePaint(undefined, 2), trim(0.1, 0.6));
    const item = itemOf(shapeWith([plain, first, second]).artboard);
    expect(item.paintPaths(plain)).toBe(item.paths);
    expect(item.paintPaths(first)).toBe(item.paintPaths(second));
    expect(item.paintPaths(first)).not.toBe(item.paths);
  });

  it('el Dash discontinúa el Stroke y se ignora en un Fill', () => {
    const fill = withEffects(createFillPaint(), createDashEffect());
    const stroke = withEffects(createStrokePaint(undefined, 6), createDashEffect());
    const item = itemOf(shapeWith([fill, stroke]).artboard);
    expect(item.paintPaths(fill)).toBe(item.paths);
    expect(item.paintPaths(stroke).length).toBeGreaterThan(10);
    expect(totalLength(item.paintPaths(stroke))).toBeCloseTo(PERIMETER / 2, 0);
  });

  it('Trim y Dash se aplican en el orden de la lista', () => {
    const dash = createDashEffect();
    dash.dashes = [{ length: 20, isPercentage: false }, { length: 10, isPercentage: false }];
    const trimFirst = withEffects(createStrokePaint(), trim(0.5, 1), { ...dash, id: 'd1' });
    const dashFirst = withEffects(createStrokePaint(), { ...dash, id: 'd2' }, trim(0.5, 1));
    const item = itemOf(shapeWith([trimFirst, dashFirst]).artboard);
    const startOf = (paths: ReturnType<ShapeRenderItem['paintPaths']>) => paths[0].vertices[0];
    // Trim primero: el patrón arranca en la mitad del perímetro (170) con un trazo entero de 20.
    expect(pathLength(item.paintPaths(trimFirst)[0])).toBeCloseTo(20, 0);
    // Dash primero: el recorte parte la tinta total (227) por la mitad y el primer trazo queda cortado distinto.
    expect(startOf(item.paintPaths(trimFirst))).not.toEqual(startOf(item.paintPaths(dashFirst)));
    expect(totalLength(item.paintPaths(dashFirst))).toBeLessThan(totalLength(item.paintPaths(trimFirst)) + 1);
  });
});

describe('Apply transform apagado', () => {
  const widthsOf = (log: string[]) => log.filter((line) => line.startsWith('lineWidth=')).map((line) => Number(line.slice('lineWidth='.length)));
  const stroke = (transformAffectsStroke: boolean) => ({ ...createStrokePaint(undefined, 6), transformAffectsStroke });

  it('con escala uniforme se pinta en el espacio de la forma con el grosor dividido por la escala', () => {
    expect(widthsOf(renderLog(shapeWith([stroke(true)], { x: 100, y: 100, scaleX: 3, scaleY: 3 }).artboard, null, 0))).toEqual([6]);
    expect(widthsOf(renderLog(shapeWith([stroke(false)], { x: 100, y: 100, scaleX: 3, scaleY: 3 }).artboard, null, 0))).toEqual([2]);
  });

  it('con escala no uniforme se pinta el trazado ya en el artboard con el grosor sin tocar', () => {
    const log = renderLog(shapeWith([stroke(false)], { x: 100, y: 100, scaleX: 3, scaleY: 1 }).artboard, null, 0);
    expect(widthsOf(log)).toEqual([6]);
    const strokeAt = log.indexOf('stroke()');
    // Justo antes del trazo el contexto está en el espacio del artboard (identidad), no en el de la forma.
    expect(log.slice(0, strokeAt).filter((line) => line.startsWith('setTransform(')).pop()).toBe('setTransform(1,0,0,1,0,0)');
  });

  it('el degradado sigue a la forma: sus puntos se llevan al artboard con la matriz de la forma', () => {
    const { artboard, shape } = shapeWith([stroke(false)], { x: 100, y: 100, scaleX: 3, scaleY: 1 });
    const painted = shape.paints[0] as StrokePaint;
    painted.paint = { kind: 'linear', start: [0, 0], end: [100, 0], stops: [{ offset: 0, color: [1, 0, 0, 1] }, { offset: 1, color: [0, 0, 1, 1] }] };
    const gradient = renderLog(artboard, null, 0).find((line) => line.startsWith('strokeStyle=')) ?? '';
    // Sin la matriz el degradado iría de x = 0 a 100; con ella, de 100 a 400 (la forma está en x = 100 con escala 3).
    expect(gradient).toContain('createLinearGradient[');
    const numbers = gradient.slice(gradient.indexOf('[')).match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(numbers[2] - numbers[0]).toBeCloseTo(300, 3);
  });
});

describe('forma que recorta: la unión de sus Fill con su Trim', () => {
  const clipSource = (paints: (FillPaint | StrokePaint)[]) => {
    const { artboard, shape } = shapeWith(paints, { x: 0, y: 0 });
    shape.transform.originX = 50;
    shape.transform.originY = 35;
    return clipSourcePaths(artboard, shape.id)!;
  };
  const area = (paths: ReturnType<typeof clipSource>) => {
    const { minX, maxX, minY, maxY } = pathsBounds(paths);
    return { width: maxX - minX, height: maxY - minY };
  };
  const clip = (source: ShapeNode): Clip => ({ id: 'c', sourceId: source.id, invert: false });

  it('dos Fill con el Trim partido recortan el trazado entero, en cualquier orden', () => {
    const a = withEffects(createFillPaint(), trim(0, 0.5));
    const b = withEffects(createFillPaint(), trim(0.5, 1));
    expect(totalLength(clipSource([a, b]))).toBeCloseTo(PERIMETER, 0);
    expect(totalLength(clipSource([b, a]))).toBeCloseTo(PERIMETER, 0);
  });

  it('un Fill con un Trim dentro del otro no suma: el recorte es el del mayor', () => {
    const big = withEffects(createFillPaint(), trim(0, 0.5));
    const small = withEffects(createFillPaint(), trim(0, 0.4));
    const paths = clipSource([big, small]);
    const longest = Math.max(...paths.map(pathLength));
    expect(longest).toBeCloseTo(PERIMETER / 2, 0);
  });

  it('un Fill apagado sigue contando con su Trim', () => {
    const off = withEffects(createFillPaint(), trim(0, 0.5));
    off.enabled = false;
    const on = withEffects(createFillPaint(), trim(0.5, 1));
    expect(totalLength(clipSource([off, on]))).toBeCloseTo(PERIMETER, 0);
    expect(totalLength(clipSource([off]))).toBeCloseTo(PERIMETER / 2, 0);
  });

  it('el Trim de un Stroke no cuenta y sin ningún Fill el recorte es el trazado entero', () => {
    const fill = withEffects(createFillPaint(), trim(0, 0.5));
    const stroke = withEffects(createStrokePaint(), trim(0.5, 1));
    expect(totalLength(clipSource([fill, stroke]))).toBeCloseTo(PERIMETER / 2, 0);
    expect(totalLength(clipSource([withEffects(createStrokePaint(), trim(0, 0.25))]))).toBeCloseTo(PERIMETER, 0);
    expect(totalLength(clipSource([]))).toBeCloseTo(PERIMETER, 0);
    expect(area(clipSource([]))).toEqual({ width: 100, height: 70 });
  });

  it('el Dash de un Fill no cuenta para el recorte', () => {
    expect(clipSource([withEffects(createFillPaint(), createDashEffect())])).toHaveLength(1);
  });

  it('la lista de dibujo lleva la región con esa unión', () => {
    const { artboard, shape: source } = shapeWith([withEffects(createFillPaint(), trim(0, 0.5)), withEffects(createFillPaint(), trim(0.5, 1))], { x: 0, y: 0 });
    const target = createShape(RECT, { x: 50, y: 50 }, 'Recortada');
    target.clips = [clip(source)];
    artboard.children.push(target);
    const regions = (buildRenderList(artboard)[1] as ShapeRenderItem).clips;
    expect(regions).toHaveLength(1);
    expect(totalLength(regions[0].paths)).toBeCloseTo(PERIMETER, 0);
  });
});

describe('caja con el Stroke más ancho', () => {
  const pad = (paints: (FillPaint | StrokePaint)[], transform: Partial<ShapeNode['transform']> = {}) => {
    const { shape } = shapeWith(paints, transform);
    return -localBounds(shape).minX;
  };
  const wide = createStrokePaint(undefined, 20);
  const narrow = createStrokePaint(undefined, 6);

  it('manda el Stroke más ancho que se pinta, no el primero ni uno apagado', () => {
    const off = { ...createStrokePaint(undefined, 80), enabled: false };
    // El rectángulo va de -50 a 50: el margen es la mitad del grosor de 20.
    expect(pad([createFillPaint(), narrow, wide, off])).toBe(50 + 10);
  });

  const fixed = { ...createStrokePaint(undefined, 40), transformAffectsStroke: false };
  const extent = (bounds: ReturnType<typeof localBounds>) => ({ x: -50 - bounds.minX, y: -50 - bounds.minY });

  it('un Stroke sin Apply transform ocupa en local su grosor dividido por la escala de la forma', () => {
    const { shape } = shapeWith([{ ...fixed, width: 20 }], { scaleX: 2, scaleY: 4 });
    // El rectángulo de la prueba mide 100 x 70: la mitad en y es 35, no 50.
    const bounds = localBounds(shape);
    expect([-50 - bounds.minX, -35 - bounds.minY]).toEqual([5, 2.5]);
  });

  it('con la forma dentro de un grupo escalado descuenta la escala de toda la cadena', () => {
    const shape = createShape({ kind: 'rectangle', width: 100, height: 100, cornerRadius: 0 }, {}, 'Dentro');
    shape.paints = [fixed];
    const group = createGroup([shape], { scaleX: 0.25, scaleY: 0.25 });
    const world = transformToMatrix(group.transform);
    // 40 de grosor en el artboard son 20 de margen en el artboard y 80 en el espacio de la forma (escala 0,25).
    expect(extent(localBounds(shape, world))).toEqual({ x: 80, y: 80 });
    // Sin el mundo del padre se tomaría la escala 1 del propio nodo: ese es el defecto que esto evita.
    expect(extent(localBounds(shape))).toEqual({ x: 20, y: 20 });
    // La caja del grupo en su padre lleva el margen en el artboard: 100 * 0,25 / 2 + 20.
    expect(boundsInParent(group).maxX).toBeCloseTo(12.5 + 20, 9);
  });

  it('con escala no uniforme del grupo cada eje recibe su margen', () => {
    const shape = createShape({ kind: 'rectangle', width: 100, height: 100, cornerRadius: 0 }, {}, 'Dentro');
    shape.paints = [fixed];
    const group = createGroup([shape], { scaleX: 0.5, scaleY: 0.25 });
    expect(extent(localBounds(shape, transformToMatrix(group.transform)))).toEqual({ x: 40, y: 80 });
    expect(boundsInParent(group)).toMatchObject({ maxX: 25 + 20, maxY: 12.5 + 20 });
  });
});
