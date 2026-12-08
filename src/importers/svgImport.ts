// Importador de SVG sencillo: path, rect, circle, ellipse, line, polyline,
// polygon y g con transform. Colores sólidos y degradados lineales/radiales.
import { applyToPoint, decompose, IDENTITY, multiply, rotationDeg, scaling, translation, type Matrix } from '../geometry/matrix';
import { pathsBounds, transformPath } from '../geometry/pathOps';
import { geometryToPaths } from '../geometry/shapes';
import { createGroup, createShape } from '../model/factory';
import { createFillPaint, createStrokePaint } from '../model/paints';
import type { BezierPath, Vec2, Geometry, GradientStop, GroupNode, Paint, Rgba, SceneNode, ShapeNode, StrokeCap, StrokeJoin, Transform } from '../model/types';
import { setOriginKeepingPosition } from '../model/editing';
import { readPivots } from './pivots';
import { parsePathData } from './svgPath';

const NAMED_COLORS: Record<string, string> = {
  black: '#000000',
  white: '#ffffff',
  red: '#ff0000',
  green: '#008000',
  lime: '#00ff00',
  blue: '#0000ff',
  yellow: '#ffff00',
  orange: '#ffa500',
  purple: '#800080',
  pink: '#ffc0cb',
  gray: '#808080',
  grey: '#808080',
  cyan: '#00ffff',
  magenta: '#ff00ff',
  transparent: '#00000000',
};

export function parseColor(value: string): Rgba | null {
  const v = value.trim().toLowerCase();
  const hex = NAMED_COLORS[v] ?? v;
  if (hex.startsWith('#')) {
    const digits = hex.slice(1);
    const expand = digits.length <= 4 ? digits.split('').map((c) => c + c).join('') : digits;
    const n = (i: number) => parseInt(expand.slice(i, i + 2), 16) / 255;
    if (expand.length !== 6 && expand.length !== 8) return null;
    return [n(0), n(2), n(4), expand.length === 8 ? n(6) : 1];
  }
  const rgb = /^rgba?\(([^)]+)\)$/.exec(v);
  if (rgb) {
    const parts = rgb[1].split(/[\s,/]+/).filter(Boolean);
    const channel = (p: string) => (p.endsWith('%') ? parseFloat(p) / 100 : parseFloat(p) / 255);
    const alpha = parts[3] === undefined ? 1 : parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
    return [channel(parts[0]), channel(parts[1]), channel(parts[2]), alpha];
  }
  return null;
}

