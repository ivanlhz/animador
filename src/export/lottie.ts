// Exportador a Lottie (bodymovin). Todo el artboard va en una sola capa de
// formas con grupos anidados: así la opacidad de los grupos se hereda igual que
// en el motor propio (los null layers de Lottie no propagan opacidad).
import { easeProgress, reverseInterpolation } from '../engine/easing';
import { resolveArtboard } from '../engine/evaluate';
import { applyToPoint, decompose, multiply, rotationDeg, scaling, translation } from '../geometry/matrix';
import { assertImagesExportable } from './imageCheck';
import { IMAGE_MIME } from '../importers/imageFile';
import { worldMatrixOf } from '../render/scene';
import { findNode, isContainer, locateNode, walkNodes } from '../model/tree';
import { applyClips, clipLookup, clipWarnings, NO_CLIPS, type ClipLayerFactory, type ClipLookup } from './lottieClips';
import { cyclicConstraintIds, hasConstraints } from '../geometry/constraints';
import { LISTENER_EVENT_LABELS } from '../ui/labels';
import { BAKE_TOLERANCE, elasticBakeError, elasticBreakpoints } from './elasticBake';
import { visibleBackground } from '../model/background';
import { firstFill, paintProperty, parsePaintProperty, shapeTrimProperty, shapeTrimSource, type TrimChannel } from '../model/paints';
import { readProperty } from '../model/properties';
import { textPaths } from '../text/layout';
import { geometryToPaths, roundCorners } from '../geometry/shapes';
import { isVertexProperty } from '../model/vertexTracks';
import { animatedPathItems, bakedShapeSegments } from './lottieShape';
import type {
  AnimatableProperty,
  Animation,
  Artboard,
  BezierPath,
  Clip,
  GradientPaint,
  ContainerNode,
  ImageAsset,
  ImageNode,
  Interpolation,
  KeyframeValue,
  Paint,
  Rgba,
  SceneNode,
  ShapeNode,
  StrokeCap,
  StrokeJoin,
  Track,
  Vec2,
} from '../model/types';
import type {
  LottieAnimation,
  LottieGradient,
  LottieImageAsset,
  LottieLayer,
  LottiePrecompAsset,
  LottieKeyframe,
  LottieProperty,
  LottieShapeItem,
  LottieShapeLayer,
  LottieTransformItem,
} from './lottieTypes';

/** Keyframe intermedio: valor vectorial y una interpolación por dimensión. */
interface ChannelKey {
  frame: number;
  value: number[];
  interpolations: Interpolation[];
}

interface ExportTimeline {
  /** Duración original en frames. */
  duration: number;
  /** Ping-Pong se exporta horneando la vuelta: el Lottie dura el doble. */
  pingPong: boolean;
}

const LINEAR: Interpolation = { type: 'linear' };

function staticProperty(value: number[], scalar: boolean): LottieProperty {
  return { a: 0, k: scalar ? value[0] : value };
}

const roundHandle = (value: number) => Math.round(value * 10000) / 10000;

function easingHandles(interpolations: Interpolation[]): Pick<LottieKeyframe, 'o' | 'i'> {
  const out = { x: [] as number[], y: [] as number[] };
  const inn = { x: [] as number[], y: [] as number[] };
  for (const interpolation of interpolations) {
    if (interpolation.type === 'cubic') {
      out.x.push(roundHandle(interpolation.x1));
      out.y.push(roundHandle(interpolation.y1));
      inn.x.push(roundHandle(interpolation.x2));
      inn.y.push(roundHandle(interpolation.y2));
    } else {
      out.x.push(0);
      out.y.push(0);
      inn.x.push(1);
      inn.y.push(1);
    }
  }
  return { o: out, i: inn };
}

function animatedProperty(keys: ChannelKey[], scalar: boolean): LottieProperty {
  if (keys.length === 0) return staticProperty([0], scalar);
  if (keys.length === 1) return staticProperty(keys[0].value, scalar);
  const k: LottieKeyframe[] = keys.map((key, index) => {
    const frame: LottieKeyframe = { t: key.frame, s: key.value };
    if (index === keys.length - 1) return frame;
    if (key.interpolations.every((i) => i.type === 'hold')) return { ...frame, h: 1 };
    return { ...frame, ...easingHandles(key.interpolations) };
  });
  return { a: 1, k };
}

/** Duración de un Hold invertido antes de saltar (frames). Invisible a cualquier fps real. */
const HOLD_EPSILON = 0.001;

const isHold = (key: ChannelKey) => key.interpolations.every((i) => i.type === 'hold');

/**
 * Añade la vuelta de Ping-Pong reflejando las keys respecto al final.
 * Un Hold invertido mantiene el valor de su key de origen: se expresa con una
 * key extra justo después del salto.
 */
function mirrorKeys(keys: ChannelKey[], duration: number): ChannelKey[] {
  const result: ChannelKey[] = [];
  const push = (key: ChannelKey) => {
    const previous = result[result.length - 1];
    if (previous && Math.abs(previous.frame - key.frame) < 1e-9) result[result.length - 1] = key;
    else result.push(key);
  };
  const mirror = (frame: number) => 2 * duration - frame;
  const constant = (key: ChannelKey) => key.interpolations.map(() => LINEAR);

  keys.forEach((key, index) => push(index === keys.length - 1 ? { ...key, interpolations: constant(key) } : key));
  for (let index = keys.length - 2; index >= 0; index--) {
    const from = keys[index + 1];
    const to = keys[index];
    const frame = mirror(from.frame);
    if (isHold(to)) {
      push({ frame, value: from.value, interpolations: to.interpolations });
      push({ frame: frame + HOLD_EPSILON, value: to.value, interpolations: to.interpolations });
    } else {
      push({ frame, value: from.value, interpolations: to.interpolations.map(reverseInterpolation) });
    }
  }
  push({ frame: mirror(keys[0].frame), value: keys[0].value, interpolations: constant(keys[0]) });
  return result;
}

/**
 * Lottie no tiene Elastic: cada tramo Elastic pasa a keys intermedias lineales (ver elasticBake.ts).
 * Las dos dimensiones de un par comparten Elastic (canPair lo exige), así que valen los mismos puntos.
 */
