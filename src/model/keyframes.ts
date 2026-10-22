// Edición de keys sobre un borrador de animación (muta).
import { createId } from './factory';
import type { AnimatableProperty, Animation, Interpolation, Keyframe, KeyframeValue, Track } from './types';

export function findTrack(animation: Animation, nodeId: string, property: AnimatableProperty): Track | undefined {
  return animation.tracks.find((t) => t.nodeId === nodeId && t.property === property);
}

export function sortKeyframes(track: Track): void {
  track.keyframes.sort((a, b) => a.frame - b.frame);
}

/**
 * Regla única de duración: la animación llega al menos hasta su última key. Solo
 * crece (mover keys atrás o borrarlas no la acorta). Si la Work Area acababa en el
 * final anterior, su final acompaña para que el tramo nuevo también se reproduzca.
 */
export function ensureDurationCoversKeys(animation: Animation): boolean {
  let last = 0;
  for (const track of animation.tracks) for (const key of track.keyframes) last = Math.max(last, key.frame);
  return extendDuration(animation, last);
}

/** Alarga la duración hasta `frame` si no llega (nunca la acorta), con la Work Area como en ensureDurationCoversKeys. */
export function extendDuration(animation: Animation, frame: number): boolean {
  if (frame <= animation.durationFrames) return false;
  const { workArea } = animation;
  if (workArea.enabled && workArea.end >= animation.durationFrames) workArea.end = frame;
  animation.durationFrames = frame;
  return true;
}

/** Inserta la key o sustituye el valor de la que ya hay en ese frame (conserva su interpolación). */
export function upsertKeyframe(animation: Animation, nodeId: string, property: AnimatableProperty, keyframe: Keyframe): Keyframe {
  let track = findTrack(animation, nodeId, property);
  if (!track) {
    track = { nodeId, property, keyframes: [] };
    animation.tracks.push(track);
  }
  const existing = track.keyframes.find((k) => k.frame === keyframe.frame);
  if (existing) {
    existing.value = keyframe.value;
    return existing;
  }
  track.keyframes.push(keyframe);
  sortKeyframes(track);
  ensureDurationCoversKeys(animation);
  return keyframe;
}

export function removeKeyframes(animation: Animation, keyIds: ReadonlySet<string>): void {
  for (const track of animation.tracks) track.keyframes = track.keyframes.filter((k) => !keyIds.has(k.id));
  animation.tracks = animation.tracks.filter((t) => t.keyframes.length > 0);
}

/**
 * Desplaza keys en frames enteros (snap). Si una key cae sobre otra de la misma
 * pista, la que se mueve gana.
 */
export function moveKeyframes(animation: Animation, keyIds: ReadonlySet<string>, delta: number): void {
  const step = Math.round(delta);
  if (step === 0) return;
  for (const track of animation.tracks) {
    const moving = track.keyframes.filter((k) => keyIds.has(k.id));
    if (moving.length === 0) continue;
    const targetFrames = new Set(moving.map((k) => Math.max(0, k.frame + step)));
    track.keyframes = track.keyframes.filter((k) => keyIds.has(k.id) || !targetFrames.has(k.frame));
    for (const key of moving) key.frame = Math.max(0, key.frame + step);
    sortKeyframes(track);
  }
  ensureDurationCoversKeys(animation);
}

/** Una key copiada: a qué pista pertenecía y cuántos frames después de la primera copiada estaba. */
export interface KeyClipEntry {
  nodeId: string;
  property: AnimatableProperty;
  offset: number;
  value: KeyframeValue;
  interpolation: Interpolation;
}

export interface KeyClip {
  entries: KeyClipEntry[];
}

/** Copia las keys indicadas con frames relativos a la más temprana. null si no hay ninguna. */
export function copyKeyframes(animation: Animation, keyIds: ReadonlySet<string>): KeyClip | null {
  const found: { track: Track; key: Keyframe }[] = [];
  for (const track of animation.tracks) for (const key of track.keyframes) if (keyIds.has(key.id)) found.push({ track, key });
  if (found.length === 0) return null;
  const first = Math.min(...found.map(({ key }) => key.frame));
  return {
    entries: found.map(({ track, key }) => ({
      nodeId: track.nodeId,
      property: track.property,
      offset: key.frame - first,
      value: structuredClone(key.value),
      interpolation: structuredClone(key.interpolation),
    })),
  };
}

/** Frame de la última key de la lista (para duplicar justo después). */
export function lastKeyFrame(animation: Animation, keyIds: ReadonlySet<string>): number {
  let last = 0;
  for (const track of animation.tracks) for (const key of track.keyframes) if (keyIds.has(key.id)) last = Math.max(last, key.frame);
  return last;
}

/**
 * Pega el clip con la primera key en atFrame. `resolveNode` decide a qué capa va cada entrada
 * (null = omitirla). Una key ya existente en el mismo frame de la pista se sustituye entera
 * (valor e interpolación). Devuelve los ids de las keys creadas y cuántas entradas se omitieron.
 */
export function pasteKeyframes(animation: Animation, clip: KeyClip, atFrame: number, resolveNode: (entry: KeyClipEntry) => string | null): { created: string[]; skipped: number } {
  const created: string[] = [];
  let skipped = 0;
  for (const entry of clip.entries) {
    const nodeId = resolveNode(entry);
    if (nodeId === null) {
      skipped++;
      continue;
    }
    let track = findTrack(animation, nodeId, entry.property);
    if (!track) {
      track = { nodeId, property: entry.property, keyframes: [] };
      animation.tracks.push(track);
    }
    const frame = Math.max(0, Math.round(atFrame) + entry.offset);
    track.keyframes = track.keyframes.filter((k) => k.frame !== frame);
    const key: Keyframe = { id: createId('key'), frame, value: structuredClone(entry.value), interpolation: structuredClone(entry.interpolation) };
    track.keyframes.push(key);
    sortKeyframes(track);
    created.push(key.id);
  }
  ensureDurationCoversKeys(animation);
  return { created, skipped };
}
