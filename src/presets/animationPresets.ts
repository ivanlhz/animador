// Presets de un clic: generan keys normales sobre la capa seleccionada, así que
// después se editan en el timeline como cualquier otra animación.
import { EASING_PRESETS } from '../engine/easing';
import { createAnimation, createId } from '../model/factory';
import { addPaint, createStrokePaint, ensureTrimEffects, firstFill, firstStroke, paintColorOf, paintProperty, trimProperties } from '../model/paints';
import { readProperty, supportsProperty } from '../model/properties';
import { findNode } from '../model/tree';
import type { AnimatableProperty, AnimDocument, Animation, Interpolation, KeyframeValue, LoopMode, Rgba, SceneNode } from '../model/types';
import { extendDuration, upsertKeyframe } from '../model/keyframes';

const ease = (id: string): Interpolation => EASING_PRESETS.find((preset) => preset.id === id)!.interpolation;
const ELASTIC_OUT: Interpolation = { type: 'elastic', amplitude: 1, period: 0.4, easing: 'easeOut' };
const EXPO_OUT: Interpolation = { type: 'cubic', x1: 0.16, y1: 1, x2: 0.3, y2: 1 };
const LIKE_RED: Rgba = [1, 0.23, 0.36, 1];

/** Key relativa al inicio del preset. */
interface PresetKey {
  frame: number;
  value: KeyframeValue;
  interpolation?: Interpolation;
}

type PresetTracks = Partial<Record<AnimatableProperty, PresetKey[]>>;

export interface AnimationPreset {
  id: string;
  label: string;
  hint: string;
  durationFrames: number;
  loop: LoopMode;
  shapeOnly?: boolean;
  /** Usa efectos de pintura (Trim Path): un texto no los tiene. */
  usesEffects?: boolean;
  /** Deja la capa lista para las pistas que el preset anima (muta): por ejemplo, un Stroke y un Trim Path donde no los había. */
  prepare?(node: SceneNode): void;
  /** Construye las keys a partir de los valores de diseño de la capa. */
  build(node: SceneNode): PresetTracks;
}

const num = (node: SceneNode, property: AnimatableProperty) => readProperty(node, property) as number;

/** Mismas keys para scaleX y scaleY, multiplicando la escala de diseño. */
function uniformScale(node: SceneNode, steps: [number, number, Interpolation?][]): PresetTracks {
  const sx = num(node, 'scaleX');
  const sy = num(node, 'scaleY');
  return {
    scaleX: steps.map(([frame, factor, interpolation]) => ({ frame, value: sx * factor, interpolation })),
    scaleY: steps.map(([frame, factor, interpolation]) => ({ frame, value: sy * factor, interpolation })),
  };
}

/** Entrada deslizante: parte desplazada (dx, dy) con un fundido y llega a su sitio. */
function slideIn(id: string, label: string, from: string, dx: number, dy: number): AnimationPreset {
  return {
    id,
    label,
    hint: `Aparece con un fundido deslizándose ${from} hasta su sitio`,
    durationFrames: 30,
    loop: 'oneShot',
    build: (node) => {
      const tracks: PresetTracks = {
        opacity: [
          { frame: 0, value: 0, interpolation: ease('easeOut') },
          { frame: 18, value: num(node, 'opacity') },
        ],
      };
      if (dx !== 0) tracks.x = [{ frame: 0, value: num(node, 'x') + dx, interpolation: EXPO_OUT }, { frame: 30, value: num(node, 'x') }];
      if (dy !== 0) tracks.y = [{ frame: 0, value: num(node, 'y') + dy, interpolation: EXPO_OUT }, { frame: 30, value: num(node, 'y') }];
      return tracks;
    },
  };
}