/** Frames antes de la key final donde termina la curva horneada (imperceptible a cualquier fps). */
const JUMP_FRAMES = 0.001;

function bakeElastic(keys: ChannelKey[]): ChannelKey[] {
  const result: ChannelKey[] = [];
  keys.forEach((key, index) => {
    const elastic = key.interpolations.find((i): i is Extract<Interpolation, { type: 'elastic' }> => i.type === 'elastic');
    const next = keys[index + 1];
    if (!elastic || !next) {
      result.push(key);
      return;
    }
    const points = elasticBreakpoints(elastic);
    const ease = easeProgress.bind(null, elastic);
    // El Elastic llega a 1 ± 2^-10 · amplitud y salta al valor de la key al alcanzarla: el último punto
    // se pone justo antes de la key para que Lottie haga el mismo salto.
    points.forEach((progress, i) => {
      const last = i === points.length - 1;
      const eased = ease(progress);
      if (last && Math.abs(eased - 1) < 1e-6) return;
      result.push({
        frame: last ? next.frame - JUMP_FRAMES : key.frame + (next.frame - key.frame) * progress,
        value: key.value.map((v, d) => v + (next.value[d] - v) * eased),
        interpolations: key.interpolations.map(() => LINEAR),
      });
    });
  });
  return result;
}

function finalizeKeys(rawKeys: ChannelKey[], timeline: ExportTimeline): ChannelKey[] {
  const keys = bakeElastic(rawKeys);
  return timeline.pingPong && keys.length >= 2 ? mirrorKeys(keys, timeline.duration) : keys;
}

function trackKeys(track: Track, map: (value: KeyframeValue) => number[]): ChannelKey[] {
  return track.keyframes.map((key) => {
    const value = map(key.value);
    return { frame: key.frame, value, interpolations: value.map(() => key.interpolation) };
  });
}

class PropertyBuilder {
  private readonly tracks = new Map<AnimatableProperty, Track>();

  constructor(
    private readonly node: SceneNode,
    animation: Animation | null,
    readonly timeline: ExportTimeline,
  ) {
    for (const track of animation?.tracks ?? []) {
      if (track.nodeId === node.id && track.keyframes.length > 0) this.tracks.set(track.property, track);
    }
  }

  /** Propiedad de una sola pista con su conversión de unidades. */
  single(property: AnimatableProperty, map: (value: KeyframeValue) => number[], scalar: boolean): LottieProperty {
    const track = this.tracks.get(property);
    if (!track) return staticProperty(map(readProperty(this.node, property)), scalar);
    return animatedProperty(finalizeKeys(trackKeys(track, map), this.timeline), scalar);
  }

  /**
   * Dos pistas escalares caben en una propiedad 2D de Lottie si comparten frames
   * y Hold (Lottie admite easing por dimensión, pero no Hold por dimensión).
   */
  canPair(first: AnimatableProperty, second: AnimatableProperty): boolean {
    const a = this.tracks.get(first);
    const b = this.tracks.get(second);
    if (!a || !b) return true;
    return (
      a.keyframes.length === b.keyframes.length &&
      a.keyframes.every(
        (key, i) =>
          key.frame === b.keyframes[i].frame &&
          (key.interpolation.type === 'hold') === (b.keyframes[i].interpolation.type === 'hold') &&
          // Un Elastic se hornea en keys propias: las dos dimensiones solo comparten propiedad si es la misma curva.
          (key.interpolation.type === 'elastic' || b.keyframes[i].interpolation.type === 'elastic'
            ? JSON.stringify(key.interpolation) === JSON.stringify(b.keyframes[i].interpolation)
            : true),
      )
    );
  }

  /** Combina dos pistas escalares compatibles (ver canPair) en una propiedad 2D. */
  pair(first: AnimatableProperty, second: AnimatableProperty, map: (value: number) => number): LottieProperty {
    const a = this.tracks.get(first);
    const b = this.tracks.get(second);
    const base = [map(readProperty(this.node, first) as number), map(readProperty(this.node, second) as number)];
    if (!a && !b) return staticProperty(base, false);
    let keys: ChannelKey[];
    if (a && b) {
      keys = a.keyframes.map((key, i) => ({
        frame: key.frame,
        value: [map(key.value as number), map(b.keyframes[i].value as number)],
        interpolations: [key.interpolation, b.keyframes[i].interpolation],
      }));
    } else {
      const only = (a ?? b)!;
      keys = only.keyframes.map((key) => ({
        frame: key.frame,
        value: a ? [map(key.value as number), base[1]] : [base[0], map(key.value as number)],
        interpolations: [key.interpolation, key.interpolation],
      }));
    }
    return animatedProperty(finalizeKeys(keys, this.timeline), false);
  }

  /** Una pista escalar como una dimensión de una propiedad 2D; la otra queda fija. */
  axis(property: AnimatableProperty, index: 0 | 1, fixed: number, map: (value: number) => number): LottieProperty {
    return this.single(property, (value) => (index === 0 ? [map(value as number), fixed] : [fixed, map(value as number)]), false);
  }

  /** Color (rgb) y opacidad (alfa × 100) a partir de una pista de color. */
  color(property: AnimatableProperty): { c: LottieProperty; o: LottieProperty } {
    return {
      c: this.single(property, (value) => [...(value as Rgba).slice(0, 3), 1], false),
      o: this.single(property, (value) => [(value as Rgba)[3] * 100], true),
    };
  }

  /** Pistas de vértices del nodo (con keys). */
  vertexTracks(): Track[] {
    return [...this.tracks.values()].filter((track) => isVertexProperty(track.property));
  }

  has(property: AnimatableProperty): boolean {
    return this.tracks.has(property);
  }
}

const number = (scale = 1) => (value: KeyframeValue) => [(value as number) * scale];
const percent = (value: number) => value * 100;
const identity = (value: number) => value;

function transformItem(parts: Partial<Omit<LottieTransformItem, 'ty' | 'nm'>>): LottieTransformItem {
  return {
    ty: 'tr',
    p: staticProperty([0, 0], false),
    a: staticProperty([0, 0], false),
    s: staticProperty([100, 100], false),
    r: staticProperty([0], true),
    o: staticProperty([100], true),
    sk: staticProperty([0], true),
    sa: staticProperty([0], true),
    nm: 'Transform',
    ...parts,
  };
}

