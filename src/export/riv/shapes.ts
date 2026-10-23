// Formas del documento -> componentes del .riv: Shape con sus trazados, Fill, Stroke,
// degradados y Trim Path. Lo que dibuja cada clase está en rive-runtime
// (src/shapes/*.cpp); aquí solo se deshacen las diferencias con el modelo de animador.
import { packWeights } from '../../geometry/skinning';
import { trimEffectOf } from '../../model/paints';
import type { Artboard, BezierPath, BoneWeight, Paint, Rgba, ShapeNode, TrimPath, Vec2 } from '../../model/types';
import { isTangentChannel, parseVertexProperty } from '../../model/vertexTracks';
import { rgbaToArgb } from './binary';
import type { NodeSlots, RivContext } from './context';
import { rivObject } from './file';

/** rive::StrokeCap, rive::StrokeJoin y rive::TrimPathMode. */
const STROKE_CAP = { butt: 0, round: 1, square: 2 } as const;
const STROKE_JOIN = { miter: 0, round: 1, bevel: 2 } as const;
const TRIM_MODE = { sequential: 1, synced: 2 } as const;

/** rive::DrawableFlag::Hidden. */
export const DRAWABLE_HIDDEN = 1;

/** Tolerancia para decir que una tangente es cero (vértice recto). */
const STRAIGHT_EPSILON = 1e-6;

export interface TransformFields {
  name: string;
  parentId: number;
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  opacity: number;
}

export interface ShapeOptions {
  /** El nodo o un antepasado está oculto. */
  hidden: boolean;
  /** Efectos Trim de la forma que alguna animación mueve («pintura:efecto»): se exportan aunque no recorten en diseño. */
  trimAnimated: ReadonlySet<string>;
}

const isIdentityTrim = (trim: TrimPath) => trim.start === 0 && trim.end === 1 && trim.offset === 0;

export function addShape(ctx: RivContext, node: ShapeNode, transform: TransformFields, options: ShapeOptions): void {
  const { originX, originY } = node.transform;
  const shape = ctx.add(rivObject('Shape', { ...transform, drawableFlags: options.hidden ? DRAWABLE_HIDDEN : undefined }));
  const slots: NodeSlots = { transform: shape };
  ctx.slots.set(node.id, slots);
  addGeometry(ctx, node, shape);

  // El origen de la forma no existe en Rive: los trazados se desplazan y los degradados con ellos.
  const shift = (point: Vec2): Vec2 => [point[0] - originX, point[1] - originY];
  addPaints(ctx, node, shape, slots, shift, options.trimAnimated);
  if (options.trimAnimated.size > 0 && (slots.effects?.size ?? 0) === 0) ctx.warn(`${node.name}: el Trim Path se anima, pero la forma no tiene relleno ni trazo activos; no se exporta`);
}

/**
 * Un Fill o Stroke por pintura, en el orden del modelo (Rive pinta encima lo último del archivo, como animador), con
 * isVisible = activa. Cada pintura activa (y cada Fill, también apagado) lleva su Trim Path si lo tiene no identidad o animado. Lo hace también el estilo
 * de un texto. Solo se exporta el primer efecto Trim de cada pintura; Dash y los demás efectos llegan con la fase E.
 */
export function addPaints(ctx: RivContext, node: ShapeNode, parentId: number, slots: NodeSlots, shift: (point: Vec2) => Vec2, trimAnimated: ReadonlySet<string>): void {
  const paints = (slots.paints ??= new Map());
  const effects = (slots.effects ??= new Map());
  for (const paint of node.paints) {
    const visible = paint.enabled && (paint.kind === 'fill' || paint.width > 0);
    const object =
      paint.kind === 'fill'
        ? ctx.add(rivObject('Fill', { parentId, isVisible: paint.enabled }))
        : ctx.add(rivObject('Stroke', { parentId, isVisible: visible, thickness: paint.width, cap: STROKE_CAP[paint.cap], join: STROKE_JOIN[paint.join] }));
    // El TrimPath de un Fill apagado se escribe igual: el runtime lo usa al recortar (rive-flujo 5.14 punto 4).
    const writesTrim = visible || paint.kind === 'fill';
    paints.set(paint.id, { object, color: addPaint(ctx, object, paint.paint, shift), visible, writesTrim });
    const trim = trimEffectOf(paint);
    const key = trim ? `${paint.id}:${trim.id}` : '';
    if (trim && writesTrim && (trimAnimated.has(key) || !isIdentityTrim(trim))) effects.set(key, addTrim(ctx, object, trim));
    if (paint.effects.some((effect) => effect !== trim)) ctx.warn(`${node.name}: ${paint.name} lleva más efectos de los que se exportan todavía (solo el primer Trim Path); el resto se omite`);
  }
}

