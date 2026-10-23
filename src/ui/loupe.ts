// Lógica pura de la lupa del cuentagotas: de un punto de la ventana al píxel de una imagen (con DPR y zoom del Stage),
// el cuadrado de píxeles que se amplía y el HEX del central.
import { formatHex } from './color';

export type Rgb8 = [number, number, number];

export interface PixelImage {
  width: number;
  height: number;
  /** RGBA, 4 bytes por píxel, por filas. */
  data: Uint8ClampedArray | Uint8Array;
}

/** Una imagen y el rectángulo de la ventana (en píxeles CSS de cliente) que ocupa. */
export interface PixelSource {
  image: PixelImage;
  rect: { left: number; top: number; width: number; height: number };
  /** Si la imagen solo vale para parte de su rectángulo (algo se pone encima), dice si el punto es suyo. */
  accepts?: (clientX: number, clientY: number) => boolean;
}

export interface Lens {
  /** `size * size` celdas por filas; null donde no hay color (fuera de la imagen o transparente). */
  cells: (Rgb8 | null)[];
  size: number;
  hex: string;
}

/** Píxel de la imagen bajo un punto de cliente, o null si cae fuera. La escala sale de bitmap / rectángulo CSS: cubre el DPR y el zoom. */
export function pixelAt(source: PixelSource, clientX: number, clientY: number): { x: number; y: number } | null {
  const { image, rect } = source;
  const fx = ((clientX - rect.left) * image.width) / rect.width;
  const fy = ((clientY - rect.top) * image.height) / rect.height;
  if (!(fx >= 0 && fy >= 0 && fx < image.width && fy < image.height)) return null;
  return { x: Math.floor(fx), y: Math.floor(fy) };
}

function colorAt(image: PixelImage, x: number, y: number): Rgb8 | null {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return null;
  const i = (y * image.width + x) * 4;
  if (image.data[i + 3] === 0) return null;
  return [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!];
}

/** Cuadrado de `size` x `size` píxeles (impar) con (x, y) en el centro. */
export function sampleGrid(image: PixelImage, x: number, y: number, size: number): (Rgb8 | null)[] {
  const half = Math.floor(size / 2);
  const cells: (Rgb8 | null)[] = [];
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) cells.push(colorAt(image, x - half + col, y - half + row));
  return cells;
}

/** La lupa para un punto de cliente; null si el píxel central no tiene color. */
export function lensAt(source: PixelSource, clientX: number, clientY: number, size: number): Lens | null {
  const pixel = pixelAt(source, clientX, clientY);
  if (!pixel) return null;
  const cells = sampleGrid(source.image, pixel.x, pixel.y, size);
  const center = cells[Math.floor((size * size) / 2)];
  if (!center) return null;
  return { cells, size, hex: formatHex([center[0] / 255, center[1] / 255, center[2] / 255]) };
}

/** La primera fuente que ve el punto: las del principio mandan (el render limpio del Stage antes que la captura de la ventana). */
export function sourceAt(sources: PixelSource[], clientX: number, clientY: number): PixelSource | null {
  return sources.find((source) => pixelAt(source, clientX, clientY) !== null && (source.accepts?.(clientX, clientY) ?? true)) ?? null;
}

/** La lupa de un punto con varias fuentes posibles; null si ninguna lo ve o no hay color. */
export function lensFromSources(sources: PixelSource[], clientX: number, clientY: number, size: number): Lens | null {
  const source = sourceAt(sources, clientX, clientY);
  return source ? lensAt(source, clientX, clientY, size) : null;
}

/** Centro del círculo de la lupa, sin salirse de la ventana (la etiqueta HEX va debajo del círculo). */
export function clampLoupe(x: number, y: number, diameter: number, labelHeight: number, viewportWidth: number, viewportHeight: number): { x: number; y: number } {
  const half = diameter / 2;
  return {
    x: Math.min(viewportWidth - half, Math.max(half, x)),
    y: Math.min(viewportHeight - labelHeight - half, Math.max(half, y)),
  };
}
