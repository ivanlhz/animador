// Modelo de documento propio. No depende de ningún formato de exportación.
// Vocabulario alineado con Rive (Artboard, Shape, Group, Fill, Stroke, Trim Path,
// LinearAnimation, KeyFrame) para facilitar la exportación .riv de la fase 2.

import type { Matrix } from '../geometry/matrix';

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

export type StrokeCap = 'butt' | 'round' | 'square';
export type StrokeJoin = 'miter' | 'round' | 'bevel';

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

/** Trim Path de una pintura (TrimPath de Rive): lo mismo que TrimPath, con id para animarlo. */
export interface TrimEffect extends TrimPath {
  id: string;
  kind: 'trim';
}

/**
 * Dash de una pintura (DashPath de Rive). Cada tramo es un `Dash` (trazo y hueco alternan); en porcentaje, la
 * longitud y el offset son una fracción 0..1 de la longitud total del trazado (runtime 2.45.0, docs/rive-flujo.md §5.14).
 */
export interface DashEffect {
  id: string;
  kind: 'dash';
  dashes: { length: number; isPercentage: boolean }[];
  offset: number;
  offsetIsPercentage: boolean;
}

/** Efecto de trazado de una pintura. Se aplican en el orden de la lista (el orden cambia el resultado). */
export type PaintEffect = TrimEffect | DashEffect;

interface PaintBase {
  /** Único dentro de la forma; las pistas `paint:<id>:...` lo usan. */
  id: string;
  name: string;
  enabled: boolean;
  paint: Paint;
  effects: PaintEffect[];
}

export interface FillPaint extends PaintBase {
  kind: 'fill';
}

export interface StrokePaint extends PaintBase {
  kind: 'stroke';
  width: number;
  cap: StrokeCap;
  join: StrokeJoin;
  /** Stroke.transformAffectsStroke de Rive: false deja el grosor sin escalar con la forma. */
  transformAffectsStroke: boolean;
}

/** Las pinturas de una forma: el índice 0 se pinta primero (queda detrás). */
export type ShapePaint = FillPaint | StrokePaint;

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
  /**
   * Radio de esquina de cada vértice (StraightVertex.radius de Rive); ausente o 0 = esquina viva.
   * Solo redondea un vértice recto (sin tangentes) que no sea un extremo de un trazado abierto.
   */
  radii?: number[];
  /**
   * Tipo de cada vértice (Straight, Mirrored, Detached o Asymmetric de Rive); ausente = el que salga de las tangentes.
   * Solo gobierna cómo se editan las asas: la geometría la dan las tangentes. Ver geometry/vertexEdit.ts.
   */
  types?: VertexType[];
}

export const VERTEX_TYPES = ['straight', 'mirrored', 'detached', 'asymmetric'] as const;
export type VertexType = (typeof VERTEX_TYPES)[number];

export const TEXT_ALIGNS = ['left', 'center', 'right'] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];

/**
 * Texto (Text de Rive). La caja va de (0, 0) a (ancho, líneas × interlineado) en
 * coordenadas locales; los glifos salen de los contornos de la fuente.
 */
export interface TextGeometry {
  kind: 'text';
  /** Contenido; '
' separa párrafos. */
  text: string;
  /** Familia: una de las incluidas o la de una fuente embebida en el documento. */
  fontFamily: string;
  /** 100..900; si la familia no lo tiene se usa el más cercano. */
  fontWeight: number;
  fontSize: number;
  /** Distancia entre líneas en px; null = Auto (la de la fuente). */
  lineHeight: number | null;
  /** px que se añaden entre letras. */
  letterSpacing: number;
  align: TextAlign;
  /** null = Auto (crece con el texto, sin ajuste); número = ancho fijo con ajuste de línea. */
  width: number | null;
}