/**
 * Transformaciones de fuera adentro. Normalmente una sola; si x/y o scaleX/scaleY
 * tienen keys incompatibles se separan en grupos anidados, que componen igual:
 * T(x,0)·T(0,y)·R·S(sx,1)·S(1,sy)·T(-origen).
 * No se usa p.s ("separate dimensions"): lottie-web revienta con él en grupos.
 */
function transformChain(node: SceneNode, props: PropertyBuilder): LottieTransformItem[] {
  const opacity = props.single('opacity', number(100), true);
  const rotation = props.single('rotation', number(), true);
  const anchor = staticProperty([node.transform.originX, node.transform.originY], false);
  const positions = props.canPair('x', 'y')
    ? [props.pair('x', 'y', identity)]
    : [props.axis('x', 0, 0, identity), props.axis('y', 1, 0, identity)];
  const scales = props.canPair('scaleX', 'scaleY')
    ? [props.pair('scaleX', 'scaleY', percent)]
    : [props.axis('scaleX', 0, 100, percent), props.axis('scaleY', 1, 100, percent)];

  const chain: LottieTransformItem[] = [
    ...positions.slice(0, -1).map((p) => transformItem({ p })),
    transformItem({ p: positions[positions.length - 1], r: rotation, s: scales[0] }),
    ...scales.slice(1).map((s) => transformItem({ s })),
  ];
  chain[0].o = opacity;
  chain[chain.length - 1].a = anchor;
  return chain;
}

/** round: decimales de las coordenadas (los contornos de un texto llevan muchos puntos y no necesitan más de 3). */
function pathItems(paths: BezierPath[], round?: number): LottieShapeItem[] {
  const factor = round === undefined ? 0 : 10 ** round;
  const point = ([x, y]: Vec2) => (factor ? [Math.round(x * factor) / factor, Math.round(y * factor) / factor] : [x, y]);
  return paths.map((path, index) => ({
    ty: 'sh' as const,
    nm: `Path ${index + 1}`,
    d: 1 as const,
    ks: {
      a: 0 as const,
      k: {
        i: path.inTangents.map(point),
        o: path.outTangents.map(point),
        v: path.vertices.map(point),
        c: path.closed,
      },
    },
  }));
}

function geometryItems(shape: ShapeNode, props: PropertyBuilder): LottieShapeItem[] {
  const g = shape.geometry;
  const center = staticProperty([0, 0], false);
  switch (g.kind) {
    case 'rectangle':
      // El 'rc' de lottie-web empieza en la esquina superior derecha y Rectangle de Rive en la superior izquierda: se hornea el trazado para que Trim Path recorte lo mismo.
      return pathItems(geometryToPaths(g));
    case 'ellipse':
      return [{ ty: 'el', nm: 'Ellipse', d: 1, p: center, s: staticProperty([g.width, g.height], false) }];
    case 'polygon':
      // Con esquinas redondeadas el trazado se hornea: ni el 'sr' ni el modificador 'rd' de lottie-web redondean como Rive (ver lottie.verify.test.ts).
      if ((g.cornerRadius ?? 0) > 0) return pathItems(geometryToPaths(g));
      return [
        {
          ty: 'sr',
          nm: 'Polygon',
          d: 1,
          sy: 2,
          pt: staticProperty([g.points], true),
          p: center,
          r: staticProperty([0], true),
          or: staticProperty([g.radius], true),
          os: staticProperty([0], true),
        },
      ];
    case 'star':
      if ((g.cornerRadius ?? 0) > 0) return pathItems(geometryToPaths(g));
      return [
        {
          ty: 'sr',
          nm: 'Star',
          d: 1,
          sy: 1,
          pt: staticProperty([g.points], true),
          p: center,
          r: staticProperty([0], true),
          or: staticProperty([g.outerRadius], true),
          os: staticProperty([0], true),
          ir: staticProperty([g.innerRadius], true),
          is: staticProperty([0], true),
        },
      ];
    case 'path': {
      // Los radios por vértice se hornean en la geometría; los vértices animados pasan a keys del shape (lottieShape.ts).
      const vertexTracks = props.vertexTracks();
      return vertexTracks.length > 0 ? animatedPathItems(shape, g, vertexTracks, props.timeline) : pathItems(g.paths.map(roundCorners));
    }
    case 'text':
      // Lottie tiene capas de texto, pero dependen de las fuentes del dispositivo: se exportan los contornos.
      return pathItems(textPaths(g), 3);
  }
}

function gradientData(paint: GradientPaint): { t: 1 | 2; s: LottieProperty; e: LottieProperty; g: LottieGradient } {
  const stops = [...paint.stops].sort((a, b) => a.offset - b.offset);
  const colors = stops.flatMap((stop) => [stop.offset, stop.color[0], stop.color[1], stop.color[2]]);
  const needsAlpha = stops.some((stop) => stop.color[3] < 1);
  const alphas = needsAlpha ? stops.flatMap((stop) => [stop.offset, stop.color[3]]) : [];
  const g: LottieGradient = { p: stops.length, k: { a: 0, k: [...colors, ...alphas] } };
  if (paint.kind === 'linear') {
    return { t: 1, s: staticProperty(paint.start, false), e: staticProperty(paint.end, false), g };
  }
  return {
    t: 2,
    s: staticProperty(paint.center, false),
    e: staticProperty([paint.center[0] + paint.radius, paint.center[1]], false),
    g,
  };
}

const CAPS: Record<StrokeCap, 1 | 2 | 3> = { butt: 1, round: 2, square: 3 };
const JOINS: Record<StrokeJoin, 1 | 2 | 3> = { miter: 1, round: 2, bevel: 3 };

function paintIsGradient(paint: Paint): paint is GradientPaint {
  return paint.kind !== 'solid';
}

