import { describe, expect, it } from 'vitest';
import { applyToPoint } from '../geometry/matrix';
import { pathLength, pathsBounds } from '../geometry/pathOps';
import { geometryToPaths } from '../geometry/shapes';
import type { GroupNode, ShapeNode } from '../model/types';
import { worldMatrixOf } from '../render/scene';
import { createArtboard } from '../model/factory';
import { importSvg, parseColor, parseTransform } from './svgImport';
import { parsePathData } from './svgPath';

import { firstFill } from '../model/paints';
import { fillOf, strokeOf } from '../model/testing/paintsTestkit';
describe('parsePathData', () => {
  it('líneas absolutas y relativas, H, V y cierre', () => {
    const [path] = parsePathData('M10 10 h 20 v 20 H 10 Z');
    expect(path.closed).toBe(true);
    expect(path.vertices).toEqual([[10, 10], [30, 10], [30, 30], [10, 30]]);
    expect(pathLength(path)).toBeCloseTo(80);
  });

  it('cúbicas y S reflejan el control', () => {
    const [path] = parsePathData('M0 0 C 0 10 10 10 10 0 S 20 -10 20 0');
    expect(path.vertices).toHaveLength(3);
    expect(path.outTangents[1]).toEqual([0, -10]);
  });

  it('Q se eleva a cúbica', () => {
    const [path] = parsePathData('M0 0 Q 10 10 20 0');
    expect(path.outTangents[0][0]).toBeCloseTo(20 / 3);
    expect(path.outTangents[0][1]).toBeCloseTo(20 / 3);
  });

  it('un arco de semicírculo mide πr', () => {
    const [path] = parsePathData('M0 0 A 10 10 0 0 1 20 0');
    expect(pathLength(path)).toBeCloseTo(Math.PI * 10, 1);
  });

  it('varios subtrazados y números pegados', () => {
    const paths = parsePathData('M0,0L10,0L10,10zM20-5l5.5.5');
    expect(paths).toHaveLength(2);
    expect(paths[1].vertices[1]).toEqual([25.5, -4.5]);
  });
});

describe('parseColor y parseTransform', () => {
  it('colores hex, cortos, rgb y con nombre', () => {
    expect(parseColor('#ff0000')).toEqual([1, 0, 0, 1]);
    expect(parseColor('#0f08')?.[3]).toBeCloseTo(0x88 / 255);
    expect(parseColor('rgb(0, 128, 255)')?.[1]).toBeCloseTo(128 / 255);
    expect(parseColor('white')).toEqual([1, 1, 1, 1]);
  });

  it('encadena translate, rotate con centro y scale', () => {
    const m = parseTransform('translate(10 20) rotate(90 5 5) scale(2)');
    const [x, y] = applyToPoint(m, [5, 5]);
    // scale: (10, 10); rotate 90° alrededor de (5, 5): (0, 10); translate: (10, 30).
    expect(x).toBeCloseTo(10, 5);
    expect(y).toBeCloseTo(30, 5);
  });
});

describe('importSvg', () => {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#ff0000"/>
          <stop offset="100%" stop-color="#0000ff"/>
        </linearGradient>
      </defs>
      <rect id="fondo" x="10" y="10" width="40" height="20" rx="4" fill="url(#g)"/>
      <g transform="translate(50 50) rotate(45)" fill="#00ff00">
        <circle id="punto" cx="0" cy="0" r="10"/>
        <path id="linea" d="M0 0 L 20 0" stroke="black" stroke-width="3" fill="none"/>
      </g>
      <ellipse cx="80" cy="80" rx="10" ry="5" style="fill: rgb(255,0,0); opacity: 0.5"/>
    </svg>`;

  it('crea un grupo con las formas y su jerarquía', () => {
    const { group, width, height } = importSvg(svg, 'icono');
    expect(width).toBe(100);
    expect(height).toBe(100);
    expect(group.children.map((c) => c.type)).toEqual(['shape', 'group', 'shape']);
    const inner = group.children[1] as GroupNode;
    expect(inner.transform.rotation).toBeCloseTo(45);
    expect(inner.children).toHaveLength(2);
  });

  it('rect con rx pasa a rectángulo con radio y degradado en coordenadas locales', () => {
    const rect = importSvg(svg).group.children[0] as ShapeNode;
    expect(rect.geometry).toEqual({ kind: 'rectangle', width: 40, height: 20, cornerRadius: 4 });
    const { paint } = fillOf(rect);
    expect(paint.kind).toBe('linear');
    if (paint.kind === 'linear') {
      expect(paint.start).toEqual([-20, -10]);
      expect(paint.end).toEqual([20, -10]);
    }
  });

  it('hereda fill del grupo, respeta fill="none" y lee style', () => {
    const { group } = importSvg(svg);
    const inner = group.children[1] as GroupNode;
    const circle = inner.children[0] as ShapeNode;
    const line = inner.children[1] as ShapeNode;
    const ellipse = group.children[2] as ShapeNode;
    expect(fillOf(circle).paint).toEqual({ kind: 'solid', color: [0, 1, 0, 1] });
    expect(firstFill(line)).toBeUndefined();
    expect(strokeOf(line)).toMatchObject({ enabled: true, width: 3 });
    expect(ellipse.transform.opacity).toBe(0.5);
  });

  it('la posición en el artboard coincide con la del SVG', () => {
    const { group } = importSvg(svg);
    const artboard = createArtboard();
    artboard.children.push(group);
    const line = (group.children[1] as GroupNode).children[1] as ShapeNode;
    const world = worldMatrixOf(artboard, line.id)!;
    const bounds = pathsBounds(geometryToPaths(line.geometry), world);
    // La línea de 20 px girada 45° desde (50, 50) acaba en (64.14, 64.14).
    expect(bounds.minX).toBeCloseTo(50);
    expect(bounds.maxX).toBeCloseTo(50 + 20 * Math.SQRT1_2);
    expect(bounds.maxY).toBeCloseTo(50 + 20 * Math.SQRT1_2);
  });

  it('rechaza contenido que no es SVG', () => {
    expect(() => importSvg('<html></html>')).toThrow();
  });
});
