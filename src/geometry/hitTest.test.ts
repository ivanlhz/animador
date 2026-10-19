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

  it('un trazo abierto sin relleno se pulsa cerca de la línea', () => {
    const artboard = createArtboard();
    const line = createShape({ kind: 'path', paths: [{ vertices: [[0, 0], [100, 0]], inTangents: [[0, 0], [0, 0]], outTangents: [[0, 0], [0, 0]], closed: false }] }, { x: 0, y: 50 });
    line.fill.enabled = false;
    line.stroke = { ...line.stroke, enabled: true, width: 10 };
    artboard.children.push(line);
    expect(hitTestNode(artboard, line.id, [50, 53])).toBe(true);
    expect(hitTestNode(artboard, line.id, [50, 60])).toBe(false);
  });

  it('un nodo oculto o inexistente no se pulsa', () => {
    const artboard = createArtboard();
    const rect = createShape({ kind: 'rectangle', width: 100, height: 100, cornerRadius: 0 }, { x: 50, y: 50 });
    rect.visible = false;
    artboard.children.push(rect);
    expect(hitTestNode(artboard, rect.id, [50, 50])).toBe(false);
    expect(hitTestNode(artboard, 'nada', [50, 50])).toBe(false);
  });
});