function shapeContent(shape: ShapeNode, props: PropertyBuilder): LottieShapeItem[] {
  const items: LottieShapeItem[] = geometryItems(shape, props);
  // Un solo Trim Path para toda la forma (el de la primera pintura que lo tiene) hasta la fase F.
  const trimSource = shapeTrimSource(shape);
  if (trimSource) {
    const { trim } = trimSource;
    const channel = (name: TrimChannel) => shapeTrimProperty(shape, name)!;
    const trimmed = props.has(channel('trimStart')) || props.has(channel('trimEnd')) || props.has(channel('trimOffset')) || trim.start !== 0 || trim.end !== 1 || trim.offset !== 0;
    if (trimmed) {
      items.push({
        ty: 'tm',
        nm: 'Trim Path',
        s: props.single(channel('trimStart'), number(100), true),
        e: props.single(channel('trimEnd'), number(100), true),
        o: props.single(channel('trimOffset'), number(360), true),
        m: trim.mode === 'synced' ? 1 : 2,
      });
    }
  }
  // En Lottie el primer elemento queda delante; en el modelo la última pintura queda delante.
  const seen = { fill: 0, stroke: 0 };
  for (const paint of shape.paints) seen[paint.kind]++;
  for (const paint of [...shape.paints].reverse()) {
    const ordinal = seen[paint.kind]--;
    const ln = `${shape.id}-${paint.kind}${ordinal > 1 ? `-${ordinal}` : ''}`;
    if (!paint.enabled) continue;
    if (paint.kind === 'stroke') {
      if (paint.width <= 0) continue;
      const common = { w: staticProperty([paint.width], true), lc: CAPS[paint.cap], lj: JOINS[paint.join], ml: 4, bm: 0 as const };
      if (paintIsGradient(paint.paint)) {
        items.push({ ty: 'gs', nm: 'Stroke', ln, o: staticProperty([100], true), ...common, ...gradientData(paint.paint) });
      } else {
        items.push({ ty: 'st', nm: 'Stroke', ln, ...props.color(paintProperty(paint.id, 'color')), ...common });
      }
    } else if (paintIsGradient(paint.paint)) {
      items.push({ ty: 'gf', nm: 'Fill', ln, o: staticProperty([100], true), r: 1, bm: 0, ...gradientData(paint.paint) });
    } else {
      items.push({ ty: 'fl', nm: 'Fill', ln, ...props.color(paintProperty(paint.id, 'color')), r: 1, bm: 0 });
    }
  }
  return items;
}

/** Envuelve el contenido de un nodo con su cadena de transformaciones. ln (el id del DOM) solo va en el primer envoltorio. */
function wrapWithTransform(node: SceneNode, props: PropertyBuilder, content: LottieShapeItem[], withId = true): LottieShapeItem {
  const chain = transformChain(node, props);
  // ln se convierte en id del <g> en lottie-web: lo usan los tests de verificación.
  let group: LottieShapeItem = { ty: 'gr', nm: node.name, ...(withId ? { ln: node.id } : {}), it: [...content, chain[chain.length - 1]], np: content.length, cix: 2, bm: 0 };
  for (let index = chain.length - 2; index >= 0; index--) {
    group = { ty: 'gr', nm: `${node.name} (transform)`, it: [group, chain[index]], np: 1, cix: 2, bm: 0 };
  }
  return group;
}

function nodeToGroup(node: SceneNode, animation: Animation | null, timeline: ExportTimeline): LottieShapeItem | null {
  if (!node.visible || node.type === 'image') return null;
  const props = new PropertyBuilder(node, animation, timeline);
  const content =
    isContainer(node)
      ? // En Lottie el primer elemento se pinta encima: se invierte el orden de pintado.
        [...node.children].reverse().flatMap((child) => nodeToGroup(child, animation, timeline) ?? [])
      : shapeContent(node, props);
  return wrapWithTransform(node, props, content);
}

// ---- Imágenes ----
// En Lottie una imagen es una capa propia (ty 2), no un elemento de una capa de formas. Para conservar el
// orden de pintado, el árbol se parte en tramos: los de formas (que siguen en una sola capa de formas con
// grupos anidados, como antes) y las imágenes. Un grupo con imágenes dentro se reparte entre varias capas:
// cada tramo de formas lleva su propia copia de la transformación del grupo, y la imagen, que no puede
// colgar de un grupo de formas, lleva la transformación de mundo ya compuesta.

type Segment =
  | { kind: 'shapes'; items: LottieShapeItem[] }
  | { kind: 'image'; node: ImageNode; ancestors: ContainerNode[] }
  /** Un nodo con recortes (F79): va en capas propias con su matte; ancestors son sus grupos, que se repiten alrededor. */
  | { kind: 'clipped'; node: SceneNode; ancestors: ContainerNode[]; clips: Clip[] };

const containsImage = (node: SceneNode): boolean => node.type === 'image' || (isContainer(node) && node.children.some(containsImage));

function mergeShapeSegments(segments: Segment[]): Segment[] {
  const merged: Segment[] = [];
  for (const segment of segments) {
    const last = merged[merged.length - 1];
    if (segment.kind === 'shapes' && last?.kind === 'shapes') merged[merged.length - 1] = { kind: 'shapes', items: [...last.items, ...segment.items] };
    else merged.push(segment);
  }
  return merged;
}

/** Tramos de un nodo, de arriba abajo. Sin imágenes dentro es el mismo grupo de formas de siempre. */
function nodeToSegments(node: SceneNode, ancestors: ContainerNode[], animation: Animation | null, timeline: ExportTimeline, clips: ClipLookup = NO_CLIPS, skipOwnClips = false): Segment[] {
  if (!node.visible) return [];
  const own = skipOwnClips ? [] : clips.of(node);
  if (own.length > 0) return [{ kind: 'clipped', node, ancestors, clips: own }];
  if (node.type === 'image') return [{ kind: 'image', node, ancestors }];
  if (isContainer(node) && (containsImage(node) || clips.below(node))) {
    const props = new PropertyBuilder(node, animation, timeline);
    const inner = mergeShapeSegments([...node.children].reverse().flatMap((child) => nodeToSegments(child, [...ancestors, node], animation, timeline, clips)));
    let first = true;
    return inner.map((segment): Segment => {
      if (segment.kind !== 'shapes') return segment;
      const group = wrapWithTransform(node, props, segment.items, first);
      first = false;
      return { kind: 'shapes', items: [group] };
    });
  }
  const group = nodeToGroup(node, animation, timeline);
  return group ? [{ kind: 'shapes', items: [group] }] : [];
}

