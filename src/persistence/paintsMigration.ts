// Migración v1 -> v2 de las pinturas (F85): una forma de la v1 llevaba `fill`, `stroke` y un `trim` único; la v2 lleva
// la lista `paints` con los efectos de cada una (docs/f85-plan.md).
//
// Los ids son deterministas para que migrar dos veces el mismo archivo dé lo mismo: `<forma>-fill`, `<forma>-stroke` y
// `<pintura>-trim`. El Trim único se copia en el Fill y en el Stroke (es lo que pintan hoy el Stage y el .riv), con sus
// pistas duplicadas.
import type { KeyframeValue, Paint, PaintProperty, ShapePaint, StrokeCap, StrokeJoin, TrimEffect, TrimMode } from '../model/types';
import { paintProperty } from '../model/paints';

/** Propiedades de pintura de la v1, que ya no existen como tales. */
export const LEGACY_PAINT_PROPERTIES = ['fillColor', 'strokeColor', 'trimStart', 'trimEnd', 'trimOffset'] as const;
export type LegacyPaintProperty = (typeof LEGACY_PAINT_PROPERTIES)[number];

export const isLegacyPaintProperty = (property: unknown): property is LegacyPaintProperty => (LEGACY_PAINT_PROPERTIES as readonly unknown[]).includes(property);

/** Ids que la migración da a las pinturas de una forma y al Trim de cada una. */
export const legacyFillId = (nodeId: string) => `${nodeId}-fill`;
export const legacyStrokeId = (nodeId: string) => `${nodeId}-stroke`;
export const legacyTrimId = (paintId: string) => `${paintId}-trim`;

/** Estilo de una forma en la v1. */
export interface LegacyStyle {
  fill: { enabled: boolean; paint: Paint };
  stroke: { enabled: boolean; paint: Paint; width: number; cap: StrokeCap; join: StrokeJoin };
  trim: { start: number; end: number; offset: number; mode: TrimMode };
}

const isIdentityTrim = (trim: LegacyStyle['trim']) => trim.start === 0 && trim.end === 1 && trim.offset === 0;

/**
 * Las pinturas de una forma de la v1: Fill y Stroke (apagado o no, como estaban), y el Trim en los dos si recorta algo
 * o si se anima (`trimmed`).
 */
export function paintsFromLegacy(nodeId: string, style: LegacyStyle, trimmed: boolean): ShapePaint[] {
  const fillId = legacyFillId(nodeId);
  const strokeId = legacyStrokeId(nodeId);
  const trimOf = (paintId: string): TrimEffect[] =>
    trimmed ? [{ id: legacyTrimId(paintId), kind: 'trim', start: style.trim.start, end: style.trim.end, offset: style.trim.offset, mode: style.trim.mode }] : [];
  return [
    { id: fillId, kind: 'fill', name: 'Fill', enabled: style.fill.enabled, paint: style.fill.paint, effects: trimOf(fillId) },
    {
      id: strokeId,
      kind: 'stroke',
      name: 'Stroke',
      enabled: style.stroke.enabled,
      paint: style.stroke.paint,
      width: style.stroke.width,
      cap: style.stroke.cap,
      join: style.stroke.join,
      transformAffectsStroke: true,
      effects: trimOf(strokeId),
    },
  ];
}

/** Las propiedades de pintura equivalentes a una de la v1 en una forma migrada: el Trim vive en las dos pinturas. */
export function legacyPaintProperties(nodeId: string, property: LegacyPaintProperty): PaintProperty[] {
  const fill = legacyFillId(nodeId);
  const stroke = legacyStrokeId(nodeId);
  switch (property) {
    case 'fillColor':
      return [paintProperty(fill, 'color')];
    case 'strokeColor':
      return [paintProperty(stroke, 'color')];
    default:
      return [fill, stroke].map((paintId) => paintProperty(paintId, property, legacyTrimId(paintId)));
  }
}

// ---- Sobre el JSON del archivo (sin validar todavía) ----

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

interface RawTrack {
  nodeId: string;
  property: string;
  keyframes: { id: string; value: KeyframeValue }[];
}

function walk(nodes: unknown, visit: (node: Json) => void): void {
  if (!Array.isArray(nodes)) return;
  for (const node of nodes) {
    if (!isObject(node)) continue;
    visit(node);
    walk(node.children, visit);
  }
}

/**
 * Pasa a la v2 un artboard del archivo: sus formas (`fill`/`stroke`/`trim` -> `paints`) y las pistas de sus
 * animaciones. Las pistas de pintura de capas que no son formas se quitan (no tenían efecto) y un Trim de texto se
 * descarta; todo ello queda en `notes`. Muta el JSON.
 */
export function migrateArtboardV1(artboard: Json, notes: string[]): void {
  const artboardName = typeof artboard.name === 'string' ? artboard.name : '';
  const animated = new Set<string>();
  const kinds = new Map<string, 'shape' | 'text' | 'other'>();
  const animations = Array.isArray(artboard.animations) ? (artboard.animations as unknown[]).filter(isObject) : [];
  for (const animation of animations) {
    for (const track of Array.isArray(animation.tracks) ? (animation.tracks as RawTrack[]) : []) {
      if (isObject(track) && typeof track.property === 'string' && track.property.startsWith('trim') && Array.isArray(track.keyframes) && track.keyframes.length > 0) animated.add(track.nodeId);
    }
  }

  walk(artboard.children, (node) => {
    const id = typeof node.id === 'string' ? node.id : '';
    if (node.type !== 'shape') {
      kinds.set(id, 'other');
      return;
    }
    const geometry = isObject(node.geometry) ? node.geometry : {};
    const isText = geometry.kind === 'text';
    kinds.set(id, isText ? 'text' : 'shape');
    const { fill, stroke, trim } = node;
    if (!isObject(fill) || !isObject(stroke) || !isObject(trim)) return;
    const style = { fill, stroke, trim } as unknown as LegacyStyle;
    const trimmed = !isText && (animated.has(id) || !isIdentityTrim(style.trim));
    if (isText && !isIdentityTrim(style.trim)) notes.push(`${String(node.name)} (${artboardName}): un texto no tiene Trim Path; el recorte se ha descartado`);
    node.paints = paintsFromLegacy(id, style, trimmed);
    delete node.fill;
    delete node.stroke;
    delete node.trim;
  });

  for (const animation of animations) {
    if (!Array.isArray(animation.tracks)) continue;
    let dropped = 0;
    const tracks: unknown[] = [];
    for (const track of animation.tracks as unknown[]) {
      if (!isObject(track) || !isLegacyPaintProperty(track.property)) {
        tracks.push(track);
        continue;
      }
      const nodeId = String(track.nodeId);
      const kind = kinds.get(nodeId);
      if (kind === undefined || kind === 'other' || (kind === 'text' && track.property.startsWith('trim'))) {
        dropped++;
        continue;
      }
      const targets = legacyPaintProperties(nodeId, track.property);
      targets.forEach((property, index) => {
        // La primera pista conserva los ids de sus keys; la copia (el Trim del Stroke) lleva los suyos derivados.
        const keyframes = Array.isArray(track.keyframes) ? (track.keyframes as Json[]).map((key) => (index === 0 ? key : { ...structuredClone(key), id: `${String(key.id)}-stroke` })) : track.keyframes;
        tracks.push({ ...track, property, keyframes });
      });
    }
    animation.tracks = tracks;
    if (dropped > 0) notes.push(`${String(animation.name)} (${artboardName}): se han quitado ${dropped} pistas de color o de Trim Path que no correspondían a ninguna forma`);
  }
}
