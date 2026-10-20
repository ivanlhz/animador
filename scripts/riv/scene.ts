// Escenas de scripts/check-riv.mjs: un documento de animador, qué se mira en él y,
// calculado con NUESTRO motor, lo que el runtime oficial debe reproducir.
import { createAnimation, createArtboard, createId, createShape } from '../../src/model/factory';
import { upsertKeyframe } from '../../src/model/keyframes';
import type {
  AnimatableProperty,
  AnimDocument,
  Animation,
  Artboard,
  Geometry,
  Interpolation,
  KeyframeValue,
  Paint,
  Rgba,
  ShapeNode,
  Transform,
} from '../../src/model/types';

export const LINEAR: Interpolation = { type: 'linear' };
export const HOLD: Interpolation = { type: 'hold' };
export const EASE_IN_OUT: Interpolation = { type: 'cubic', x1: 0.42, y1: 0, x2: 0.58, y2: 1 };
export const BACK_OUT: Interpolation = { type: 'cubic', x1: 0.34, y1: 1.56, x2: 0.64, y2: 1 };

/** Un paso de una traza de State Machine: se ejecuta igual en el motor y en el runtime. */
export type Step =
  | { op: 'advance'; seconds: number }
  | { op: 'set'; input: string; value: boolean | number }
  | { op: 'fire'; input: string }
  | { op: 'pointer'; kind: 'move' | 'down' | 'up' | 'leave'; point?: [number, number] };

export type ProbeDef =
  | { kind: 'animation'; animation: string; seconds: number[] }
  | { kind: 'machine'; machine: string; label: string; steps: Step[]; /** Compara también el último estado que informa el runtime (solo máquinas de una layer). */ states?: boolean };

export interface Scene {
  name: string;
  description: string;
  document: AnimDocument;
  probes: ProbeDef[];
  /** Avisos que el exportador debe dar, exactamente (por defecto, ninguno). */
  warnings?: string[];
}

export const BACKGROUND: Rgba = [0.92, 0.92, 0.92, 1];

export function board(name: string, width = 400, height = 300): Artboard {
  const artboard = createArtboard(name, width, height);
  artboard.background = BACKGROUND;
  return artboard;
}

export function documentOf(artboard: Artboard): AnimDocument {
  return { version: 1, viewModels: [], artboards: [artboard], defaultInterpolation: LINEAR };
}

export interface ShapeStyle {
  fill?: Paint | null;
  stroke?: { paint: Paint; width: number; cap?: ShapeNode['stroke']['cap']; join?: ShapeNode['stroke']['join'] } | null;
  trim?: Partial<ShapeNode['trim']>;
}

export const solid = (r: number, g: number, b: number, a = 1): Paint => ({ kind: 'solid', color: [r, g, b, a] });

/** Forma con relleno y trazo explícitos (null = desactivado). */
export function shape(name: string, geometry: Geometry, transform: Partial<Transform>, style: ShapeStyle): ShapeNode {
  const node = createShape(geometry, transform, name);
  if (style.fill === null) node.fill.enabled = false;
  else if (style.fill) node.fill.paint = style.fill;
  if (style.stroke) {
    node.stroke = { enabled: true, paint: style.stroke.paint, width: style.stroke.width, cap: style.stroke.cap ?? 'butt', join: style.stroke.join ?? 'miter' };
  }
  node.trim = { ...node.trim, ...style.trim };
  return node;
}

export function animation(name: string, overrides: Partial<Animation> = {}): Animation {
  return createAnimation(name, { fps: 60, durationFrames: 60, loop: 'loop', ...overrides });
}

/** Key en un frame con la interpolación que rige el tramo que sale de ella. */
export function key(anim: Animation, nodeId: string, property: AnimatableProperty, frame: number, value: KeyframeValue, interpolation: Interpolation = LINEAR): void {
  upsertKeyframe(anim, nodeId, property, { id: createId('key'), frame, value, interpolation });
}