/** Fotograma del motor que corresponde a un fotograma del Lottie (Ping-Pong se exporta con la vuelta horneada). */
const engineFrameOf = (timeline: ExportTimeline, frame: number) => (timeline.pingPong && frame > timeline.duration ? 2 * timeline.duration - frame : frame);

interface WorldSample {
  frame: number;
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
  skew: boolean;
}

/** La imagen y sus ancestros se mueven con la animación: no basta una transformación fija. */
function isAnimated(animation: Animation | null, node: ImageNode, ancestors: ContainerNode[]): boolean {
  const ids = new Set([node.id, ...ancestors.map((a) => a.id)]);
  return animation?.tracks.some((track) => ids.has(track.nodeId) && track.keyframes.length > 0) ?? false;
}

/** Transformación de mundo de la imagen cada `step` fotogramas, descompuesta en p, r y s alrededor de su origen. */
function sampleWorld(artboard: Artboard, animation: Animation | null, node: ImageNode, ancestors: ContainerNode[], timeline: ExportTimeline, lastFrame: number, step = 1): WorldSample[] {
  const count = isAnimated(animation, node, ancestors) ? Math.ceil(lastFrame / step) : 0;
  let previousRotation = 0;
  return Array.from({ length: count + 1 }, (_, i) => {
    const frame = i * step;
    const resolved = resolveArtboard(artboard, animation, engineFrameOf(timeline, frame));
    const location = locateNode(resolved, node.id)!;
    const world = worldMatrixOf(resolved, node.id)!;
    const parts = decompose(multiply(world, translation(location.node.transform.originX, location.node.transform.originY)));
    // atan2 salta de 180 a -180: se continúa el giro para que lottie-web no dé media vuelta entre dos fotogramas.
    let rotation = parts.rotation;
    if (i > 0) rotation += Math.round((previousRotation - rotation) / 360) * 360;
    previousRotation = rotation;
    const opacity = [...location.ancestors, location.node].reduce((o, n) => o * n.transform.opacity, 1);
    return { frame, x: parts.x, y: parts.y, rotation, scaleX: parts.scaleX, scaleY: parts.scaleY, opacity, skew: parts.skew };
  });
}

/** Mayor desplazamiento (px) de una esquina del bitmap entre interpolar dos muestras en línea recta y la pose real en medio. */
function interpolationError(node: ImageNode, samples: WorldSample[], half: WorldSample[]): number {
  const matrixOf = (sample: Pick<WorldSample, 'x' | 'y' | 'rotation' | 'scaleX' | 'scaleY'>) =>
    multiply(multiply(multiply(translation(sample.x, sample.y), rotationDeg(sample.rotation)), scaling(sample.scaleX, sample.scaleY)), translation(-node.transform.originX, -node.transform.originY));
  const corners: Vec2[] = [[0, 0], [node.width, 0], [node.width, node.height], [0, node.height]];
  let worst = 0;
  for (let i = 0; i + 1 < samples.length; i++) {
    const [a, b, truth] = [samples[i], samples[i + 1], half[i]];
    const mean = (pick: (s: WorldSample) => number) => (pick(a) + pick(b)) / 2;
    const linear = matrixOf({ x: mean((s) => s.x), y: mean((s) => s.y), rotation: mean((s) => s.rotation), scaleX: mean((s) => s.scaleX), scaleY: mean((s) => s.scaleY) });
    const exact = matrixOf(truth);
    for (const corner of corners) {
      const [lx, ly] = applyToPoint(linear, corner);
      const [ex, ey] = applyToPoint(exact, corner);
      worst = Math.max(worst, Math.hypot(lx - ex, ly - ey));
    }
  }
  return worst;
}

/** Error máximo tolerado al hornear una imagen (px de pantalla): muy por debajo de lo visible. */
const BAKE_PIXEL_TOLERANCE = 0.02;

/** Muestras con el paso más grande (1, 1/2, 1/4, 1/8 de fotograma) cuya interpolación lineal se queda por debajo de la tolerancia. */
function bakeSamples(artboard: Artboard, animation: Animation | null, node: ImageNode, ancestors: ContainerNode[], timeline: ExportTimeline, lastFrame: number): WorldSample[] {
  let step = 1;
  for (;;) {
    const samples = sampleWorld(artboard, animation, node, ancestors, timeline, lastFrame, step);
    if (samples.length < 2 || step <= 0.125) return samples;
    const half = sampleWorld(artboard, animation, node, ancestors, timeline, lastFrame, step / 2).filter((_, i) => i % 2 === 1);
    if (interpolationError(node, samples, half) <= BAKE_PIXEL_TOLERANCE) return samples;
    step /= 2;
  }
}

function bakedProperty(samples: WorldSample[], pick: (sample: WorldSample) => number[], scalar: boolean): LottieProperty {
  return animatedProperty(
    samples.map((sample) => {
      const value = pick(sample);
      return { frame: sample.frame, value, interpolations: value.map(() => LINEAR) };
    }),
    scalar,
  );
}

/**
 * Transformación de la capa de una imagen. Sin grupos por encima y con pistas que Lottie pueda llevar
 * (x/y y scaleX/scaleY emparejables) va directa, con las mismas keys y curvas que el resto; si no, se hornea
 * fotograma a fotograma con la matriz de mundo.
 */
function imageLayerKs(artboard: Artboard, animation: Animation | null, node: ImageNode, ancestors: ContainerNode[], timeline: ExportTimeline, lastFrame: number): LottieShapeLayer['ks'] {
  const anchor = staticProperty([node.transform.originX, node.transform.originY], false);
  const props = new PropertyBuilder(node, animation, timeline);
  if (ancestors.length === 0 && props.canPair('x', 'y') && props.canPair('scaleX', 'scaleY')) {
    return {
      o: props.single('opacity', number(100), true),
      r: props.single('rotation', number(), true),
      p: props.pair('x', 'y', identity),
      a: anchor,
      s: props.pair('scaleX', 'scaleY', percent),
    };
  }
  const samples = bakeSamples(artboard, animation, node, ancestors, timeline, lastFrame);
  return {
    o: bakedProperty(samples, (sample) => [sample.opacity * 100], true),
    r: bakedProperty(samples, (sample) => [sample.rotation], true),
    p: bakedProperty(samples, (sample) => [sample.x, sample.y], false),
    a: anchor,
    s: bakedProperty(samples, (sample) => [sample.scaleX * 100, sample.scaleY * 100], false),
  };
}

