// Colores sólidos de un artboard: dónde se usan y cómo se reemplazan a la vez (F83).
// Es solo edición: lee y escribe los valores que ya existen, no cambia la forma del modelo.
import { walkNodes } from './tree';
import type { Artboard, Paint, Rgba, SceneNode } from './types';

/** Dónde aparece un color. El fondo no tiene nodo. */
export type ColorUse =
  | { kind: 'fill' | 'stroke'; nodeId: string }
  | { kind: 'stop'; nodeId: string; target: 'fill' | 'stroke'; index: number }
  | { kind: 'background' }
  | { kind: 'key'; nodeId: string; animationId: string; keyId: string };

export interface ColorGroup {
  /** Identidad del color exacto (ver colorKey). */
  key: string;
  color: Rgba;
  uses: ColorUse[];
  /** Formas que lo usan, sin repetir y en el orden del documento. */
  nodeIds: string[];
}

interface ColorSlot {
  use: ColorUse;
  color: Rgba;
  write: (color: Rgba) => void;
}

const PRECISION = 1e6;

/** Dos colores son el mismo si coinciden sus cuatro componentes (a 1e-6, el margen de rgbaEqual). */
export function colorKey(color: Rgba): string {
  return color.map((c) => Math.round(c * PRECISION) / PRECISION).join(',');
}

function paintSlots(node: SceneNode, target: 'fill' | 'stroke', paint: Paint, out: ColorSlot[]): void {
  if (paint.kind === 'solid') {
    out.push({ use: { kind: target, nodeId: node.id }, color: paint.color, write: (c) => (paint.color = c) });
    return;
  }
  paint.stops.forEach((stop, index) => {
    out.push({ use: { kind: 'stop', nodeId: node.id, target, index }, color: stop.color, write: (c) => (stop.color = c) });
  });
}

/**
 * Todas las posiciones de color del artboard, en el orden del documento: fondo, formas (Fill y Stroke activos, con las
 * paradas de sus degradados) y keys de color de las animaciones. Un Fill o Stroke apagado no se pinta y no cuenta,
 * ni sus keys.
 */
function colorSlots(artboard: Artboard): ColorSlot[] {
  const slots: ColorSlot[] = [];
  if (artboard.backgroundEnabled !== false) {
    slots.push({ use: { kind: 'background' }, color: artboard.background, write: (c) => (artboard.background = c) });
  }
  const shapes = new Map<string, SceneNode>();
  walkNodes(artboard.children, (node) => {
    shapes.set(node.id, node);
    if (node.type !== 'shape') return;
    if (node.fill.enabled) paintSlots(node, 'fill', node.fill.paint, slots);
    if (node.stroke.enabled) paintSlots(node, 'stroke', node.stroke.paint, slots);
  });
  for (const animation of artboard.animations) {
    for (const track of animation.tracks) {
      if (track.property !== 'fillColor' && track.property !== 'strokeColor') continue;
      const node = shapes.get(track.nodeId);
      if (node?.type !== 'shape') continue;
      if (!(track.property === 'fillColor' ? node.fill.enabled : node.stroke.enabled)) continue;
      for (const key of track.keyframes) {
        if (typeof key.value === 'number') continue;
        slots.push({ use: { kind: 'key', nodeId: node.id, animationId: animation.id, keyId: key.id }, color: key.value, write: (c) => (key.value = c) });
      }
    }
  }
  return slots;
}

/** Colores del artboard agrupados por color exacto, de más a menos usos (a igualdad, el que aparece antes). */
export function collectColors(artboard: Artboard): ColorGroup[] {
  const groups = new Map<string, ColorGroup>();
  for (const { use, color } of colorSlots(artboard)) {
    const key = colorKey(color);
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { key, color: [...color] as Rgba, uses: [], nodeIds: [] }));
    group.uses.push(use);
    if (use.kind !== 'background' && !group.nodeIds.includes(use.nodeId)) group.nodeIds.push(use.nodeId);
  }
  return [...groups.values()].sort((a, b) => b.uses.length - a.uses.length);
}

/**
 * Cambia `from` por `to` en todas sus apariciones (muta el artboard) y devuelve cuántas. Con keepAlpha cada aparición
 * conserva su alfa y solo cambia el RGB; sin él se aplica el alfa de `to` a todas. No crea keys.
 */
export function replaceColor(artboard: Artboard, from: Rgba, to: Rgba, keepAlpha: boolean): number {
  const fromKey = colorKey(from);
  let count = 0;
  for (const slot of colorSlots(artboard)) {
    if (colorKey(slot.color) !== fromKey) continue;
    const next: Rgba = [to[0], to[1], to[2], keepAlpha ? slot.color[3] : to[3]];
    if (colorKey(next) === fromKey) continue;
    slot.write(next);
    count++;
  }
  return count;
}

/** Qué seleccionar para "select matching": las formas que lo usan, o el artboard si solo lo usa el fondo. */
export function selectionOf(group: ColorGroup): { nodeIds: string[]; artboard: boolean } {
  return { nodeIds: group.nodeIds, artboard: group.nodeIds.length === 0 };
}
