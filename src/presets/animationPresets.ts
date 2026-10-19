// Presets de un clic: generan keys normales sobre la capa seleccionada, así que
// después se editan en el timeline como cualquier otra animación.
import { EASING_PRESETS } from '../engine/easing';
import { createAnimation, createId } from '../model/factory';
import { readProperty, supportsProperty } from '../model/properties';
import { findNode } from '../model/tree';
import type { AnimatableProperty, AnimDocument, Animation, Interpolation, KeyframeValue, LoopMode, Rgba, SceneNode } from '../model/types';
import { upsertKeyframe } from '../model/keyframes';

const ease = (id: string): Interpolation => EASING_PRESETS.find((preset) => preset.id === id)!.interpolation;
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
      if (node.type === 'shape' && node.fill.paint.kind === 'solid') {
        tracks.fillColor = [
          { frame: 0, value: readProperty(node, 'fillColor'), interpolation: ease('easeOut') },
          { frame: 10, value: LIKE_RED },
        ];
      }
      return tracks;
    },
  },
  {
    id: 'drawStroke',
    label: 'Draw Stroke',
    hint: 'Dibuja el contorno con Trim Path y después rellena la forma',
    durationFrames: 80,
    loop: 'oneShot',
    shapeOnly: true,
    build: (node) => {
      const tracks: PresetTracks = {
        trimEnd: [
          { frame: 0, value: 0, interpolation: ease('easeInOut') },
          { frame: 60, value: 1 },
        ],
      };
      if (node.type === 'shape' && node.fill.enabled && node.fill.paint.kind === 'solid') {
        const color = readProperty(node, 'fillColor') as Rgba;
        const transparent: Rgba = [color[0], color[1], color[2], 0];
        tracks.fillColor = [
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

/** Solo si la capa admite todas las propiedades que anima (Draw Stroke usa Trim Path, que un texto no tiene). */
export function presetAppliesTo(preset: AnimationPreset, node: SceneNode): boolean {
  if (preset.shapeOnly && node.type !== 'shape') return false;
  return (Object.keys(preset.build(node)) as AnimatableProperty[]).every((property) => supportsProperty(node, property));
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

  if (preset.id === 'drawStroke' && node.type === 'shape' && !node.stroke.enabled) {
    node.stroke.enabled = true;
    if (node.fill.paint.kind === 'solid') node.stroke.paint = { kind: 'solid', color: [...node.fill.paint.color] as Rgba };
  }

  const end = start + preset.durationFrames;
  animation.durationFrames = Math.max(animation.durationFrames, end);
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