/** Imágenes dentro de un grupo cuya matriz de mundo se inclina (escala no uniforme de un grupo girado): Lottie no puede llevarlo. */
function skewedImages(artboard: Artboard, animation: Animation | null): string[] {
  const names: string[] = [];
  const timeline: ExportTimeline = { duration: Math.max(1, animation?.durationFrames ?? 1), pingPong: false };
  const visit = (nodes: SceneNode[], ancestors: ContainerNode[]) => {
    for (const node of nodes) {
      if (!node.visible) continue;
      if (isContainer(node)) visit(node.children, [...ancestors, node]);
      else if (node.type === 'image' && ancestors.length > 0 && sampleWorld(artboard, animation, node, ancestors, timeline, timeline.duration).some((sample) => sample.skew)) names.push(node.name);
    }
  };
  visit(artboard.children, []);
  return names;
}

function staticLayerTransform(): LottieShapeLayer['ks'] {
  return {
    o: staticProperty([100], true),
    r: staticProperty([0], true),
    p: staticProperty([0, 0, 0], false),
    a: staticProperty([0, 0, 0], false),
    s: staticProperty([100, 100, 100], false),
  };
}

function backgroundLayer(artboard: Artboard, op: number): LottieShapeLayer {
  const [r, g, b, a] = artboard.background;
  return {
    ddd: 0,
    ind: 2,
    ty: 4,
    nm: 'Background',
    sr: 1,
    ks: staticLayerTransform(),
    ao: 0,
    shapes: [
      {
        ty: 'gr',
        nm: 'Background',
        np: 2,
        cix: 2,
        bm: 0,
        it: [
          { ty: 'rc', nm: 'Rectangle', d: 1, p: staticProperty([artboard.width / 2, artboard.height / 2], false), s: staticProperty([artboard.width, artboard.height], false), r: staticProperty([0], true) },
          { ty: 'fl', nm: 'Fill', c: staticProperty([r, g, b, 1], false), o: staticProperty([a * 100], true), r: 1, bm: 0 },
          { ty: 'tr', p: staticProperty([0, 0], false), a: staticProperty([0, 0], false), s: staticProperty([100, 100], false), r: staticProperty([0], true), o: staticProperty([100], true), sk: staticProperty([0], true), sa: staticProperty([0], true), nm: 'Transform' },
        ],
      },
    ],
    ip: 0,
    op,
    st: 0,
    bm: 0,
  };
}

/** El artboard sin restricciones (el mismo objeto si no tiene ninguna): lo que de verdad puede guardar un Lottie. */
function withoutConstraints(artboard: Artboard): Artboard {
  if (!hasConstraints(artboard)) return artboard;
  const strip = (nodes: SceneNode[]): SceneNode[] =>
    nodes.map((node) => {
      const { constraints: _constraints, ...rest } = node;
      return isContainer(node) ? ({ ...rest, children: strip(node.children) } as SceneNode) : (rest as SceneNode);
    });
  return { ...artboard, children: strip(artboard.children) };
}

/** Lo interactivo que un Lottie no puede llevar: listeners (con sus acciones) y restricciones. Solo el .riv lo conserva. */
function interactivityWarnings(artboard: Artboard): string[] {
  const warnings: string[] = [];
  for (const machine of artboard.stateMachines) {
    if (machine.listeners.length === 0) continue;
    const events = [...new Set(machine.listeners.map((l) => LISTENER_EVENT_LABELS[l.event]))].join(', ');
    const aligns = machine.listeners.some((l) => l.actions.some((a) => a.type === 'alignTarget'));
    warnings.push(
      `State Machine ${machine.name}: Lottie no tiene interactividad. Sus ${machine.listeners.length} listener${machine.listeners.length === 1 ? '' : 's'} (${events})${aligns ? ' y la acción Align Target' : ''} no se exportan y la animación no reaccionará al puntero. El .riv sí los lleva.`,
    );
  }
  const constrained: string[] = [];
  walkNodes(artboard.children, (node) => {
    if (node.constraints?.length) constrained.push(node.name);
  });
  if (constrained.length > 0) {
    warnings.push(`Restricción de distancia en ${constrained.join(', ')}: Lottie no tiene restricciones, así que esas capas se exportan sin restringir (en su posición y animación propias). El .riv sí las lleva.`);
  }
  const cyclic = cyclicConstraintIds(artboard);
  if (cyclic.size > 0) {
    warnings.push(`${cyclic.size} restricción${cyclic.size === 1 ? '' : 'es'} de distancia cierra${cyclic.size === 1 ? '' : 'n'} un ciclo de dependencias (un nodo restringido a un descendiente suyo o a algo que depende de él): Rive lo rechaza, así que tampoco se exporta al .riv.`);
  }
  return warnings;
}

/**
 * Huesos: colgar algo de un hueso es solo una transformación (un grupo) y no se avisa. Lo que Lottie no puede llevar
 * es deformar vértices, que es lo que hace un trazado enlazado, ni alargar un hueso con una animación.
 */
function boneWarnings(artboard: Artboard, animation: Animation | null): string[] {
  const warnings: string[] = [];
  const skinned: string[] = [];
  const stretched: string[] = [];
  walkNodes(artboard.children, (node) => {
    if (node.type === 'shape' && node.skin) skinned.push(node.name);
    if (node.type === 'bone' && animation?.tracks.some((track) => track.nodeId === node.id && track.property === 'length' && track.keyframes.length > 0)) stretched.push(node.name);
  });
  if (skinned.length > 0) {
    warnings.push(`Trazado${skinned.length === 1 ? '' : 's'} enlazado${skinned.length === 1 ? '' : 's'} a huesos (${skinned.join(', ')}): Lottie no puede mover vértices con huesos, así que se exporta${skinned.length === 1 ? '' : 'n'} sin deformar, tal como se dibujó${skinned.length === 1 ? '' : 'on'}. El .riv sí los deforma.`);
  }
  if (stretched.length > 0) {
    warnings.push(`Longitud animada de ${stretched.join(', ')}: Lottie no la lleva, así que los huesos hijos y lo que cuelga de ellos no se desplazan al alargarse el hueso. El .riv sí lo hace.`);
  }
  return warnings;
}

