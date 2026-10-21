import { describe, expect, it } from 'vitest';
import { createArtboard, createGroup, createImage, createShape } from '../model/factory';
import { translation } from './matrix';
import { hitImagePixels, hitTestNode, IMAGE_ALPHA_HIT, pointInPolygons, solidMaskFromAlpha } from './hitTest';

describe('pointInPolygons (regla nonzero)', () => {
  const square: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
  it('dentro, fuera y en un agujero con sentido contrario', () => {
    expect(pointInPolygons([square], [5, 5])).toBe(true);
    expect(pointInPolygons([square], [15, 5])).toBe(false);
    const hole: [number, number][] = [[3, 3], [3, 7], [7, 7], [7, 3]];
    expect(pointInPolygons([square, hole], [5, 5])).toBe(false);
    expect(pointInPolygons([square, hole], [1, 1])).toBe(true);
  });
});

describe('hitTestNode', () => {
  it('usa la geometría transformada: escala, giro y posición', () => {
    const artboard = createArtboard();
    const rect = createShape({ kind: 'rectangle', width: 100, height: 20, cornerRadius: 0 }, { x: 200, y: 200 });
    artboard.children.push(rect);
    expect(hitTestNode(artboard, rect.id, [240, 200])).toBe(true);
    expect(hitTestNode(artboard, rect.id, [200, 240])).toBe(false);
    rect.transform.rotation = 90;
    expect(hitTestNode(artboard, rect.id, [240, 200])).toBe(false);
    expect(hitTestNode(artboard, rect.id, [200, 240])).toBe(true);
    rect.transform.rotation = 0;
    rect.transform.scaleX = 2;
    expect(hitTestNode(artboard, rect.id, [290, 200])).toBe(true);
  });

  it('una elipse no cuenta sus esquinas', () => {
    const artboard = createArtboard();
    const ellipse = createShape({ kind: 'ellipse', width: 100, height: 100 }, { x: 100, y: 100 });
    artboard.children.push(ellipse);
    expect(hitTestNode(artboard, ellipse.id, [100, 100])).toBe(true);
    expect(hitTestNode(artboard, ellipse.id, [55, 55])).toBe(false);
  });

  it('un grupo cuenta con las formas de sus hijos y hereda su transform', () => {
    const artboard = createArtboard();
    const child = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, { x: 0, y: 0 });
    const group = createGroup([child], { x: 50, y: 50 });
    artboard.children.push(group);
    expect(hitTestNode(artboard, group.id, [52, 52])).toBe(true);
    expect(hitTestNode(artboard, group.id, [2, 2])).toBe(false);
  });

  it('el trazo no cuenta: solo el relleno del trazado, como en Rive', () => {
    const artboard = createArtboard();
    const rect = createShape({ kind: 'rectangle', width: 60, height: 40, cornerRadius: 0 }, { x: 100, y: 100 });
    rect.stroke = { ...rect.stroke, enabled: true, width: 20 };
    artboard.children.push(rect);
    // El borde del rectángulo está en y = 120; el trazo llegaría hasta 130.
    expect(hitTestNode(artboard, rect.id, [100, 118])).toBe(true);
    expect(hitTestNode(artboard, rect.id, [100, 125])).toBe(false);
  });

  it('una línea abierta no tiene relleno y no se pulsa', () => {
    const artboard = createArtboard();
    const line = createShape({ kind: 'path', paths: [{ vertices: [[0, 0], [100, 0]], inTangents: [[0, 0], [0, 0]], outTangents: [[0, 0], [0, 0]], closed: false }] }, { x: 0, y: 50 });
    line.fill.enabled = false;
    line.stroke = { ...line.stroke, enabled: true, width: 10 };
    artboard.children.push(line);
    expect(hitTestNode(artboard, line.id, [50, 50])).toBe(false);
    expect(hitTestNode(artboard, line.id, [50, 53])).toBe(false);
  });

  it('la ventana de 4 x 4 píxeles da unos 2 px de margen donde la forma no llena su caja', () => {
    const artboard = createArtboard();
    const ellipse = createShape({ kind: 'ellipse', width: 100, height: 100 }, { x: 100, y: 100 });
    artboard.children.push(ellipse);
    // A 45° el borde del círculo está a 35,36 px del centro en cada eje: 1 px fuera acierta, 6 px fuera no.
    expect(hitTestNode(artboard, ellipse.id, [100 + 36, 100 + 36])).toBe(true);
    expect(hitTestNode(artboard, ellipse.id, [100 + 41, 100 + 41])).toBe(false);
  });

  it('una forma oculta o con opacidad 0 también se pulsa; un nodo inexistente no', () => {
    const artboard = createArtboard();
    const rect = createShape({ kind: 'rectangle', width: 100, height: 100, cornerRadius: 0 }, { x: 50, y: 50 });
    rect.visible = false;
    rect.transform.opacity = 0;
    artboard.children.push(rect);
    expect(hitTestNode(artboard, rect.id, [50, 50])).toBe(true);
    expect(hitTestNode(artboard, 'nada', [50, 50])).toBe(false);
  });
});

describe('hit-test de imágenes con la máscara de bits', () => {
  /** La versión anterior, con un byte de alfa por píxel: referencia para comprobar que la máscara da lo mismo. */
  function reference(alpha: Uint8Array, width: number, height: number, x: number, y: number, radius: number): boolean {
    for (let row = Math.max(0, y - radius); row <= Math.min(height - 1, y + radius); row++) {
      for (let col = Math.max(0, x - radius); col <= Math.min(width - 1, x + radius); col++) if (alpha[row * width + col] >= IMAGE_ALPHA_HIT) return true;
    }
    return false;
  }

  it('responde igual que el alfa completo en cada punto, con la ventana de +-1 px de pantalla, a varios zoom', () => {
    // 37 x 23: ni el ancho ni el total son múltiplos de 8, así que hay bits sueltos al final de cada byte.
    const width = 37;
    const height = 23;
    let seed = 12345;
    const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const alpha = new Uint8Array(width * height).map(() => (random() < 0.9 ? 0 : Math.floor(random() * 256)));
    alpha[9] = IMAGE_ALPHA_HIT - 1;
    alpha[10] = IMAGE_ALPHA_HIT;
    const bitmap = { solid: solidMaskFromAlpha(alpha), width, height };
    const image = createImage({ id: 'a', name: 'a.png', format: 'png', width, height, data: '' });
    for (const zoom of [0.25, 0.5, 1, 4]) {
      const radius = Math.min(6, Math.round(1 / zoom));
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const matrix = translation(0, 0);
          expect(hitImagePixels(image, bitmap, matrix, [x + 0.5, y + 0.5], zoom), `zoom ${zoom} en ${x},${y}`).toBe(reference(alpha, width, height, x, y, radius));
        }
      }
    }
  });

  it('la máscara ocupa un octavo que el alfa por píxel (2 MB en vez de 16 MB para 4096 x 4096)', () => {
    expect(solidMaskFromAlpha(new Uint8Array(4096 * 4096)).byteLength).toBe(2 * 1024 * 1024);
    expect(solidMaskFromAlpha(new Uint8Array(9)).byteLength).toBe(2);
  });
});
