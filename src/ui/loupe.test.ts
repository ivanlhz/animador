import { describe, expect, it } from 'vitest';
import { clampLoupe, lensAt, lensFromSources, sourceAt, pixelAt, sampleGrid, type PixelImage, type PixelSource } from './loupe';

/** Imagen RGBA de `width` x `height` donde `paint(x, y)` da el color de cada píxel. */
function image(width: number, height: number, paint: (x: number, y: number) => [number, number, number, number]): PixelImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(paint(x, y), (y * width + x) * 4);
  return { width, height, data };
}

describe('pixelAt', () => {
  const source = (width: number, height: number, rect: PixelSource['rect']): PixelSource => ({ image: image(width, height, () => [0, 0, 0, 255]), rect });

  it('con DPR 1 el píxel es la posición relativa al rectángulo', () => {
    expect(pixelAt(source(100, 50, { left: 10, top: 20, width: 100, height: 50 }), 15, 25)).toEqual({ x: 5, y: 5 });
  });

  it('con DPR 2 un píxel CSS son dos píxeles del bitmap', () => {
    expect(pixelAt(source(200, 100, { left: 0, top: 0, width: 100, height: 50 }), 30.5, 10)).toEqual({ x: 61, y: 20 });
  });

  it('con DPR fraccionario (1.5) trunca al píxel que contiene el punto', () => {
    expect(pixelAt(source(150, 75, { left: 0, top: 0, width: 100, height: 50 }), 33.4, 10)).toEqual({ x: 50, y: 15 });
  });

  it('fuera del rectángulo no hay píxel', () => {
    const s = source(100, 50, { left: 10, top: 20, width: 100, height: 50 });
    expect(pixelAt(s, 9.9, 30)).toBeNull();
    expect(pixelAt(s, 110, 30)).toBeNull();
    expect(pixelAt(s, 50, 70)).toBeNull();
  });
});

describe('sampleGrid', () => {
  const img = image(4, 4, (x, y) => [x * 10, y * 10, 0, 255]);

  it('devuelve size x size celdas por filas, con el píxel pedido en el centro', () => {
    const cells = sampleGrid(img, 2, 2, 3);
    expect(cells).toHaveLength(9);
    expect(cells[4]).toEqual([20, 20, 0]);
    expect(cells[0]).toEqual([10, 10, 0]);
    expect(cells[8]).toEqual([30, 30, 0]);
  });

  it('lo que cae fuera de la imagen es null', () => {
    const cells = sampleGrid(img, 0, 0, 3);
    expect(cells.slice(0, 4)).toEqual([null, null, null, null]);
    expect(cells[4]).toEqual([0, 0, 0]);
  });

  it('un píxel transparente es null: no hay color que coger', () => {
    const holes = image(2, 1, (x) => [9, 9, 9, x === 0 ? 0 : 255]);
    expect(sampleGrid(holes, 0, 0, 1)).toEqual([null]);
    expect(sampleGrid(holes, 1, 0, 1)).toEqual([[9, 9, 9]]);
  });
});

describe('lensAt', () => {
  const source: PixelSource = {
    image: image(20, 20, (x) => (x === 10 ? [255, 128, 0, 255] : [0, 0, 255, 255])),
    rect: { left: 100, top: 100, width: 20, height: 20 },
  };

  it('el HEX es el del píxel bajo el puntero y la celda central es ese mismo color', () => {
    const lens = lensAt(source, 110.4, 105, 11);
    expect(lens?.hex).toBe('#FF8000');
    expect(lens?.cells[60]).toEqual([255, 128, 0]);
  });

  it('el píxel de al lado tiene otro HEX', () => {
    expect(lensAt(source, 109.5, 105, 11)?.hex).toBe('#0000FF');
  });

  it('fuera de la imagen no hay lente', () => {
    expect(lensAt(source, 50, 50, 11)).toBeNull();
  });
});

describe('varias fuentes', () => {
  const solid = (hex: [number, number, number], rect: PixelSource['rect'], accepts?: PixelSource['accepts']): PixelSource => ({
    image: image(10, 10, () => [...hex, 255]),
    rect,
    accepts,
  });
  const stage = solid([0, 255, 0], { left: 0, top: 0, width: 10, height: 10 });
  const windowCapture = solid([255, 0, 0], { left: 0, top: 0, width: 100, height: 100 });

  it('manda la primera fuente cuyo rectángulo contiene el punto', () => {
    expect(sourceAt([stage, windowCapture], 5, 5)).toBe(stage);
    expect(sourceAt([stage, windowCapture], 50, 50)).toBe(windowCapture);
    expect(lensFromSources([stage, windowCapture], 5, 5, 3)?.hex).toBe('#00FF00');
    expect(lensFromSources([stage, windowCapture], 50, 50, 3)?.hex).toBe('#FF0000');
  });

  it('una fuente que no acepta el punto (algo encima) cede a la siguiente', () => {
    const covered = solid([0, 255, 0], { left: 0, top: 0, width: 10, height: 10 }, (x) => x < 5);
    expect(sourceAt([covered, windowCapture], 7, 5)).toBe(windowCapture);
    expect(sourceAt([covered, windowCapture], 2, 5)).toBe(covered);
  });

  it('sin fuente que lo vea no hay lupa', () => {
    expect(lensFromSources([stage], 50, 50, 3)).toBeNull();
    expect(lensFromSources([], 5, 5, 3)).toBeNull();
  });
});

describe('clampLoupe', () => {
  it('lo deja donde está si cabe', () => {
    expect(clampLoupe(300, 300, 120, 24, 1000, 800)).toEqual({ x: 300, y: 300 });
  });

  it('no se sale por ningún borde, contando la etiqueta de debajo', () => {
    expect(clampLoupe(5, 5, 120, 24, 1000, 800)).toEqual({ x: 60, y: 60 });
    expect(clampLoupe(999, 799, 120, 24, 1000, 800)).toEqual({ x: 940, y: 800 - 24 - 60 });
  });
});