export type Geometry =
  | { kind: 'rectangle'; width: number; height: number; cornerRadius: number }
  | { kind: 'ellipse'; width: number; height: number }
  | { kind: 'polygon'; points: number; radius: number; /** Radio de las esquinas (Polygon.cornerRadius de Rive); ausente = 0. */ cornerRadius?: number }
  | { kind: 'star'; points: number; outerRadius: number; innerRadius: number; cornerRadius?: number }
  | { kind: 'path'; paths: BezierPath[] }
  | TextGeometry;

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
  /** Restricciones del nodo (Constraints de Rive), en el orden en que se aplican; ausente = ninguna. */
  constraints?: Constraint[];
  /** Recortes del nodo (ClippingShape de Rive): se intersecan. Ausente = ninguno. Un hueso no se recorta. */
  clips?: Clip[];
}

/**
 * Un recorte: la forma `sourceId` (una forma que no sea texto) recorta al nodo y a todo lo que cuelga de él. Como
 * ClippingShape en Rive, vale el trazado de la forma aunque esté oculta (ocultarla solo evita que se pinte). invert
 * deja visible solo lo de fuera (en Rive se hace con un trazado grande y Even-Odd; aquí es una casilla).
 */
export interface Clip {
  id: string;
  /** Forma que recorta; null = aún sin elegir (no recorta ni se exporta). */
  sourceId: string | null;
  /** Recorta por fuera: se ve lo que queda fuera de la forma. */
  invert: boolean;
  /** ClippingShape.isVisible de Rive: false apaga el recorte sin quitarlo; ausente = activo. */
  enabled?: boolean;
}

/** Distance Constraint de Rive: mantiene el nodo más cerca (closer), más lejos (further) o a una distancia exacta del target. */
export const DISTANCE_MODES = ['closer', 'further', 'exact'] as const;
export type DistanceMode = (typeof DISTANCE_MODES)[number];

/**
 * Restricción con target. Se aplica sobre la transformación de mundo del nodo, después de componer la de su
 * padre con la suya (TransformComponent::updateWorldTransform de Rive). Las distancias son entre los puntos
 * de posición (x, y) de los dos nodos, no entre sus cajas.
 */
export interface DistanceConstraint {
  id: string;
  kind: 'distance';
  /** Nodo del artboard al que se mide la distancia; null = sin target (no hace nada y no se exporta). */
  targetId: string | null;
  /** px. */
  distance: number;
  mode: DistanceMode;
  /** 0..1: cuánto de la corrección se aplica. */
  strength: number;
}

export type Constraint = DistanceConstraint;

/**
 * Parte de un vértice que sigue a un hueso (un Tendon de Rive). tendon es la posición en ShapeSkin.tendons y
 * weight va de 0 a 1; los pesos de un vértice suman 1 y son como mucho 4 (lo que cabe en un Weight de Rive).
 */
export interface BoneWeight {
  tendon: number;
  weight: number;
}

/** Hueso al que está enlazado un trazado y la matriz de mundo que tenía al hacer el Bind (su inversa es la del Tendon). */
export interface SkinTendon {
  boneId: string;
  bind: Matrix;
}

/**
 * Enlace de una forma de trazados a huesos (Skin de Rive). Los vértices deformados salen de
 * mundo-del-hueso × inversa-del-bind-del-hueso × mundo-de-la-forma-al-bind × vértice, mezclado con los pesos.
 */
export interface ShapeSkin {
  /** Matriz local → artboard de la forma al hacer el Bind (xx, yx, xy, yy, tx y ty del Skin). */
  bind: Matrix;
  tendons: SkinTendon[];
  /** Pesos de cada vértice de cada trazado de la forma: weights[trazado][vértice]. */
  weights: BoneWeight[][][];
}

export interface ShapeNode extends NodeBase {
  type: 'shape';
  geometry: Geometry;
  /** Fills y Strokes en orden de pintado: el primero queda detrás. Ver model/paints.ts. */
  paints: ShapePaint[];
  /** Huesos a los que sigue el trazado; ausente = sin Bind. Solo en formas de trazados (BezierPath). */
  skin?: ShapeSkin;
}

