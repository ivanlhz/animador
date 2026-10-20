import { describe, expect, it } from 'vitest';
import { artboardHandleCursor, hitArtboardHandle, resizeBox, type Box } from './artboardResize';

const board = { width: 400, height: 300 };
const view = { zoom: 1, panX: 100, panY: 50 };
const start: Box = { l: 0, t: 0, r: 400, b: 300 };

describe('hitArtboardHandle', () => {
  it('con las asas visibles agarra los 4 lados y las 4 esquinas', () => {
    expect(hitArtboardHandle(board, view, [100, 50], true)).toBe('nw');
    expect(hitArtboardHandle(board, view, [300, 50], true)).toBe('n');
    expect(hitArtboardHandle(board, view, [500, 350], true)).toBe('se');
    expect(hitArtboardHandle(board, view, [100, 200], true)).toBe('w');
  });

  it('sin asas visibles solo vale la franja del borde y el interior no agarra nada', () => {
    expect(hitArtboardHandle(board, view, [300, 52], false)).toBe('n');
    expect(hitArtboardHandle(board, view, [300, 200], false)).toBeNull();
    expect(hitArtboardHandle(board, view, [498, 349], false)).toBe('se');
    expect(hitArtboardHandle(board, view, [700, 200], false)).toBeNull();
  });

  it('cada asa tiene su cursor de redimensionado', () => {
    expect(artboardHandleCursor('e')).toBe('ew-resize');
    expect(artboardHandleCursor('n')).toBe('ns-resize');
    expect(artboardHandleCursor('nw')).toBe('nwse-resize');
    expect(artboardHandleCursor('ne')).toBe('nesw-resize');
  });
});

describe('resizeBox', () => {
  it('un lado cambia solo esa dimensión y una esquina cambia las dos, con enteros', () => {
    expect(resizeBox('e', start, [450.4, 999], false)).toEqual({ l: 0, t: 0, r: 450, b: 300 });
    expect(resizeBox('se', start, [450.6, 320.2], false)).toEqual({ l: 0, t: 0, r: 451, b: 320 });
    expect(resizeBox('nw', start, [-20, -10], false)).toEqual({ l: -20, t: -10, r: 400, b: 300 });
  });

  it('nunca baja de 1 px aunque se arrastre al otro lado', () => {
    expect(resizeBox('e', start, [-500, 0], false).r).toBe(1);
    expect(resizeBox('w', start, [900, 0], false).l).toBe(399);
    expect(resizeBox('s', start, [0, -50], false).b).toBe(1);
  });

  it('Shift mantiene la proporción anclando la esquina opuesta', () => {
    expect(resizeBox('se', start, [800, 350], true)).toEqual({ l: 0, t: 0, r: 800, b: 600 });
    expect(resizeBox('nw', start, [-400, -10], true)).toEqual({ l: -400, t: -300, r: 400, b: 300 });
  });

  it('Shift en un lado escala el otro eje desde su centro', () => {
    expect(resizeBox('e', start, [800, 0], true)).toEqual({ l: 0, t: -150, r: 800, b: 450 });
  });
});
