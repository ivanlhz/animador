// Exportador a Lottie (bodymovin). Todo el artboard va en una sola capa de
// formas con grupos anidados: así la opacidad de los grupos se hereda igual que
// en el motor propio (los null layers de Lottie no propagan opacidad).
import { easeProgress, reverseInterpolation } from '../engine/easing';
import { BAKE_TOLERANCE, elasticBakeError, elasticBreakpoints } from './elasticBake';
import { visibleBackground } from '../model/background';
import { readProperty } from '../model/properties';
import { textPaths } from '../text/layout';
import { geometryToPaths, roundCorners } from '../geometry/shapes';
import type {
  AnimatableProperty,
  Animation,
  Artboard,
  BezierPath,
  GradientPaint,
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
    private readonly timeline: ExportTimeline,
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
  color(property: 'fillColor' | 'strokeColor'): { c: LottieProperty; o: LottieProperty } {
    return {
      c: this.single(property, (value) => [...(value as Rgba).slice(0, 3), 1], false),
      o: this.single(property, (value) => [(value as Rgba)[3] * 100], true),
    };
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

function geometryItems(shape: ShapeNode): LottieShapeItem[] {
  const g = shape.geometry;
  const center = staticProperty([0, 0], false);
  switch (g.kind) {
    case 'rectangle':
      return [{ ty: 'rc', nm: 'Rectangle', d: 1, p: center, s: staticProperty([g.width, g.height], false), r: staticProperty([g.cornerRadius], true) }];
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
    case 'path':
      // Los radios por vértice se hornean en la geometría.
      return pathItems(g.paths.map(roundCorners));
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
  const items: LottieShapeItem[] = geometryItems(shape);
  const trim = shape.trim;
  const trimmed = props.has('trimStart') || props.has('trimEnd') || props.has('trimOffset') || trim.start !== 0 || trim.end !== 1 || trim.offset !== 0;
  if (trimmed) {
    items.push({
      ty: 'tm',
      nm: 'Trim Path',
      s: props.single('trimStart', number(100), true),
      e: props.single('trimEnd', number(100), true),
      o: props.single('trimOffset', number(360), true),
      m: trim.mode === 'synced' ? 1 : 2,
    });
  }
  const { stroke, fill } = shape;
  if (stroke.enabled && stroke.width > 0) {
    const common = { w: staticProperty([stroke.width], true), lc: CAPS[stroke.cap], lj: JOINS[stroke.join], ml: 4, bm: 0 as const };
    if (paintIsGradient(stroke.paint)) {
      items.push({ ty: 'gs', nm: 'Stroke', ln: `${shape.id}-stroke`, o: staticProperty([100], true), ...common, ...gradientData(stroke.paint) });
    } else {
      items.push({ ty: 'st', nm: 'Stroke', ln: `${shape.id}-stroke`, ...props.color('strokeColor'), ...common });
    }
  }
  if (fill.enabled) {
    if (paintIsGradient(fill.paint)) {
      items.push({ ty: 'gf', nm: 'Fill', ln: `${shape.id}-fill`, o: staticProperty([100], true), r: 1, bm: 0, ...gradientData(fill.paint) });
    } else {
      items.push({ ty: 'fl', nm: 'Fill', ln: `${shape.id}-fill`, ...props.color('fillColor'), r: 1, bm: 0 });
    }
  }
  return items;
}

function nodeToGroup(node: SceneNode, animation: Animation | null, timeline: ExportTimeline): LottieShapeItem | null {
  if (!node.visible) return null;
  const props = new PropertyBuilder(node, animation, timeline);
  const content =
    node.type === 'group'
      ? // En Lottie el primer elemento se pinta encima: se invierte el orden de pintado.
        [...node.children].reverse().flatMap((child) => nodeToGroup(child, animation, timeline) ?? [])
      : shapeContent(node, props);
  const chain = transformChain(node, props);
  // ln se convierte en id del <g> en lottie-web: lo usan los tests de verificación.
  let group: LottieShapeItem = { ty: 'gr', nm: node.name, ln: node.id, it: [...content, chain[chain.length - 1]], np: content.length, cix: 2, bm: 0 };
  for (let index = chain.length - 2; index >= 0; index--) {
    group = { ty: 'gr', nm: `${node.name} (transform)`, it: [group, chain[index]], np: 1, cix: 2, bm: 0 };
  }
  return group;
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

/** Avisos para el usuario sobre lo que el Lottie no puede guardar tal cual. */
export function exportWarnings(animation: Animation | null): string[] {
  const warnings: string[] = [];
  if (animation && animation.speed < 0) {
    warnings.push(
      `Playback Speed negativo (${animation.speed}x): Lottie no guarda la dirección. El JSON va hacia delante a ${Math.abs(animation.speed)}x; ` +
        'para verlo al revés, ponlo en el reproductor (speed={-1} en lottie-react-native, setDirection(-1) en web, speed = -1 en Android e iOS).',
    );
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
  /** Incluir el color de fondo del artboard como capa (por defecto, sí si no es transparente). */
  includeBackground?: boolean;
}

/**
 * Exporta un artboard con una animación (o ninguna, para un Lottie estático).
 * Playback Speed positivo se traduce en fr; Work Area no se exporta (es del editor).
 */
export function exportLottie(artboard: Artboard, animation: Animation | null, options: LottieExportOptions = {}): LottieAnimation {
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

  const shapes = [...artboard.children].reverse().flatMap((node) => nodeToGroup(node, animation, timeline) ?? []);
  const content: LottieShapeLayer = { ddd: 0, ind: 1, ty: 4, nm: artboard.name, sr: 1, ks: staticLayerTransform(), ao: 0, shapes, ip: 0, op, st: 0, bm: 0 };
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
    assets: [],
    layers: includeBackground ? [content, backgroundLayer(artboard, op)] : [content],
    markers: [],
    meta: { g: 'animador', loop: animation?.loop ?? 'oneShot', direction: animation && animation.speed < 0 ? -1 : 1 },
  };
}
