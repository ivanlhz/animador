import { describe, expect, it } from 'vitest';
import { createArtboard, createGroup, createImage, createShape } from '../model/factory';
import { applyToPoint, invert, multiply, transformToMatrix, translation, type Matrix } from './matrix';
import { hitImagePixels, hitTestNode, IMAGE_ALPHA_HIT, pointInPolygons, solidMaskFromAlpha } from './hitTest';

import { fillOf, strokeOf } from '../model/testing/paintsTestkit';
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
    Object.assign(strokeOf(rect), { enabled: true, width: 20 });
    artboard.children.push(rect);
    // El borde del rectángulo está en y = 120; el trazo llegaría hasta 130.
    expect(hitTestNode(artboard, rect.id, [100, 118])).toBe(true);
    expect(hitTestNode(artboard, rect.id, [100, 125])).toBe(false);
  });

  it('una línea abierta no tiene relleno y no se pulsa', () => {
    const artboard = createArtboard();
    const line = createShape({ kind: 'path', paths: [{ vertices: [[0, 0], [100, 0]], inTangents: [[0, 0], [0, 0]], outTangents: [[0, 0], [0, 0]], closed: false }] }, { x: 0, y: 50 });
    fillOf(line).enabled = false;
    Object.assign(strokeOf(line), { enabled: true, width: 10 });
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

  describe('con giro, escala no uniforme y grupos', () => {
    const width = 37;
    const height = 23;
    let seed = 777;
    const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const alpha = new Uint8Array(width * height).map(() => (random() < 0.7 ? 0 : 255));
    // La imagen mide el doble que su bitmap: la máscara también tiene que respetar esa proporción.
    const asset = { id: 'a', name: 'a.png', format: 'png' as const, width: width * 2, height: height * 2, data: '' };
    const bitmap = { solid: solidMaskFromAlpha(alpha), width, height };

    /** Un byte de alfa por píxel y el mismo recorrido del punto: referencia independiente de la máscara de bits. */
    function referenceHit(imageWidth: number, imageHeight: number, matrix: Matrix, point: [number, number], screenScale: number): boolean {
      const [lx, ly] = applyToPoint(invert(matrix), point);
      if (lx < 0 || ly < 0 || lx >= imageWidth || ly >= imageHeight) return false;
      const radius = Math.min(6, Math.round(1 / ((Math.hypot(matrix[0], matrix[1]) || 1) * screenScale)));
      return reference(alpha, width, height, Math.floor((lx / imageWidth) * width), Math.floor((ly / imageHeight) * height), radius);
    }

    const cases: Array<{ name: string; image: Parameters<typeof createImage>[1]; group?: Parameters<typeof createGroup>[1] }> = [
      { name: 'giro de 30 grados', image: { x: 40, y: 25, rotation: 30 } },
      { name: 'giro de 90 grados', image: { x: 40, y: 25, rotation: 90 } },
      { name: 'escala no uniforme', image: { x: 10, y: 5, scaleX: 2.5, scaleY: 0.6 } },
      { name: 'giro de 30 grados con escala no uniforme', image: { x: 10, y: 5, rotation: 30, scaleX: 1.7, scaleY: 0.5 } },
      { name: 'dentro de un grupo con giro, escala y desplazamiento', image: { x: 5, y: -3, rotation: -40, scaleX: 0.8 }, group: { x: 60, y: 30, rotation: 90, scaleX: 1.5, scaleY: 0.75 } },
    ];

    for (const { name, image: transform, group: groupTransform } of cases) {
      it(`${name}: responde igual que el alfa por píxel en cada punto de la rejilla`, () => {
        const image = createImage(asset, transform);
        const group = groupTransform ? createGroup([image], groupTransform) : undefined;
        const matrix = multiply(group ? transformToMatrix(group.transform) : translation(0, 0), transformToMatrix(image.transform));
        let hits = 0;
        let misses = 0;
        for (const zoom of [0.5, 1, 3]) {
          for (let y = -60; y <= 160; y += 1.3) {
            for (let x = -60; x <= 200; x += 1.7) {
              const expected = referenceHit(asset.width, asset.height, matrix, [x, y], zoom);
              expect(hitImagePixels(image, bitmap, matrix, [x, y], zoom), `zoom ${zoom} en ${x},${y}`).toBe(expected);
              if (expected) hits++;
              else misses++;
            }
          }
        }
        expect(hits).toBeGreaterThan(100);
        expect(misses).toBeGreaterThan(100);
      });
    }
  });
});