export interface GroupNode extends NodeBase {
  type: 'group';
  /** Orden de pintado: el primero se pinta debajo. */
  children: SceneNode[];
}

/**
 * Imagen (Image de Rive): un bitmap del documento (ImageAsset) pintado con el tamaño del propio bitmap.
 * Su esquina superior izquierda es el (0, 0) local, como la caja de una forma; el tamaño en pantalla sale de Scale.
 * width y height son los del bitmap (no se editan): las copias del asset hacen que las cajas no necesiten el documento.
 */
export interface ImageNode extends NodeBase {
  type: 'image';
  /** Asset del documento (AnimDocument.images) con los bytes; varias imágenes pueden compartirlo. */
  assetId: string;
  width: number;
  height: number;
}

/**
 * Hueso (Bone de Rive). Mide `length` px a lo largo de su eje X local y gira alrededor de su origen. Un hueso hijo de
 * otro hueso nace en la punta de su padre: su x vale la longitud del padre y su y es 0 (lo mantiene el modelo); solo el
 * hueso raíz (el que no cuelga de otro hueso) tiene posición propia. Cualquier otro nodo puede ser hijo de un hueso y
 * lo sigue sin deformarse (parenting rígido).
 */
export interface BoneNode extends NodeBase {
  type: 'bone';
  length: number;
  children: SceneNode[];
}

export type SceneNode = ShapeNode | GroupNode | ImageNode | BoneNode;

/** Nodos que contienen otros: un grupo o un hueso. */
export type ContainerNode = GroupNode | BoneNode;

export type Interpolation =
  | { type: 'linear' }
  | { type: 'hold' }
  | { type: 'cubic'; x1: number; y1: number; x2: number; y2: number }
  /** ElasticInterpolator de Rive: oscilación amortiguada con su amplitud, su periodo y el modo (Easing del runtime). */
  | { type: 'elastic'; amplitude: number; period: number; easing: ElasticMode };

/** Ease In, Ease Out o Ease In Out del Elastic (los valores 0, 1 y 2 de Easing en el runtime de Rive). */
export type ElasticMode = 'easeIn' | 'easeOut' | 'easeInOut';

export const ANIMATABLE_PROPERTIES = [
  'x',
  'y',
  'scaleX',
  'scaleY',
  'rotation',
  'opacity',
  'length',
] as const;

/** Lo que de un vértice se anima: su posición y, en los curvos, la rotación y la distancia de cada asa (CubicDetachedVertex de Rive). */
export type VertexChannel = 'x' | 'y' | 'inRotation' | 'inDistance' | 'outRotation' | 'outDistance';

/** Propiedad de un vértice de un trazado: `vertex:<trazado>:<vértice>:<canal>`. Ver model/vertexTracks.ts. */
export type VertexProperty = `vertex:${number}:${number}:${VertexChannel}`;

/** Lo que de una pintura se anima: su color o el grosor (Stroke), y lo de sus efectos. */
export type PaintChannel = 'color' | 'width';
export type EffectChannel = 'trimStart' | 'trimEnd' | 'trimOffset' | 'dashOffset';

/** Propiedad de una pintura (`paint:<pintura>:<canal>`) o de uno de sus efectos (`paint:<pintura>:<efecto>:<canal>`). Ver model/paints.ts. */
export type PaintProperty = `paint:${string}:${PaintChannel}` | `paint:${string}:${string}:${EffectChannel}`;

