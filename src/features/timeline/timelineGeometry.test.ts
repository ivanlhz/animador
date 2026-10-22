import { describe, expect, it } from 'vitest';
import { boxBetween, combineMarquee, keysInBox, type KeyBox } from './timelineGeometry';

const diamond = (ids: string[], x: number, y: number): KeyBox => ({ ids, box: { minX: x - 6, minY: y - 6, maxX: x + 6, maxY: y + 6 } });

describe('rectángulo de selección del Timeline', () => {
  const keys = [diamond(['a'], 100, 50), diamond(['b'], 200, 50), diamond(['a', 'b', 'c'], 100, 20), diamond(['c'], 100, 80)];

  it('boxBetween ordena las esquinas en cualquier dirección de arrastre', () => {
    expect(boxBetween([30, 40], [10, 5])).toEqual({ minX: 10, minY: 5, maxX: 30, maxY: 40 });
  });

  it('selecciona los rombos que el rectángulo toca, no solo los que contiene', () => {
    expect(keysInBox(keys, boxBetween([90, 40], [96, 60]))).toEqual(['a']);
    expect(keysInBox(keys, boxBetween([150, 0], [160, 100]))).toEqual([]);
  });

  it('un rombo resumen aporta todas las keys que representa, sin repetirlas', () => {
    expect(keysInBox(keys, boxBetween([95, 15], [105, 25])).sort()).toEqual(['a', 'b', 'c']);
    expect(keysInBox(keys, boxBetween([0, 0], [300, 100])).sort()).toEqual(['a', 'b', 'c']);
  });

  it('sin Shift sustituye la selección; con Shift alterna lo ya seleccionado', () => {
    expect(combineMarquee(['a', 'x'], ['b'], false)).toEqual(['b']);
    expect(combineMarquee(['a', 'x'], ['a', 'b'], true).sort()).toEqual(['b', 'x']);
  });
});
