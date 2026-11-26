import { describe, expect, it } from 'vitest';
import { createDashEffect, createFillPaint, createStrokePaint } from '../../model/paints';
import type { DashEffect } from '../../model/types';
import { addDashPair, dashLengthFromShown, dashLengthShown, dashOffsetShown, dashPairs, paintCaption, paintMoveTarget, paintsOnScreen, removeDashPair, setDashPartLength, toggleDashPartUnit } from './paintList';

const dash = (lengths: [number, boolean][]): DashEffect => ({ ...createDashEffect('d'), dashes: lengths.map(([length, isPercentage]) => ({ length, isPercentage })) });

describe('orden de la lista en pantalla', () => {
  const fill = createFillPaint(undefined, true, 'a');
  const stroke = createStrokePaint(undefined, 4, true, 'b');
  const top = createStrokePaint(undefined, 2, true, 'c');
  const shape = { paints: [fill, stroke, top] };

  it('arriba va la última del modelo, la que se pinta delante', () => {
    expect(paintsOnScreen(shape).map((paint) => paint.id)).toEqual(['c', 'b', 'a']);
    expect(shape.paints.map((paint) => paint.id)).toEqual(['a', 'b', 'c']);
  });

  it('subir en pantalla es subir de índice en el modelo y no pasa de los extremos', () => {
    expect(paintMoveTarget(shape, 'b', 'up')).toBe(2);
    expect(paintMoveTarget(shape, 'b', 'down')).toBe(0);
    expect(paintMoveTarget(shape, 'c', 'up')).toBeNull();
    expect(paintMoveTarget(shape, 'a', 'down')).toBeNull();
    expect(paintMoveTarget(shape, 'no existe', 'up')).toBeNull();
  });
});

describe('texto de la fila', () => {
  it('un color sólido enseña su HEX y un degradado su tipo', () => {
    expect(paintCaption(createFillPaint([1, 0, 0, 1]))).toBe('#FF0000');
    const gradient = createFillPaint();
    gradient.paint = { kind: 'radial', center: [0, 0], radius: 10, stops: [{ offset: 0, color: [0, 0, 0, 1] }, { offset: 1, color: [1, 1, 1, 1] }] };
    expect(paintCaption(gradient)).toBe('Radial');
  });
});

describe('parejas de Dash', () => {
  it('agrupa tramo y hueco; un tramo suelto no tiene hueco propio', () => {
    expect(dashPairs(dash([[10, false], [5, false], [20, true]])).map((pair) => [pair.dash.length, pair.gap?.length ?? null])).toEqual([[10, 5], [20, null]]);
  });

  it('editar el hueco de un tramo suelto lo materializa con el mismo largo y cambia solo el hueco', () => {
    const effect = dash([[10, false]]);
    setDashPartLength(effect, 0, 'gap', 4);
    expect(effect.dashes).toEqual([{ length: 10, isPercentage: false }, { length: 4, isPercentage: false }]);
  });

  it('añadir una pareja copia la última y quitarla nunca deja el patrón vacío', () => {
    const effect = dash([[10, false], [5, false]]);
    addDashPair(effect);
    expect(effect.dashes.map((d) => d.length)).toEqual([10, 5, 5, 5]);
    removeDashPair(effect, 0);
    expect(effect.dashes.map((d) => d.length)).toEqual([5, 5]);
    removeDashPair(effect, 0);
    expect(effect.dashes).toHaveLength(2);
  });

  it('cambiar de px a % pone un valor de partida y al volver también', () => {
    const effect = dash([[50, false], [5, false]]);
    toggleDashPartUnit(effect, 0, 'dash');
    expect(effect.dashes[0]).toEqual({ length: 0.1, isPercentage: true });
    toggleDashPartUnit(effect, 0, 'dash');
    expect(effect.dashes[0]).toEqual({ length: 10, isPercentage: false });
    expect(effect.dashes[1]).toEqual({ length: 5, isPercentage: false });
  });

  it('en % el modelo guarda la fracción y el campo enseña el porcentaje', () => {
    expect(dashLengthShown({ length: 0.25, isPercentage: true })).toBe(25);
    expect(dashLengthShown({ length: 12, isPercentage: false })).toBe(12);
    expect(dashLengthFromShown(25, true)).toBe(0.25);
    expect(dashLengthFromShown(12, false)).toBe(12);
    expect(dashOffsetShown({ offset: 0.1, offsetIsPercentage: true })).toBeCloseTo(10);
    expect(dashOffsetShown({ offset: 7, offsetIsPercentage: false })).toBe(7);
  });
});