export const PRESETS: AnimationPreset[] = [
  {
    id: 'fadeSlideIn',
    label: 'Fade + Slide In',
    hint: 'Aparece con un fundido mientras sube 60 px hasta su sitio',
    durationFrames: 36,
    loop: 'oneShot',
    build: (node) => ({
      opacity: [
        { frame: 0, value: 0, interpolation: ease('easeOut') },
        { frame: 28, value: num(node, 'opacity') },
      ],
      y: [
        { frame: 0, value: num(node, 'y') + 60, interpolation: EXPO_OUT },
        { frame: 36, value: num(node, 'y') },
      ],
    }),
  },
  {
    id: 'pop',
    label: 'Pop',
    hint: 'Crece desde cero, se pasa un poco y rebota hasta su tamaño',
    durationFrames: 40,
    loop: 'oneShot',
    build: (node) => ({
      ...uniformScale(node, [
        [0, 0, ease('easeOut')],
        [16, 1.18, ease('easeInOut')],
        [26, 0.93, ease('easeInOut')],
        [34, 1.03, ease('easeInOut')],
        [40, 1],
      ]),
      opacity: [
        { frame: 0, value: 0, interpolation: ease('easeOut') },
        { frame: 8, value: num(node, 'opacity') },
      ],
    }),
  },
  {
    id: 'pulse',
    label: 'Pulse',
    hint: 'Late suavemente en bucle, ideal para llamar la atención',
    durationFrames: 60,
    loop: 'loop',
    build: (node) =>
      uniformScale(node, [
        [0, 1, ease('easeInOut')],
        [30, 1.08, ease('easeInOut')],
        [60, 1],
      ]),
  },
  {
    id: 'shake',
    label: 'Shake',
    hint: 'Sacudida horizontal que se amortigua, típica de un error',
    durationFrames: 36,
    loop: 'oneShot',
    build: (node) => {
      const x = num(node, 'x');
      const offsets = [0, -14, 12, -9, 7, -4, 2, 0];
      return {
        x: offsets.map((offset, i) => ({ frame: Math.round((i * 36) / (offsets.length - 1)), value: x + offset, interpolation: ease('easeInOut') })),
      };
    },
  },
  {
    id: 'spin',
    label: 'Loading Spin',
    hint: 'Giro infinito a velocidad constante para indicadores de carga',
    durationFrames: 60,
    loop: 'loop',
    build: (node) => ({
      rotation: [
        { frame: 0, value: num(node, 'rotation'), interpolation: { type: 'linear' } },
        { frame: 60, value: num(node, 'rotation') + 360 },
      ],
    }),
  },
  {
    id: 'like',
    label: 'Like Heartbeat',
    hint: 'Latido de "me gusta": se encoge, explota, rebota y se pone rojo',
    durationFrames: 40,
    loop: 'oneShot',
    build: (node) => {
      const tracks: PresetTracks = uniformScale(node, [
        [0, 1, ease('easeOut')],
        [6, 0.8, ease('easeOut')],
        [16, 1.3, ease('easeInOut')],
        [24, 0.94, ease('easeInOut')],
        [31, 1.08, ease('easeInOut')],
        [40, 1],
      ]);
      const fill = node.type === 'shape' ? firstFill(node) : undefined;
      if (fill?.paint.kind === 'solid') {
        tracks[paintProperty(fill.id, 'color')] = [
          { frame: 0, value: paintColorOf(fill), interpolation: ease('easeOut') },
          { frame: 10, value: LIKE_RED },
        ];
      }
      return tracks;
    },
  },
  // ---- Entradas ----
  slideIn('slideInLeft', 'Slide In Left', 'desde la izquierda', -120, 0),
  slideIn('slideInRight', 'Slide In Right', 'desde la derecha', 120, 0),
  slideIn('slideInTop', 'Slide In Top', 'desde arriba', 0, -120),
  slideIn('slideInBottom', 'Slide In Bottom', 'desde abajo', 0, 120),
  {
    id: 'zoomIn',
    label: 'Zoom In',
    hint: 'Aparece con un fundido creciendo desde el 30 % hasta su tamaño',
    durationFrames: 24,
    loop: 'oneShot',
    build: (node) => ({
      ...uniformScale(node, [
        [0, 0.3, EXPO_OUT],
        [24, 1],
      ]),
      opacity: [
        { frame: 0, value: 0, interpolation: ease('easeOut') },
        { frame: 14, value: num(node, 'opacity') },
      ],
    }),
  },
  {
    id: 'bounceIn',
    label: 'Bounce In',
    hint: 'Crece desde cero con una oscilación elástica (Elastic de Rive) hasta asentarse',
    durationFrames: 45,
    loop: 'oneShot',
    build: (node) => ({
      ...uniformScale(node, [
        [0, 0, ELASTIC_OUT],
        [45, 1],
      ]),
      opacity: [
        { frame: 0, value: 0, interpolation: ease('easeOut') },
        { frame: 6, value: num(node, 'opacity') },
      ],
    }),
  },
  {
    id: 'dropIn',
    label: 'Drop In',
    hint: 'Cae desde arriba, rebota dos veces y se asienta',
    durationFrames: 48,
    loop: 'oneShot',
    build: (node) => {
      const y = num(node, 'y');
      return {
        y: [
          { frame: 0, value: y - 160, interpolation: ease('easeIn') },
          { frame: 18, value: y, interpolation: ease('easeOut') },
          { frame: 28, value: y - 24, interpolation: ease('easeIn') },
          { frame: 36, value: y, interpolation: ease('easeOut') },
          { frame: 42, value: y - 6, interpolation: ease('easeIn') },
          { frame: 48, value: y },
        ],
        opacity: [
          { frame: 0, value: 0, interpolation: ease('easeOut') },
          { frame: 8, value: num(node, 'opacity') },
        ],
      };
    },
  },
  // ---- Salidas ----
  {
    id: 'fadeOut',
    label: 'Fade Out',
    hint: 'Se desvanece hasta desaparecer',
    durationFrames: 24,
    loop: 'oneShot',
    build: (node) => ({
      opacity: [
        { frame: 0, value: num(node, 'opacity'), interpolation: ease('easeIn') },
        { frame: 24, value: 0 },
      ],
    }),
  },
  {
    id: 'slideOut',
    label: 'Slide Out',
    hint: 'Se desliza 120 px hacia abajo mientras se desvanece',
    durationFrames: 30,
    loop: 'oneShot',
    build: (node) => ({
      y: [
        { frame: 0, value: num(node, 'y'), interpolation: ease('easeIn') },
        { frame: 30, value: num(node, 'y') + 120 },
      ],
      opacity: [
        { frame: 8, value: num(node, 'opacity'), interpolation: ease('easeIn') },
        { frame: 30, value: 0 },
      ],
    }),
  },
  {
    id: 'popOut',
    label: 'Pop Out',
    hint: 'Crece un poco, como cogiendo impulso, y se encoge hasta desaparecer',
    durationFrames: 24,
    loop: 'oneShot',
    build: (node) => ({
      ...uniformScale(node, [
        [0, 1, ease('easeOut')],
        [8, 1.12, ease('easeIn')],
        [24, 0],
      ]),
      opacity: [
        { frame: 12, value: num(node, 'opacity'), interpolation: ease('easeIn') },
        { frame: 24, value: 0 },
      ],
    }),
  },
  {
    id: 'zoomOut',
    label: 'Zoom Out',
    hint: 'Se encoge hasta el 30 % mientras se desvanece',
    durationFrames: 24,
    loop: 'oneShot',
    build: (node) => ({
      ...uniformScale(node, [
        [0, 1, ease('easeIn')],
        [24, 0.3],
      ]),
      opacity: [
        { frame: 0, value: num(node, 'opacity'), interpolation: ease('easeIn') },
        { frame: 24, value: 0 },
      ],
    }),
  },
  // ---- Atención ----
  {
    id: 'wiggle',
    label: 'Wiggle',
    hint: 'Se balancea a los lados y se amortigua, para avisar de algo',
    durationFrames: 36,
    loop: 'oneShot',
    build: (node) => {
      const rotation = num(node, 'rotation');
      const angles = [0, -8, 8, -6, 6, -3, 3, 0];
      return {
        rotation: angles.map((angle, i) => ({ frame: Math.round((i * 36) / (angles.length - 1)), value: rotation + angle, interpolation: ease('easeInOut') })),
      };
    },
  },
  {
    id: 'heartbeat',
    label: 'Heartbeat',
    hint: 'Doble latido y pausa, en bucle',
    durationFrames: 60,
    loop: 'loop',
    build: (node) =>
      uniformScale(node, [
        [0, 1, ease('easeOut')],
        [8, 1.15, ease('easeInOut')],
        [16, 1, ease('easeOut')],
        [24, 1.1, ease('easeInOut')],
        [34, 1, ease('easeInOut')],
        [60, 1],
      ]),
  },
  {
    id: 'float',
    label: 'Float',
    hint: 'Flota suavemente arriba y abajo 8 px, en bucle',
    durationFrames: 120,
    loop: 'loop',
    build: (node) => ({
      y: [
        { frame: 0, value: num(node, 'y'), interpolation: ease('easeInOut') },
        { frame: 60, value: num(node, 'y') - 8, interpolation: ease('easeInOut') },
        { frame: 120, value: num(node, 'y') },
      ],
    }),
  },
  {
    id: 'tada',
    label: 'Tada',
    hint: 'Se encoge, crece y se balancea como una fanfarria',
    durationFrames: 48,
    loop: 'oneShot',
    build: (node) => {
      const rotation = num(node, 'rotation');
      const shakes: [number, number][] = [[0, 0], [6, -3], [12, 3], [18, -3], [24, 3], [30, -3], [36, 3], [42, -3], [48, 0]];
      return {
        ...uniformScale(node, [
          [0, 1, ease('easeInOut')],
          [6, 0.9, ease('easeInOut')],
          [12, 1.1, ease('easeInOut')],
          [42, 1.1, ease('easeInOut')],
          [48, 1],
        ]),
        rotation: shakes.map(([frame, angle]) => ({ frame, value: rotation + angle, interpolation: ease('easeInOut') })),
      };
    },
  },
  {
    id: 'jello',
    label: 'Jello',
    hint: 'Se deforma como gelatina: se estira y se aplasta alternando, amortiguado',
    durationFrames: 40,
    loop: 'oneShot',
    build: (node) => {
      const sx = num(node, 'scaleX');
      const sy = num(node, 'scaleY');
      const steps: [number, number, number][] = [[0, 1, 1], [8, 1.25, 0.75], [14, 0.85, 1.15], [20, 1.1, 0.92], [26, 0.95, 1.04], [32, 1.02, 0.99], [40, 1, 1]];
      return {
        scaleX: steps.map(([frame, fx]) => ({ frame, value: sx * fx, interpolation: ease('easeInOut') })),
        scaleY: steps.map(([frame, , fy]) => ({ frame, value: sy * fy, interpolation: ease('easeInOut') })),
      };
    },
  },
  {
    id: 'drawStroke',
    label: 'Draw Stroke',
    hint: 'Dibuja el contorno con Trim Path y después rellena la forma',
    durationFrames: 80,
    loop: 'oneShot',
    shapeOnly: true,
    usesEffects: true,
    prepare: (node) => {
      if (node.type !== 'shape' || node.geometry.kind === 'text') return;
      const fill = firstFill(node);
      const stroke = firstStroke(node);
      const color = fill?.paint.kind === 'solid' ? fill.paint.color : undefined;
      if (!stroke) addPaint(node, createStrokePaint(color));
      else if (!stroke.enabled) {
        stroke.enabled = true;
        if (color) stroke.paint = { kind: 'solid', color: [...color] as Rgba };
      }
      ensureTrimEffects(node);
    },
    build: (node) => {
      const tracks: PresetTracks = {};
      // Un solo Trim para toda la forma: la misma animación en el de cada pintura.
      if (node.type === 'shape') {
        for (const property of trimProperties(node, 'trimEnd')) {
          tracks[property] = [
            { frame: 0, value: 0, interpolation: ease('easeInOut') },
            { frame: 60, value: 1 },
          ];
        }
      }
      const fill = node.type === 'shape' ? firstFill(node) : undefined;
      if (fill?.enabled && fill.paint.kind === 'solid') {
        const color = paintColorOf(fill);
        const transparent: Rgba = [color[0], color[1], color[2], 0];
        tracks[paintProperty(fill.id, 'color')] = [
          { frame: 0, value: transparent, interpolation: { type: 'hold' } },
          { frame: 56, value: transparent, interpolation: ease('easeOut') },
          { frame: 80, value: color },
        ];
      }
      return tracks;
    },
  },
];

