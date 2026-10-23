// Animaciones del documento -> LinearAnimation con sus KeyedObject, KeyedProperty y keys.
import { paintPropertyLabel, parsePaintProperty } from '../../model/paints';
import { findNode } from '../../model/tree';
import type { Animation, AnimatableProperty, BaseAnimatableProperty, Rgba, Track } from '../../model/types';
import { isTangentChannel, parseVertexProperty } from '../../model/vertexTracks';
import { rgbaToArgb } from './binary';
import type { NodeSlots, RivContext } from './context';
import { findProperty, type RivClassName } from './defs';
import { rivObject, type RivObject } from './file';

const DEG_TO_RAD = Math.PI / 180;

/** InterpolatingKeyFrame: interpolationType. */
export const INTERPOLATION_TYPE = { hold: 0, linear: 1, cubic: 2 } as const;

const LOOP_VALUE = { oneShot: 0, loop: 1, pingPong: 2 } as const;

/** Dónde vive cada propiedad animable en el .riv y cómo se convierte su valor. */
interface Target {
  /** Componentes que la llevan. */
  objects: (slots: NodeSlots) => (number | undefined)[];
  owner: RivClassName;
  property: string;
  scale: number;
  /** Se recorta a 0..1 como hace el motor con Trim Path. */
  clamp?: boolean;
}

const NODE = (property: string, scale = 1): Target => ({ objects: (slots) => [slots.transform], owner: 'Node', property, scale });
const TARGETS: Record<BaseAnimatableProperty, Target> = {
  x: NODE('x'),
  y: NODE('y'),
  scaleX: NODE('scaleX'),
  scaleY: NODE('scaleY'),
  rotation: NODE('rotation', DEG_TO_RAD),
  opacity: NODE('opacity'),
  length: { objects: (slots) => [slots.transform], owner: 'Bone', property: 'length', scale: 1 },
};

/**
 * Un vértice se anima con las propiedades del objeto que lo representa: x e y son de PathVertex (los dos tipos) y las asas,
 * de CubicDetachedVertex (rotación en radianes y distancia, que es como el animador las interpola). El vértice de una
 * pista de asas es cúbico siempre (shapes.ts); si no lo fuera, no hay dónde animarlas y la pista se omite.
 */
function vertexTarget(property: AnimatableProperty): Target | null {
  const vertex = parseVertexProperty(property);
  if (!vertex) return null;
  const cubic = isTangentChannel(vertex.channel);
  return {
    objects: (slots) => {
      const found = slots.vertices?.get(`${vertex.path}:${vertex.index}`);
      return [found && (!cubic || found.cubic) ? found.object : undefined];
    },
    owner: cubic ? 'CubicDetachedVertex' : 'PathVertex',
    property: vertex.channel,
    scale: 1,
  };
}

/**
 * Una pintura se anima en su Fill/Stroke (grosor), en su SolidColor (color) o en el TrimPath de su efecto. Los canales
 * de Dash no se exportan todavía y la pista se omite con aviso.
 */
function paintTarget(property: AnimatableProperty): Target | null {
  const parsed = parsePaintProperty(property);
  if (!parsed) return null;
  const { paintId, effectId, channel } = parsed;
  if (effectId === null) {
    return channel === 'color'
      ? { objects: (slots) => [slots.paints?.get(paintId)?.color], owner: 'SolidColor', property: 'colorValue', scale: 1 }
      : { objects: (slots) => [slots.paints?.get(paintId)?.object], owner: 'Stroke', property: 'thickness', scale: 1 };
  }
  const trimProperty = channel === 'trimStart' ? 'start' : channel === 'trimEnd' ? 'end' : channel === 'trimOffset' ? 'offset' : null;
  if (!trimProperty) return { objects: () => [], owner: 'TrimPath', property: 'start', scale: 1 };
  return { objects: (slots) => [slots.effects?.get(`${paintId}:${effectId}`)], owner: 'TrimPath', property: trimProperty, scale: 1, clamp: trimProperty !== 'offset' };
}

const targetOf = (property: AnimatableProperty): Target => vertexTarget(property) ?? paintTarget(property) ?? TARGETS[property as BaseAnimatableProperty];

