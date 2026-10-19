// Modelo de documento propio. No depende de ningún formato de exportación.
// Vocabulario alineado con Rive (Artboard, Shape, Group, Fill, Stroke, Trim Path,
// LinearAnimation, KeyFrame) para facilitar la exportación .riv de la fase 2.

export type Vec2 = [number, number];
/** Color RGBA con componentes en 0..1. */
export type Rgba = [number, number, number, number];

export interface SolidPaint {
  kind: 'solid';
  color: Rgba;
}

export interface GradientStop {
  offset: number;
  color: Rgba;
}

/** Degradado lineal en coordenadas locales de la forma. */
export interface LinearGradientPaint {
  kind: 'linear';
  start: Vec2;
  end: Vec2;
  stops: GradientStop[];
}

/** Degradado radial en coordenadas locales de la forma. */
export interface RadialGradientPaint {
  kind: 'radial';
  center: Vec2;
  radius: number;
  stops: GradientStop[];
}

export type GradientPaint = LinearGradientPaint | RadialGradientPaint;
export type Paint = SolidPaint | GradientPaint;

export interface Fill {
  enabled: boolean;
  paint: Paint;
}

export type StrokeCap = 'butt' | 'round' | 'square';
export type StrokeJoin = 'miter' | 'round' | 'bevel';

export interface Stroke {
  enabled: boolean;
  paint: Paint;
  width: number;
  cap: StrokeCap;
  join: StrokeJoin;
}

/**
 * Trim Path: start y end en 0..1, offset en 0..1 (fracción de vuelta).
 * synced recorta cada subtrazado por separado; sequential los trata como uno solo.
 */
export type TrimMode = 'sequential' | 'synced';

export interface TrimPath {
  start: number;
  end: number;
  offset: number;
  mode: TrimMode;
}

/**
 * Transformación local. El punto (originX, originY) en coordenadas locales
 * se coloca en (x, y) del padre; rotación y escala giran alrededor de él.
 * Matriz: T(x,y) · R(rotation) · S(scaleX,scaleY) · T(-originX,-originY).
 */
export interface Transform {
  x: number;
  y: number;
  originX: number;
  originY: number;
  scaleX: number;
  scaleY: number;
  /** Grados, sentido horario (eje y hacia abajo). */
  rotation: number;
  /** 0..1 */
  opacity: number;
}

/**
 * Trazado bézier cúbico. Tangentes relativas al vértice, como Lottie (`sh`).
 */
export interface BezierPath {
  vertices: Vec2[];
  inTangents: Vec2[];
  outTangents: Vec2[];
  closed: boolean;
}

export type Geometry =
  | { kind: 'rectangle'; width: number; height: number; cornerRadius: number }
  | { kind: 'ellipse'; width: number; height: number }
  | { kind: 'polygon'; points: number; radius: number }
  | { kind: 'star'; points: number; outerRadius: number; innerRadius: number }
  | { kind: 'path'; paths: BezierPath[] };

export type GeometryKind = Geometry['kind'];

interface NodeBase {
  id: string;
  name: string;
  visible: boolean;
  /** Bloqueada en el Stage (no se selecciona ni se mueve con el ratón). Un grupo bloqueado bloquea a sus hijos. */
  locked?: boolean;
  /** Cadena de proporción del Size (W/H) de la forma; ausente = desactivada. */
  lockAspect?: boolean;
  /** Cadena de proporción de Scale (X/Y); ausente = desactivada. Independiente de la de Size. */
  lockScale?: boolean;
  transform: Transform;
}

export interface ShapeNode extends NodeBase {
  type: 'shape';
  geometry: Geometry;
  fill: Fill;
  stroke: Stroke;
  trim: TrimPath;
}

export interface GroupNode extends NodeBase {
  type: 'group';
  /** Orden de pintado: el primero se pinta debajo. */
  children: SceneNode[];
}

export type SceneNode = ShapeNode | GroupNode;

export type Interpolation =
  | { type: 'linear' }
  | { type: 'hold' }
  | { type: 'cubic'; x1: number; y1: number; x2: number; y2: number };

export const ANIMATABLE_PROPERTIES = [
  'x',
  'y',
  'scaleX',
  'scaleY',
  'rotation',
  'opacity',
  'fillColor',
  'strokeColor',
  'trimStart',
  'trimEnd',
  'trimOffset',
] as const;

export type AnimatableProperty = (typeof ANIMATABLE_PROPERTIES)[number];
export type ColorProperty = 'fillColor' | 'strokeColor';
export type NumericProperty = Exclude<AnimatableProperty, ColorProperty>;

export type KeyframeValue = number | Rgba;

/** La interpolación de un keyframe rige el tramo que va de él al siguiente. */
export interface Keyframe {
  id: string;
  frame: number;
  value: KeyframeValue;
  interpolation: Interpolation;
}

export interface Track {
  nodeId: string;
  property: AnimatableProperty;
  keyframes: Keyframe[];
}

export type LoopMode = 'oneShot' | 'loop' | 'pingPong';

export interface Animation {
  id: string;
  name: string;
  fps: number;
  durationFrames: number;
  loop: LoopMode;
  /** 1 = normal; negativo reproduce al revés. */
  speed: number;
  /** Work Area: limita la reproducción a [start, end] en frames. */
  workArea: { enabled: boolean; start: number; end: number };
  tracks: Track[];
}

export interface Artboard {
  id: string;
  name: string;
  width: number;
  height: number;
  background: Rgba;
  /** Cadena de proporción del Size del artboard; ausente = desactivada. */
  lockAspect?: boolean;
  children: SceneNode[];
  animations: Animation[];
}

export interface AnimDocument {
  version: 1;
  artboards: Artboard[];
  /** Interpolación que reciben las keys nuevas (Linear, como en Rive). */
  defaultInterpolation: Interpolation;
}
