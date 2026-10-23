// Validación de las pinturas (F85) al abrir un archivo de la v2, y saneado de las pistas que quedaron sin pintura.
import { dropOrphanPaintTracks } from '../model/paints';
import { walkNodes } from '../model/tree';
import type { Artboard, SceneNode } from '../model/types';
import { isLegacyPaintProperty } from './paintsMigration';

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isRgba = (value: unknown) => Array.isArray(value) && value.length === 4 && value.every(isNumber);
const isVec2 = (value: unknown) => Array.isArray(value) && value.length === 2 && value.every(isNumber);
const isStops = (value: unknown) => Array.isArray(value) && value.length > 0 && value.every((stop) => isObject(stop) && isNumber(stop.offset) && isRgba(stop.color));

function isPaint(paint: unknown): boolean {
  if (!isObject(paint)) return false;
  if (paint.kind === 'solid') return isRgba(paint.color);
  if (paint.kind === 'linear') return isVec2(paint.start) && isVec2(paint.end) && isStops(paint.stops);
  return paint.kind === 'radial' && isVec2(paint.center) && isNumber(paint.radius) && isStops(paint.stops);
}

function isEffect(effect: unknown): boolean {
  if (!isObject(effect) || !isId(effect.id)) return false;
  if (effect.kind === 'trim') return isNumber(effect.start) && isNumber(effect.end) && isNumber(effect.offset) && (effect.mode === 'sequential' || effect.mode === 'synced');
  return (
    effect.kind === 'dash' &&
    Array.isArray(effect.dashes) &&
    effect.dashes.every((dash) => isObject(dash) && isNumber(dash.length) && dash.length >= 0 && typeof dash.isPercentage === 'boolean') &&
    isNumber(effect.offset) &&
    typeof effect.offsetIsPercentage === 'boolean'
  );
}

/** Los ids van dentro de `paint:<pintura>:<efecto>:<canal>`: no pueden estar vacíos ni llevar «:». */
const isId = (value: unknown): value is string => typeof value === 'string' && value !== '' && !value.includes(':');

/**
 * Las pinturas de una forma: ids únicos dentro de la forma (y de los efectos dentro de cada pintura), Fill o Stroke con
 * sus campos y efectos con los suyos. Una forma sin pinturas es válida. Un texto no admite efectos: se quitan con una
 * nota (el resto del archivo sigue siendo válido).
 */
export function assertPaints(node: Record<string, unknown>, path: string, notes: string[]): void {
  const fail = (): never => {
    throw new Error(`Pinturas no válidas en ${path}`);
  };
  if (!Array.isArray(node.paints)) return fail();
  const ids = new Set<string>();
  for (const paint of node.paints as unknown[]) {
    if (!isObject(paint) || !isId(paint.id) || ids.has(paint.id) || typeof paint.name !== 'string' || typeof paint.enabled !== 'boolean' || !isPaint(paint.paint) || !Array.isArray(paint.effects)) return fail();
    ids.add(paint.id);
    if (paint.kind === 'stroke') {
      const valid =
        isNumber(paint.width) &&
        paint.width >= 0 &&
        ['butt', 'round', 'square'].includes(paint.cap as string) &&
        ['miter', 'round', 'bevel'].includes(paint.join as string) &&
        typeof paint.transformAffectsStroke === 'boolean';
      if (!valid) return fail();
    } else if (paint.kind !== 'fill') {
      return fail();
    }
    if (!paint.effects.every(isEffect) || new Set(paint.effects.map((effect: { id: string }) => effect.id)).size !== paint.effects.length) return fail();
    if (paint.effects.length > 0 && isObject(node.geometry) && node.geometry.kind === 'text') {
      paint.effects = [];
      notes.push(`${String(node.name)}: un texto no admite efectos de pintura (Trim Path, Dash); se han quitado`);
    }
  }
}

/**
 * Pistas de pintura de un archivo posiblemente escrito a mano: las de una pintura o un efecto que no existen, de un canal
 * que no corresponde o con un nombre de la v1 (`fillColor`...) se quitan con un aviso.
 */
export function sanitizePaintTracks(artboard: Artboard, notes: string[]): void {
  const nodes = new Map<string, SceneNode>();
  walkNodes(artboard.children, (node) => nodes.set(node.id, node));
  for (const animation of artboard.animations) {
    const before = animation.tracks.length;
    animation.tracks = animation.tracks.filter((track) => !isLegacyPaintProperty(track.property));
    const legacy = before - animation.tracks.length;
    const orphans = dropOrphanPaintTracks([animation], nodes);
    if (legacy + orphans > 0) notes.push(`${animation.name} (${artboard.name}): se han quitado ${legacy + orphans} pistas de pintura que no corresponden a ninguna pintura ni efecto de su forma`);
  }
}