function addGeometry(ctx: RivContext, node: ShapeNode, shape: number): void {
  const { geometry } = node;
  const at = { parentId: shape, x: -node.transform.originX, y: -node.transform.originY };
  switch (geometry.kind) {
    case 'rectangle': {
      const { width, height, cornerRadius } = geometry;
      // ParametricPath se dibuja alrededor de (x, y) según su origen (0.5 = centrado), igual que animador.
      ctx.add(
        rivObject('Rectangle', {
          ...at,
          width,
          height,
          originX: 0.5,
          originY: 0.5,
          linkCornerRadius: true,
          cornerRadiusTL: cornerRadius,
          cornerRadiusTR: cornerRadius,
          cornerRadiusBL: cornerRadius,
          cornerRadiusBR: cornerRadius,
        }),
      );
      return;
    }
    case 'ellipse':
      ctx.add(rivObject('Ellipse', { ...at, width: geometry.width, height: geometry.height, originX: 0.5, originY: 0.5 }));
      return;
    case 'polygon': {
      const size = geometry.radius * 2;
      ctx.add(rivObject('Polygon', { ...at, width: size, height: size, originX: 0.5, originY: 0.5, points: Math.max(3, Math.floor(geometry.points)), cornerRadius: Math.max(0, geometry.cornerRadius ?? 0) }));
      return;
    }
    case 'star': {
      const size = geometry.outerRadius * 2;
      // En Rive el radio interior es una proporción del exterior.
      const innerRadius = geometry.outerRadius > 0 ? geometry.innerRadius / geometry.outerRadius : 0.5;
      ctx.add(rivObject('Star', { ...at, width: size, height: size, originX: 0.5, originY: 0.5, points: Math.max(3, Math.floor(geometry.points)), innerRadius, cornerRadius: Math.max(0, geometry.cornerRadius ?? 0) }));
      return;
    }
    case 'path':
      geometry.paths.forEach((path, pathIndex) => addPointsPath(ctx, path, at, node, pathIndex));
      return;
    case 'text':
      throw new Error('El texto no es una forma de trazados');
  }
}