export type BaseAnimatableProperty = (typeof ANIMATABLE_PROPERTIES)[number];
export type AnimatableProperty = BaseAnimatableProperty | VertexProperty | PaintProperty;
export type ColorProperty = `paint:${string}:color`;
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
  /** Fill del fondo quitado (false); ausente = puesto. El color se conserva para recuperarlo. */
  backgroundEnabled?: boolean;
  /** Cadena de proporción del Size del artboard; ausente = desactivada. */
  lockAspect?: boolean;
  children: SceneNode[];
  animations: Animation[];
  stateMachines: StateMachine[];
  /** View Model asignado (Model en el Inspector de Rive) y su instancia activa; null = sin datos. */
  viewModelId: string | null;
  viewModelInstanceId: string | null;
}

// ---- State Machine (vocabulario y semántica del runtime de Rive) ----

export type StateMachineInput =
  | { id: string; name: string; type: 'boolean'; defaultValue: boolean }
  | { id: string; name: string; type: 'number'; defaultValue: number }
  | { id: string; name: string; type: 'trigger' };

export type InputType = StateMachineInput['type'];
export type InputValue = boolean | number;

export type ConditionOperator = '==' | '!=' | '>' | '>=' | '<' | '<=';

/**
 * Fuente de la condición: una propiedad del View Model del artboard (Data Binding,
 * lo actual en Rive) o un Input de la máquina (legacy).
 */
export type ConditionSource = { propertyId: string; inputId?: undefined } | { inputId: string; propertyId?: undefined };

/**
 * Boolean, String y Enum: == / != contra un valor. Number: los seis operadores.
 * Trigger: sin op ni value.
 */
export type TransitionCondition = ConditionSource & {
  id: string;
  op?: ConditionOperator;
  value?: PropertyValue;
};

/** Duración o exit time: en ms o en % de la animación del estado origen. */
export interface TimeAmount {
  value: number;
  unit: 'ms' | 'percent';
}

export interface StateTransition {
  id: string;
  fromId: string;
  toId: string;
  /** Todas deben cumplirse (AND). Varias transiciones entre los mismos estados dan OR. */
  conditions: TransitionCondition[];
  /** Mezcla entre el estado origen y el destino. 0 = cambio inmediato. */
  duration: TimeAmount;
  /** Si existe, la transición espera a que el origen llegue a ese punto. */
  exitTime?: TimeAmount;
  /** Curva de la mezcla. */
  interpolation: Interpolation;
  /** Allow Exit During Transition de Rive: sin él, la mezcla termina antes de evaluar otra transición. */
  allowExitDuringTransition?: boolean;
}

interface LayerStateBase {
  id: string;
  /** Posición en el Graph (solo editor). */
  position: Vec2;
}

export type LayerState =
  | (LayerStateBase & { kind: 'entry' })
  | (LayerStateBase & { kind: 'anyState' })
  | (LayerStateBase & { kind: 'exit' })
  | (LayerStateBase & { kind: 'animation'; name: string; animationId: string | null; speed: number });

export type LayerStateKind = LayerState['kind'];
export type AnimationLayerState = Extract<LayerState, { kind: 'animation' }>;

export interface StateMachineLayer {
  id: string;
  name: string;
  states: LayerState[];
  /** El orden es la prioridad entre las transiciones que salen de un mismo estado. */
  transitions: StateTransition[];
}

export const LISTENER_EVENTS = ['pointerEnter', 'pointerExit', 'pointerDown', 'pointerUp', 'pointerMove', 'click'] as const;
export type ListenerEvent = (typeof LISTENER_EVENTS)[number];

/** Input Change de Rive (deprecated): Boolean (true, false o toggle), Number (valor fijo) o Trigger (fire). */
export type InputChangeAction =
  | { id: string; inputId: string; type: 'setBoolean'; value: boolean }
  | { id: string; inputId: string; type: 'toggleBoolean' }
  | { id: string; inputId: string; type: 'setNumber'; value: number }
  | { id: string; inputId: string; type: 'fireTrigger' };

