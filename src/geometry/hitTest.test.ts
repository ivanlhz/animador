import { describe, expect, it } from 'vitest';
import { createArtboard, createGroup, createShape } from '../model/factory';
import { hitTestNode, pointInPolygons } from './hitTest';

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