export function parseTransform(value: string | null): Matrix {
  let matrix: Matrix = [...IDENTITY];
  if (!value) return matrix;
  const pattern = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(value))) {
    const args = match[2].split(/[\s,]+/).filter(Boolean).map(Number);
    let next: Matrix;
    switch (match[1]) {
      case 'matrix':
        next = args.slice(0, 6) as Matrix;
        break;
      case 'translate':
        next = translation(args[0] ?? 0, args[1] ?? 0);
        break;
      case 'scale':
        next = scaling(args[0] ?? 1, args[1] ?? args[0] ?? 1);
        break;
      case 'rotate':
        next = args.length >= 3
          ? multiply(multiply(translation(args[1], args[2]), rotationDeg(args[0])), translation(-args[1], -args[2]))
          : rotationDeg(args[0] ?? 0);
        break;
      case 'skewX':
        next = [1, 0, Math.tan(((args[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
        break;
      default:
        next = [1, Math.tan(((args[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
    }
    matrix = multiply(matrix, next);
  }
  return matrix;
}

interface Style {
  fill: string;
  stroke: string;
  strokeWidth: number;
  fillOpacity: number;
  strokeOpacity: number;
  cap: StrokeCap;
  join: StrokeJoin;
}

const DEFAULT_STYLE: Style = { fill: '#000000', stroke: 'none', strokeWidth: 1, fillOpacity: 1, strokeOpacity: 1, cap: 'butt', join: 'miter' };

function readAttribute(element: Element, name: string): string | null {
  const style = element.getAttribute('style');
  if (style) {
    for (const declaration of style.split(';')) {
      const [key, ...rest] = declaration.split(':');
      if (key?.trim() === name) return rest.join(':').trim();
    }
  }
  return element.getAttribute(name);
}

function inheritStyle(element: Element, parent: Style): Style {
  const read = (name: string) => readAttribute(element, name);
  const number = (name: string, fallback: number) => {
    const value = read(name);
    return value === null ? fallback : parseFloat(value);
  };
  const cap = read('stroke-linecap');
  const join = read('stroke-linejoin');
  return {
    fill: read('fill') ?? parent.fill,
    stroke: read('stroke') ?? parent.stroke,
    strokeWidth: number('stroke-width', parent.strokeWidth),
    fillOpacity: number('fill-opacity', parent.fillOpacity),
    strokeOpacity: number('stroke-opacity', parent.strokeOpacity),
    cap: cap === 'round' || cap === 'square' || cap === 'butt' ? cap : parent.cap,
    join: join === 'round' || join === 'bevel' || join === 'miter' ? join : parent.join,
  };
}

const num = (element: Element, name: string, fallback = 0) => {
  const value = element.getAttribute(name);
  return value === null ? fallback : parseFloat(value);
};

class SvgConverter {
  /** Id del <g> de origen de cada grupo con id (por id de nodo): los pivotes se buscan por él, no por el nombre que se ve. */
  readonly groupIds = new Map<string, string>();
  /** Grupos cuya matriz tiene inclinación: se hornea en los hijos y un pivote no significa nada. */
  readonly skewed = new Set<string>();

  constructor(private readonly root: Element) {}

  /** localPaths: geometría en coordenadas locales de la forma; userToLocal: de espacio de usuario SVG a local. */
  private resolvePaint(value: string, opacity: number, localPaths: BezierPath[], userToLocal: Matrix): Paint | null {
    if (value === 'none') return null;
    const reference = /url\(\s*#([^)\s]+)\s*\)/.exec(value);
    if (reference) return this.gradient(reference[1], opacity, localPaths, userToLocal);
    const color = parseColor(value);
    if (!color) return null;
    return { kind: 'solid', color: [color[0], color[1], color[2], color[3] * opacity] };
  }

  private gradient(id: string, opacity: number, localPaths: BezierPath[], userToLocal: Matrix): Paint | null {
    const element = this.root.querySelector(`[id="${id}"]`);
    if (!element) return null;
    const stopsSource = element.querySelectorAll('stop').length ? element : this.linkedGradient(element);
    const stops: GradientStop[] = Array.from(stopsSource?.querySelectorAll('stop') ?? []).map((stop) => {
      const offsetText = stop.getAttribute('offset') ?? '0';
      const offset = offsetText.endsWith('%') ? parseFloat(offsetText) / 100 : parseFloat(offsetText);
      const color = parseColor(readAttribute(stop, 'stop-color') ?? '#000') ?? [0, 0, 0, 1];
      const stopOpacity = parseFloat(readAttribute(stop, 'stop-opacity') ?? '1');
      return { offset, color: [color[0], color[1], color[2], color[3] * stopOpacity * opacity] };
    });
    if (stops.length === 0) return null;
    const userSpace = element.getAttribute('gradientUnits') === 'userSpaceOnUse';
    const bounds = pathsBounds(localPaths);
    const toLocal = (fx: number, fy: number): [number, number] =>
      userSpace ? applyToPoint(userToLocal, [fx, fy]) : [bounds.minX + fx * (bounds.maxX - bounds.minX), bounds.minY + fy * (bounds.maxY - bounds.minY)];
    const fraction = (name: string, fallback: number) => {
      const raw = element.getAttribute(name);
      if (raw === null) return fallback;
      return raw.endsWith('%') ? parseFloat(raw) / 100 : parseFloat(raw);
    };
    if (element.tagName.toLowerCase() === 'radialgradient') {
      const center = toLocal(fraction('cx', 0.5), fraction('cy', 0.5));
      const r = fraction('r', 0.5);
      const radius = userSpace ? r : r * Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
      return { kind: 'radial', center, radius, stops };
    }
    return { kind: 'linear', start: toLocal(fraction('x1', 0), fraction('y1', 0)), end: toLocal(fraction('x2', 1), fraction('y2', 0)), stops };
  }

  private linkedGradient(element: Element): Element | null {
    const href = element.getAttribute('href') ?? element.getAttribute('xlink:href');
    return href?.startsWith('#') ? this.root.querySelector(`[id="${href.slice(1)}"]`) : null;
  }

  /** Geometría de un elemento en su espacio de usuario (antes de su transform). */
  private elementGeometry(element: Element): { paths: BezierPath[]; primitive?: { geometry: Geometry; center: [number, number] } } | null {
    const tag = element.tagName.toLowerCase();
    switch (tag) {
      case 'path': {
        const paths = parsePathData(element.getAttribute('d') ?? '');
        return paths.length ? { paths } : null;
      }
      case 'rect': {
        const width = num(element, 'width');
        const height = num(element, 'height');
        if (width <= 0 || height <= 0) return null;
        const radius = Math.max(num(element, 'rx', num(element, 'ry')), 0);
        const center: [number, number] = [num(element, 'x') + width / 2, num(element, 'y') + height / 2];
        const geometry: Geometry = { kind: 'rectangle', width, height, cornerRadius: radius };
        return { paths: [], primitive: { geometry, center } };
      }
      case 'circle':
      case 'ellipse': {
        const rx = tag === 'circle' ? num(element, 'r') : num(element, 'rx');
        const ry = tag === 'circle' ? num(element, 'r') : num(element, 'ry');
        if (rx <= 0 || ry <= 0) return null;
        return { paths: [], primitive: { geometry: { kind: 'ellipse', width: rx * 2, height: ry * 2 }, center: [num(element, 'cx'), num(element, 'cy')] } };
      }
      case 'line': {
        const d = `M${num(element, 'x1')} ${num(element, 'y1')} L${num(element, 'x2')} ${num(element, 'y2')}`;
        return { paths: parsePathData(d) };
      }
      case 'polyline':
      case 'polygon': {
        const points = (element.getAttribute('points') ?? '').trim();
        if (!points) return null;
        return { paths: parsePathData(`M${points}${tag === 'polygon' ? 'Z' : ''}`) };
      }
      default:
        return null;
    }
  }

  private shapeFrom(element: Element, style: Style, matrix: Matrix): ShapeNode | null {
    const source = this.elementGeometry(element);
    if (!source) return null;
    const opacity = parseFloat(readAttribute(element, 'opacity') ?? '1');
    const name = element.getAttribute('id') ?? element.tagName.toLowerCase();
    const decomposed = decompose(matrix);
    let shape: ShapeNode;
    let userToLocal: Matrix;

    if (source.primitive && !decomposed.skew) {
      const [cx, cy] = source.primitive.center;
      const d = decompose(multiply(matrix, translation(cx, cy)));
      shape = createShape(source.primitive.geometry, { x: d.x, y: d.y, rotation: d.rotation, scaleX: d.scaleX, scaleY: d.scaleY, opacity }, name);
      userToLocal = translation(-cx, -cy);
    } else {
      const userPaths = source.primitive
        ? geometryToPaths(source.primitive.geometry).map((p) => transformPath(p, translation(...source.primitive!.center)))
        : source.paths;
      // Con skew no hay descomposición posible: se hornea la matriz en los puntos.
      const paths = decomposed.skew ? userPaths.map((p) => transformPath(p, matrix)) : userPaths;
      const bounds = pathsBounds(paths);
      const origin: [number, number] = [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
      if (decomposed.skew) {
        shape = createShape({ kind: 'path', paths }, { x: origin[0], y: origin[1], originX: origin[0], originY: origin[1], opacity }, name);
        userToLocal = matrix;
      } else {
        const [x, y] = applyToPoint(matrix, origin);
        const transform: Partial<Transform> = { x, y, originX: origin[0], originY: origin[1], rotation: decomposed.rotation, scaleX: decomposed.scaleX, scaleY: decomposed.scaleY, opacity };
        shape = createShape({ kind: 'path', paths }, transform, name);
        userToLocal = [...IDENTITY];
      }
    }

    const localPaths = geometryToPaths(shape.geometry);
    const fillPaint = this.resolvePaint(style.fill, style.fillOpacity, localPaths, userToLocal);
    const strokePaint = this.resolvePaint(style.stroke, style.strokeOpacity, localPaths, userToLocal);
    // Solo las pinturas que el SVG declara (un `none` no deja una pintura apagada), el relleno detrás del trazo.
    shape.paints = [];
    if (fillPaint) shape.paints.push({ ...createFillPaint(), paint: fillPaint });
    if (strokePaint) shape.paints.push({ ...createStrokePaint(undefined, style.strokeWidth), paint: strokePaint, cap: style.cap, join: style.join });
    return shape;
  }

  convertChildren(parent: Element, style: Style, bake: Matrix): SceneNode[] {
    const nodes: SceneNode[] = [];
    for (const element of Array.from(parent.children)) {
      const tag = element.tagName.toLowerCase();
      if (tag === 'defs' || tag === 'lineargradient' || tag === 'radialgradient' || tag === 'style' || tag === 'title' || tag === 'desc') continue;
      if (readAttribute(element, 'display') === 'none') continue;
      const own = parseTransform(element.getAttribute('transform'));
      const elementStyle = inheritStyle(element, style);
      if (tag === 'g' || tag === 'svg') {
        const combined = multiply(bake, own);
        const d = decompose(combined);
        const opacity = parseFloat(readAttribute(element, 'opacity') ?? '1');
        let group: GroupNode;
        if (d.skew) {
          group = createGroup(this.convertChildren(element, elementStyle, combined), { opacity }, element.getAttribute('id') ?? 'Group');
        } else {
          group = createGroup(
            this.convertChildren(element, elementStyle, IDENTITY),
            { x: d.x, y: d.y, rotation: d.rotation, scaleX: d.scaleX, scaleY: d.scaleY, opacity },
            element.getAttribute('id') ?? 'Group',
          );
        }
        const sourceId = element.getAttribute('id');
        if (sourceId) this.groupIds.set(group.id, sourceId);
        if (d.skew) this.skewed.add(group.id);
        if (group.children.length) nodes.push(group);
        continue;
      }
      const shape = this.shapeFrom(element, elementStyle, multiply(bake, own));
      if (shape) nodes.push(shape);
    }
    return nodes;
  }
}

export interface SvgImportResult {
  group: GroupNode;
  width: number;
  height: number;
  /** Avisos de la importación (pivotes que no encajan, grupos con transform). */
  warnings: string[];
}

/** Pone el origen de cada grupo con pivote en su pivote sin mover la pieza. Devuelve los ids de SVG que se aplicaron y los avisos. */
function applyPivots(nodes: SceneNode[], pivots: Record<string, Vec2>, converter: SvgConverter, applied = new Set<string>(), warnings: string[] = []) {
  for (const node of nodes) {
    if (node.type !== 'group') continue;
    const sourceId = converter.groupIds.get(node.id);
    const pivot = sourceId ? pivots[sourceId] : undefined;
    if (sourceId && pivot) {
      applied.add(sourceId);
      if (converter.skewed.has(node.id)) warnings.push(`${sourceId}: el grupo lleva un transform con inclinación (skew) y el importador lo hornea en sus formas; su pivote no se aplica`);
      else setOriginKeepingPosition(node.transform, pivot);
    }
    applyPivots(node.children, pivots, converter, applied, warnings);
  }
  return { applied, warnings };
}

/**
 * Convierte un SVG en un grupo listo para insertar. El grupo queda con su
 * origen en el centro del viewBox para poder animarlo sin tocar nada. Los grupos con pivote (`readPivots`) quedan con
 * el origen en él, sin moverse.
 */
export function importSvg(text: string, name = 'SVG', sidecarPivots?: Record<string, unknown>): SvgImportResult {
  const parsed = new DOMParser().parseFromString(text, 'image/svg+xml');
  const svg = parsed.querySelector('svg');
  if (!svg || parsed.querySelector('parsererror')) throw new Error('El archivo no es un SVG válido');
  const viewBox = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).filter(Boolean).map(Number);
  const width = viewBox.length === 4 ? viewBox[2] : num(svg, 'width', 100);
  const height = viewBox.length === 4 ? viewBox[3] : num(svg, 'height', 100);
  const offset: [number, number] = viewBox.length === 4 ? [viewBox[0], viewBox[1]] : [0, 0];
  const style = inheritStyle(svg, DEFAULT_STYLE);
  const converter = new SvgConverter(svg);
  const children = converter.convertChildren(svg, style, IDENTITY);
  if (children.length === 0) throw new Error('No se ha encontrado ninguna forma compatible (path, rect, circle, ellipse, polygon)');
  const center: [number, number] = [offset[0] + width / 2, offset[1] + height / 2];
  const group = createGroup(children, { x: center[0], y: center[1], originX: center[0], originY: center[1] }, name);
  const read = readPivots(parsed, sidecarPivots);
  const { applied, warnings } = applyPivots(group.children, read.pivots, converter);
  for (const id of Object.keys(read.pivots)) {
    if (!applied.has(id) && !read.warnings.some((w) => w.startsWith(`${id}:`))) warnings.push(`${id}: el pivote no se aplicó porque el grupo no tiene formas que importar (vacío u oculto)`);
  }
  return { group, width, height, warnings: [...read.warnings, ...warnings] };
}