/** View Model Change de Rive: fija el valor de una propiedad, alterna un Boolean o dispara un Trigger. */
export type ViewModelChangeAction =
  | { id: string; propertyId: string; type: 'setProperty'; value: PropertyValue }
  | { id: string; propertyId: string; type: 'toggleProperty' }
  | { id: string; propertyId: string; type: 'fireProperty' };

/**
 * Align Target de Rive: lleva el nodo objetivo a la posición del puntero, en el espacio de su padre
 * (con preserveOffset suma solo lo que se ha movido el puntero desde el evento anterior).
 */
export interface AlignTargetAction {
  id: string;
  type: 'alignTarget';
  targetId: string | null;
  preserveOffset: boolean;
}

export type ListenerAction = InputChangeAction | ViewModelChangeAction | AlignTargetAction;

/** Una acción sin id (lo conserva quien la sustituye). */
type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;
export type ListenerActionDraft = WithoutId<ListenerAction>;

export interface StateMachineListener {
  id: string;
  name: string;
  /** Nodo cuya forma (o las de sus hijos, si es un grupo) es la zona de impacto. */
  targetId: string | null;
  event: ListenerEvent;
  actions: ListenerAction[];
}

export interface StateMachine {
  id: string;
  name: string;
  /** Se aplican en orden: la de abajo gana en conflicto. */
  layers: StateMachineLayer[];
  inputs: StateMachineInput[];
  listeners: StateMachineListener[];
}

// ---- Data Binding (View Models de Rive) ----

export const VIEW_MODEL_PROPERTY_TYPES = ['boolean', 'number', 'string', 'trigger', 'enum'] as const;
export type ViewModelPropertyType = (typeof VIEW_MODEL_PROPERTY_TYPES)[number];

/** Enum lleva sus opciones dentro (en Rive los enums se definen aparte y la propiedad los referencia). */
export type ViewModelProperty =
  | { id: string; name: string; type: 'boolean' | 'number' | 'string' | 'trigger' }
  | { id: string; name: string; type: 'enum'; options: string[] };

export type PropertyValue = boolean | number | string;

/** Valores de un View Model: uno por propiedad, salvo los Trigger, que no guardan valor. */
export interface ViewModelInstance {
  id: string;
  name: string;
  values: Record<string, PropertyValue>;
}

/** Plano de datos: las propiedades y sus instancias (cada una con sus valores). */
export interface ViewModel {
  id: string;
  name: string;
  properties: ViewModelProperty[];
  instances: ViewModelInstance[];
}

export const FONT_FORMATS = ['ttf', 'otf', 'woff'] as const;
export type FontFormat = (typeof FONT_FORMATS)[number];

/** Fuente local embebida en el documento (Assets de Rive). */
export interface FontAsset {
  id: string;
  /** Nombre del archivo. */
  name: string;
  /** Familia y peso leídos de la propia fuente. */
  family: string;
  weight: number;
  format: FontFormat;
  /** Contenido del archivo en base64. */
  data: string;
}

export const IMAGE_FORMATS = ['png', 'jpeg', 'webp'] as const;
export type ImageFormat = (typeof IMAGE_FORMATS)[number];

/** Bitmap embebido en el documento (Assets de Rive): el archivo tal cual, sin recodificar. */
export interface ImageAsset {
  id: string;
  /** Nombre del archivo. */
  name: string;
  format: ImageFormat;
  width: number;
  height: number;
  /** Contenido del archivo en base64. */
  data: string;
}

export interface AnimDocument {
  version: 2;
  /** Imágenes embebidas; ausente en los archivos sin imágenes. Los nodos Image las referencian por id. */
  images?: ImageAsset[];
  /** Fuentes embebidas; ausente en los archivos sin fuentes propias. */
  fonts?: FontAsset[];
  /** View Models del archivo; cada artboard elige uno y una de sus instancias. */
  viewModels: ViewModel[];
  artboards: Artboard[];
  /** Interpolación que reciben las keys nuevas (Linear, como en Rive). */
  defaultInterpolation: Interpolation;
}