/** x e y del hueso raíz son propiedades de RootBone, no de Node: llevan otra clave en el fichero. */
const ownerOf = (target: Target, slots: NodeSlots, property: string): RivClassName => (slots.bone === 'root' && (property === 'x' || property === 'y') ? 'RootBone' : target.owner);

/** Un Trim de un Stroke apagado no se escribe en el .riv (no se ve; el de un Fill apagado sí, porque recorta): su pista se omite sin avisar. */
function hiddenPaintTrim(slots: NodeSlots, property: string): boolean {
  const parsed = parsePaintProperty(property);
  const paint = parsed ? slots.paints?.get(parsed.paintId) : undefined;
  return paint !== undefined && !paint.writesTrim && parsed!.effectId !== null && parsed!.channel.startsWith('trim');
}

/** Nombre de la pista en un aviso: las de pintura llevan el nombre de la pintura, no sus ids. */
const trackLabel = (ctx: RivContext, track: Track): string => {
  const node = findNode(ctx.artboard, track.nodeId);
  return (node && paintPropertyLabel(node, track.property)) ?? track.property;
};

export function exportAnimation(ctx: RivContext, animation: Animation): RivObject[] {
  const objects: RivObject[] = [
    rivObject('LinearAnimation', {
      name: animation.name,
      fps: animation.fps,
      duration: animation.durationFrames,
      speed: animation.speed,
      loopValue: LOOP_VALUE[animation.loop],
      enableWorkArea: animation.workArea.enabled,
      workStart: animation.workArea.start,
      workEnd: animation.workArea.end,
    }),
  ];
  const byNode = new Map<string, Track[]>();
  for (const track of animation.tracks) {
    if (track.keyframes.length === 0) continue;
    byNode.set(track.nodeId, [...(byNode.get(track.nodeId) ?? []), track]);
  }
  for (const [nodeId, tracks] of byNode) {
    const slots = ctx.slots.get(nodeId);
    if (!slots) continue;
    const keyed = new Map<number, RivObject[]>();
    for (const track of tracks) {
      const target = targetOf(track.property);
      const ids = target.objects(slots).filter((id): id is number => id !== undefined);
      if (ids.length === 0) {
        // Una pista de vértice sin vértice (el trazado cambió) es un resto, no algo que el usuario deba arreglar: se omite sin avisar.
        if (parsePaintProperty(track.property)?.channel === 'dashOffset') ctx.warn(`${animation.name}: la pista ${trackLabel(ctx, track)} no se exporta: el Dash todavía no se exporta al .riv`);
        else if (!parseVertexProperty(track.property) && !hiddenPaintTrim(slots, track.property)) ctx.warn(`${animation.name}: la pista ${trackLabel(ctx, track)} no se exporta: el nodo no tiene un color sólido ni un Trim Path al que aplicarla`);
        continue;
      }
      const propertyKey = findProperty(ownerOf(target, slots, target.property), target.property).key;
      const frames = keyframes(ctx, animation, track, target);
      for (const id of ids) {
        const list = keyed.get(id) ?? [];
        list.push(rivObject('KeyedProperty', { propertyKey }), ...frames);
        keyed.set(id, list);
      }
    }
    for (const [objectId, list] of keyed) objects.push(rivObject('KeyedObject', { objectId }), ...list);
  }
  return objects;
}

function keyframes(ctx: RivContext, animation: Animation, track: Track, target: Target): RivObject[] {
  return track.keyframes.map((key) => {
    // KeyFrame.frame es un uint: las keys entre fotogramas se redondean.
    const frame = Math.round(key.frame);
    if (frame !== key.frame) ctx.warn(`${animation.name}: key en el frame ${key.frame} redondeada a ${frame}`);
    const interpolation = { interpolationType: INTERPOLATION_TYPE[key.interpolation.type === 'elastic' ? 'cubic' : key.interpolation.type], interpolatorId: ctx.interpolatorFor(key.interpolation) };
    if (typeof key.value !== 'number') return rivObject('KeyFrameColor', { frame, value: rgbaToArgb(key.value as Rgba), ...interpolation });
    const value = target.clamp ? Math.min(1, Math.max(0, key.value)) : key.value;
    if (value !== key.value) ctx.warn(`${animation.name}: ${trackLabel(ctx, track)} fuera de 0..1 en el frame ${key.frame}; se recorta a ${value}`);
    return rivObject('KeyFrameDouble', { frame, value: value * target.scale, ...interpolation });
  });
}