/** Trazado de la pluma. Un vértice sin tangentes es recto; con ellas, cúbico con rotación y distancia por lado. */
function addPointsPath(ctx: RivContext, path: BezierPath, at: { parentId: number; x: number; y: number }, node: ShapeNode, pathIndex: number): void {
  const pathId = ctx.add(rivObject('PointsPath', { ...at, isClosed: path.closed }));
  const slots = ctx.slots.get(node.id)!;
  const vertexSlots = (slots.vertices ??= new Map());
  const tangentKeyed = verticesWithTangentKeys(ctx.artboard, node.id, pathIndex);
  const { skin } = node;
  if (skin) {
    // Skin::onAddedDirty lee la matriz de mundo del trazado al hacer el Bind; los Tendon (uno por hueso) se añaden al final.
    const [xx, xy, yx, yy, tx, ty] = skin.bind;
    const skinId = ctx.add(rivObject('Skin', { parentId: pathId, xx, xy, yx, yy, tx, ty }));
    ctx.skins.push({ skin: skinId, tendons: skin.tendons });
  }
  /** Cada vértice enlazado lleva un Weight (recto) o un CubicWeight (cúbico) con los mismos pesos para el vértice y sus dos puntos de control. */
  const weightsOf = (i: number): BoneWeight[] | undefined => (skin ? skin.weights[pathIndex]?.[i] : undefined);
  path.vertices.forEach(([x, y], i) => {
    const [inX, inY] = path.inTangents[i];
    const [outX, outY] = path.outTangents[i];
    // Un vértice con las asas animadas es cúbico aunque en diseño no tenga asas: StraightVertex no tiene dónde guardarlas.
    if (!tangentKeyed.has(i) && Math.hypot(inX, inY) < STRAIGHT_EPSILON && Math.hypot(outX, outY) < STRAIGHT_EPSILON) {
      // El radio de esquina es nativo de Rive (StraightVertex.radius); un extremo de un trazado abierto no se redondea.
      const interior = path.closed || (i > 0 && i < path.vertices.length - 1);
      const radius = interior && path.vertices.length >= 3 ? Math.max(0, path.radii?.[i] ?? 0) : 0;
      const vertex = ctx.add(rivObject('StraightVertex', { parentId: pathId, x, y, radius: radius > 0 ? radius : undefined }));
      vertexSlots.set(`${pathIndex}:${i}`, { object: vertex, cubic: false });
      const weights = weightsOf(i);
      if (weights) ctx.add(rivObject('Weight', { parentId: vertex, ...packWeights(weights) }));
      return;
    }
    const vertex = ctx.add(
      rivObject('CubicDetachedVertex', {
        parentId: pathId,
        x,
        y,
        inRotation: Math.atan2(inY, inX),
        inDistance: Math.hypot(inX, inY),
        outRotation: Math.atan2(outY, outX),
        outDistance: Math.hypot(outX, outY),
      }),
    );
    vertexSlots.set(`${pathIndex}:${i}`, { object: vertex, cubic: true });
    const weights = weightsOf(i);
    if (weights) {
      const packed = packWeights(weights);
      ctx.add(rivObject('CubicWeight', { parentId: vertex, ...packed, inValues: packed.values, inIndices: packed.indices, outValues: packed.values, outIndices: packed.indices }));
    }
  });
}

/** Vértices de un trazado cuyas asas anima alguna animación (con keys): hay que escribirlos como cúbicos. */
function verticesWithTangentKeys(artboard: Artboard, nodeId: string, pathIndex: number): Set<number> {
  const keyed = new Set<number>();
  for (const animation of artboard.animations) {
    for (const track of animation.tracks) {
      const vertex = track.nodeId === nodeId && track.keyframes.length > 0 ? parseVertexProperty(track.property) : null;
      if (vertex && vertex.path === pathIndex && isTangentChannel(vertex.channel)) keyed.add(vertex.index);
    }
  }
  return keyed;
}

/** Pinta el relleno o el trazo con su color o degradado; devuelve el SolidColor si es de color sólido. */
function addPaint(ctx: RivContext, parentId: number, paint: Paint, shift: (point: Vec2) => Vec2): number | undefined {
  if (paint.kind === 'solid') return ctx.add(rivObject('SolidColor', { parentId, colorValue: rgbaToArgb(paint.color) }));
  let gradient: number;
  if (paint.kind === 'linear') {
    const [startX, startY] = shift(paint.start);
    const [endX, endY] = shift(paint.end);
    gradient = ctx.add(rivObject('LinearGradient', { parentId, startX, startY, endX, endY }));
  } else {
    // El radial de Rive se define por el centro y un punto de su borde.
    const [startX, startY] = shift(paint.center);
    gradient = ctx.add(rivObject('RadialGradient', { parentId, startX, startY, endX: startX + paint.radius, endY: startY }));
  }
  const transparent: { offset: number; color: Rgba } = { offset: 0, color: [0, 0, 0, 0] };
  for (const stop of paint.stops.length ? paint.stops : [transparent]) {
    ctx.add(rivObject('GradientStop', { parentId: gradient, colorValue: rgbaToArgb(stop.color), position: Math.min(1, Math.max(0, stop.offset)) }));
  }
  return undefined;
}

function addTrim(ctx: RivContext, parentId: number, trim: TrimPath): number {
  // El motor recorta start y end a 0..1; Rive no, así que se recortan aquí.
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  return ctx.add(rivObject('TrimPath', { parentId, start: clamp(trim.start), end: clamp(trim.end), offset: trim.offset, modeValue: TRIM_MODE[trim.mode] }));
}