export interface ApplyPresetOptions {
  artboardId: string;
  nodeId: string;
  presetId: string;
  /** new = animación nueva con la duración y el bucle del preset; current = en la animación activa desde el playhead. */
  target: 'new' | 'current';
  animationId?: string;
  playheadFrame: number;
}

/** Solo si la capa admite todas las propiedades que anima (Draw Stroke usa Trim Path, que un texto no tiene), una vez preparada. */
export function presetAppliesTo(preset: AnimationPreset, node: SceneNode): boolean {
  if (preset.shapeOnly && node.type !== 'shape') return false;
  if (preset.usesEffects && node.type === 'shape' && node.geometry.kind === 'text') return false;
  const probe = preset.prepare ? structuredClone(node) : node;
  preset.prepare?.(probe);
  return (Object.keys(preset.build(probe)) as AnimatableProperty[]).every((property) => supportsProperty(probe, property));
}

/** Aplica el preset sobre el borrador del documento (muta). Devuelve la animación usada. */
export function applyPreset(document: AnimDocument, options: ApplyPresetOptions): { animationId: string } {
  const artboard = document.artboards.find((a) => a.id === options.artboardId);
  if (!artboard) throw new Error('Artboard no encontrado');
  const node = findNode(artboard, options.nodeId);
  if (!node) throw new Error('Capa no encontrada');
  const preset = PRESETS.find((p) => p.id === options.presetId);
  if (!preset) throw new Error(`Preset desconocido: ${options.presetId}`);
  if (!presetAppliesTo(preset, node)) throw new Error(`${preset.label} no funciona con esta capa`);

  let animation: Animation | undefined;
  let start = 0;
  if (options.target === 'current') {
    animation = artboard.animations.find((a) => a.id === options.animationId);
    start = Math.max(0, Math.round(options.playheadFrame));
  }
  if (!animation) {
    animation = createAnimation(`${preset.label} - ${node.name}`, { durationFrames: preset.durationFrames, loop: preset.loop });
    animation.workArea.end = preset.durationFrames;
    artboard.animations.push(animation);
    start = 0;
  }

  preset.prepare?.(node);

  const end = start + preset.durationFrames;
  extendDuration(animation, end);
  for (const [property, keys] of Object.entries(preset.build(node)) as [AnimatableProperty, PresetKey[]][]) {
    const track = animation.tracks.find((t) => t.nodeId === node.id && t.property === property);
    if (track) track.keyframes = track.keyframes.filter((k) => k.frame < start || k.frame > end);
    for (const presetKey of keys) {
      upsertKeyframe(animation, node.id, property, {
        id: createId('key'),
        frame: start + presetKey.frame,
        value: presetKey.value,
        interpolation: presetKey.interpolation ?? { type: 'linear' },
      });
    }
  }
  return { animationId: animation.id };
}