/** Avisos para el usuario sobre lo que el Lottie no puede guardar tal cual. */
export function exportWarnings(animation: Animation | null, artboard?: Artboard): string[] {
  const warnings: string[] = artboard ? [...interactivityWarnings(artboard), ...boneWarnings(artboard, animation), ...clipWarnings(artboard)] : [];
  const skewed = artboard ? skewedImages(artboard, animation) : [];
  if (skewed.length > 0) {
    warnings.push(`Imagen${skewed.length === 1 ? '' : 'es'} ${skewed.join(', ')}: dentro de un grupo con escala no uniforme y giro la matriz se inclina y la capa de imagen de Lottie no puede llevar esa inclinación; se exporta sin ella. El .riv sí la lleva.`);
  }
  if (animation && animation.speed < 0) {
    warnings.push(
      `Playback Speed negativo (${animation.speed}x): Lottie no guarda la dirección. El JSON va hacia delante a ${Math.abs(animation.speed)}x; ` +
        'para verlo al revés, ponlo en el reproductor (speed={-1} en lottie-react-native, setDirection(-1) en web, speed = -1 en Android e iOS).',
    );
  }
  if (animation) {
    const timeline = { duration: Math.max(1, animation.durationFrames), pingPong: animation.loop === 'pingPong' };
    const nodeIds = new Set(animation.tracks.filter((track) => isVertexProperty(track.property)).map((track) => track.nodeId));
    const segments = [...nodeIds].reduce((sum, id) => {
      const node = artboard ? findNode(artboard, id) : null;
      return node?.type === 'shape' && node.geometry.kind === 'path' ? sum + bakedShapeSegments(node.geometry, animation.tracks.filter((track) => track.nodeId === id), timeline) : sum;
    }, 0);
    if (segments > 0) {
      warnings.push(`Vértices animados: ${segments} tramo${segments === 1 ? '' : 's'} (con Elastic, esquinas redondeadas, interpolaciones distintas entre vértices o la vuelta de un Hold en Ping-Pong) se hornea${segments === 1 ? '' : 'n'} con una key por fotograma, porque un shape de Lottie lleva una sola curva por tramo. El .riv lo lleva exacto.`);
    }
  }
  const baked = animation ? bakedElastic(animation) : null;
  if (baked) {
    warnings.push(
      `Elastic: Lottie no lo tiene, así que se hornea en ${baked.segments} tramo${baked.segments === 1 ? '' : 's'} con keys intermedias lineales ` +
        `(error máximo ${(baked.error * 100).toFixed(2)} % del salto de cada tramo, límite ${(BAKE_TOLERANCE * 100).toFixed(1)} %). El .riv lo lleva exacto.`,
    );
  }
  return warnings;
}

/** Tramos Elastic de la animación y el mayor error de horneado; null si no hay ninguno. */
function bakedElastic(animation: Animation): { segments: number; error: number } | null {
  let segments = 0;
  let error = 0;
  for (const track of animation.tracks) {
    track.keyframes.slice(0, -1).forEach((key) => {
      if (key.interpolation.type !== 'elastic') return;
      segments++;
      error = Math.max(error, elasticBakeError(key.interpolation));
    });
  }
  return segments ? { segments, error } : null;
}

export interface LottieExportOptions {
  /** Assets de imagen del documento (AnimDocument.images): sin ellos las capas Image no llevan bitmap y se omiten. */
  images?: readonly ImageAsset[];
  /** Incluir el color de fondo del artboard como capa (por defecto, sí si no es transparente). */
  includeBackground?: boolean;
}

/** Tramos de las capas de primer nivel del artboard, de arriba abajo. */
function artboardSegments(artboard: Artboard, animation: Animation | null, timeline: ExportTimeline, lookup: ClipLookup): Segment[] {
  const segments = mergeShapeSegments([...artboard.children].reverse().flatMap((node) => nodeToSegments(node, [], animation, timeline, lookup)));
  if (segments.length === 0) segments.push({ kind: 'shapes', items: [] });
  return segments;
}

/** Numera las capas (ind de 1 en adelante) y da nombre a las de formas que aún no lo tienen. */
function numbered(layers: LottieLayer[], name = ''): LottieLayer[] {
  return layers.map((layer, i) => ({ ...layer, ind: i + 1, nm: layer.nm === '' ? (i === 0 ? name : `${name} ${i + 1}`) : layer.nm }));
}

/** Rodea unos elementos con los grupos (solo su transformación) de una cadena de ancestros, el último lo más adentro. */
function wrapInAncestors(items: LottieShapeItem[], ancestors: ContainerNode[], animation: Animation | null, timeline: ExportTimeline): LottieShapeItem[] {
  let current = items;
  for (let i = ancestors.length - 1; i >= 0; i--) current = [wrapWithTransform(ancestors[i], new PropertyBuilder(ancestors[i], animation, timeline), current, false)];
  return current;
}

/** Relleno del matte: blanco opaco, solo cuenta su alfa. */
const MATTE_FILL: LottieShapeItem = { ty: 'fl', nm: 'Matte', c: staticProperty([1, 1, 1, 1], false), o: staticProperty([100], true), r: 1, bm: 0 };

/**
 * Capa matte de un recorte: la forma que recorta con la cadena de grupos y las pistas que tiene en el artboard, pero
 * sin opacidad (en un matte la opacidad restaría recorte) y con relleno opaco aunque la forma no lo tenga. No importa si
 * la forma está oculta. Su Trim Path es el de su primer Fill, esté o no activo (como en el .riv y en el Stage, donde el runtime recorta con el Fill apagado; la unión de varios Fill llega con la fase F). Una forma
 * enlazada a huesos va sin deformar (ver clipWarnings).
 */
function matteLayer(artboard: Artboard, animation: Animation | null, timeline: ExportTimeline, clip: Clip, op: number): LottieShapeLayer {
  const source = findNode(artboard, clip.sourceId!) as ShapeNode;
  const opaque = <T extends SceneNode>(node: T): T => ({ ...node, transform: { ...node.transform, opacity: 1 } });
  const fill = firstFill(source);
  const trims = fill !== undefined;
  const dropped = (property: AnimatableProperty) => property === 'opacity' || (!trims && parsePaintProperty(property)?.channel.startsWith('trim') === true);
  const flat = animation && { ...animation, tracks: animation.tracks.filter((track) => !dropped(track.property)) };
  // Solo el primer Fill aporta su Trim Path al recorte; las pinturas van apagadas porque el matte no pinta con ellas.
  const solid = { ...opaque(source), paints: fill && trims ? [{ ...fill, enabled: false }] : [] };
  const props = new PropertyBuilder(solid, flat, timeline);
  // shapeContent sin relleno ni trazo da el trazado y su Trim Path, que es lo que recorta.
  const geometry = shapeContent(solid, props);
  const group = wrapWithTransform(solid, props, [...geometry, MATTE_FILL], false);
  const ancestors = locateNode(artboard, source.id)!.ancestors.map(opaque);
  return { ddd: 0, ind: 0, ty: 4, nm: `${source.name} (recorte)`, sr: 1, ks: staticLayerTransform(), ao: 0, shapes: wrapInAncestors([group], ancestors, flat, timeline), ip: 0, op, st: 0, bm: 0, td: 1 };
}

/**
 * Exporta un artboard con una animación (o ninguna, para un Lottie estático).
 * Playback Speed positivo se traduce en fr; Work Area no se exporta (es del editor).
 */
export function exportLottie(source: Artboard, animation: Animation | null, options: LottieExportOptions = {}): LottieAnimation {
  // Lottie no tiene restricciones: el JSON lleva cada nodo sin restringir y exportWarnings lo avisa.
  const artboard = withoutConstraints(source);
  assertImagesExportable([artboard], options.images);
  const duration = Math.max(1, animation?.durationFrames ?? 1);
  const pingPong = animation?.loop === 'pingPong';
  const timeline: ExportTimeline = { duration, pingPong };
  // En Lottie op es exclusivo: el reproductor nunca pinta el frame op. En bucle eso
  // evita repetir el frame 0; en One-Shot hace falta un frame más para que el
  // estado final (la key del último frame) llegue a verse.
  const oneShot = !animation || animation.loop === 'oneShot';
  const op = pingPong ? duration * 2 : oneShot ? duration + 1 : duration;
  const fps = animation?.fps ?? 60;
  // Lottie no guarda la dirección: la velocidad viaja en fr y el sentido en meta.direction.
  const speed = animation && animation.speed !== 0 ? Math.abs(animation.speed) : 1;

  const lookup = clipLookup(artboard);
  const assets = new Map<string, LottieImageAsset | LottiePrecompAsset>();

  /** Capas de un tramo. wrap: los grupos que hay que repetir alrededor de un tramo de formas que va en una capa propia (dentro de un nodo recortado). */
  function segmentLayers(segment: Segment, wrap: ContainerNode[]): LottieLayer[] {
    if (segment.kind === 'shapes') {
      return [{ ddd: 0, ind: 0, ty: 4, nm: '', sr: 1, ks: staticLayerTransform(), ao: 0, shapes: wrapInAncestors(segment.items, wrap, animation, timeline), ip: 0, op, st: 0, bm: 0 }];
    }
    if (segment.kind === 'clipped') {
      const content = mergeShapeSegments(nodeToSegments(segment.node, segment.ancestors, animation, timeline, lookup, true)).flatMap((inner) => segmentLayers(inner, segment.ancestors));
      return content.length === 0 ? [] : applyClips(content, segment.clips, clipFactory);
    }
    const asset = options.images?.find((image) => image.id === segment.node.assetId);
    if (!asset) return [];
    if (!assets.has(asset.id)) assets.set(asset.id, { id: asset.id, nm: asset.name, w: asset.width, h: asset.height, u: '', p: `data:${IMAGE_MIME[asset.format]};base64,${asset.data}`, e: 1 });
    return [
      {
        ddd: 0,
        ind: 0,
        ty: 2,
        nm: segment.node.name,
        ln: segment.node.id,
        refId: asset.id,
        sr: 1,
        ks: imageLayerKs(artboard, animation, segment.node, segment.ancestors, timeline, op),
        ao: 0,
        ip: 0,
        op,
        st: 0,
        bm: 0,
      },
    ];
  }

  const clipFactory: ClipLayerFactory = {
    matte: (clip) => matteLayer(artboard, animation, timeline, clip, op),
    precomp(inner) {
      const id = `recorte_${assets.size + 1}`;
      assets.set(id, { id, nm: 'Recorte', layers: numbered(inner, 'Recorte') });
      return { ddd: 0, ind: 0, ty: 0, nm: 'Recorte', refId: id, sr: 1, ks: staticLayerTransform(), ao: 0, w: artboard.width, h: artboard.height, ip: 0, op, st: 0, bm: 0 };
    },
  };
  const layers = numbered(artboardSegments(artboard, animation, timeline, lookup).flatMap((segment) => segmentLayers(segment, [])), artboard.name);
  const includeBackground = options.includeBackground ?? visibleBackground(artboard) !== null;

  return {
    v: '5.7.0',
    fr: fps * speed,
    ip: 0,
    op,
    w: artboard.width,
    h: artboard.height,
    nm: animation ? `${artboard.name} - ${animation.name}` : artboard.name,
    ddd: 0,
    assets: [...assets.values()],
    layers: includeBackground ? [...layers, { ...backgroundLayer(artboard, op), ind: layers.length + 1 }] : layers,
    markers: [],
    meta: { g: 'animador', loop: animation?.loop ?? 'oneShot', direction: animation && animation.speed < 0 ? -1 : 1 },
  };
}
