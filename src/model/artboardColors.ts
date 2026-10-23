// Colores sólidos de un artboard: dónde se usan y cómo se reemplazan a la vez (F83).
// Es solo edición: lee y escribe los valores que ya existen, no cambia la forma del modelo.
import { findNode, isContainer, walkNodes } from './tree';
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

/** Ids de los nodos seleccionados y de todos sus descendientes: el ámbito de Selected Colors (F84). */
export function scopeNodeIds(artboard: Artboard, selection: readonly string[]): Set<string> {
  const ids = new Set<string>();
  for (const id of selection) {
    const root = findNode(artboard, id);
    if (!root) continue;
    ids.add(root.id);
    walkNodes(isContainer(root) ? root.children : [], (node) => ids.add(node.id));
  }
  return ids;
}

/**
 * Todas las posiciones de color, en el orden del documento: fondo, formas (Fill y Stroke activos, con las paradas de
 * sus degradados) y keys de color de las animaciones. Un Fill o Stroke apagado no se pinta y no cuenta, ni sus keys.
 * Con `selection` solo entran esos nodos y sus descendientes, y el fondo no.
 */
function colorSlots(artboard: Artboard, selection?: readonly string[]): ColorSlot[] {
  const slots: ColorSlot[] = [];
  const scope = selection ? scopeNodeIds(artboard, selection) : null;
  if (!scope && artboard.backgroundEnabled !== false) {
    slots.push({ use: { kind: 'background' }, color: artboard.background, write: (c) => (artboard.background = c) });
  }
  const shapes = new Map<string, SceneNode>();
  walkNodes(artboard.children, (node) => {
    shapes.set(node.id, node);
    if (node.type !== 'shape' || (scope && !scope.has(node.id))) return;
    if (node.fill.enabled) paintSlots(node, 'fill', node.fill.paint, slots);
    if (node.stroke.enabled) paintSlots(node, 'stroke', node.stroke.paint, slots);
  });
  for (const animation of artboard.animations) {
    for (const track of animation.tracks) {
      if (track.property !== 'fillColor' && track.property !== 'strokeColor') continue;
      if (scope && !scope.has(track.nodeId)) continue;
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

/**
 * Colores agrupados por color exacto, de más a menos usos (a igualdad, el que aparece antes). Con `selection`, solo los
 * de esos nodos y sus descendientes.
 */
export function collectColors(artboard: Artboard, selection?: readonly string[]): ColorGroup[] {
  const groups = new Map<string, ColorGroup>();
  for (const { use, color } of colorSlots(artboard, selection)) {
    const key = colorKey(color);
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { key, color: [...color] as Rgba, uses: [], nodeIds: [] }));
    group.uses.push(use);
    if (use.kind !== 'background' && !group.nodeIds.includes(use.nodeId)) group.nodeIds.push(use.nodeId);
  }
  return [...groups.values()].sort((a, b) => b.uses.length - a.uses.length);
}

/**
 * Cambia `from` por `to` (el RGBA entero) en todas sus apariciones (muta el artboard) y devuelve cuántas. El alfa solo
 * cambia si `to` lleva otro: el mismo RGB con otro alfa es otro color y no se toca. No crea keys. Con `selection` solo
 * reemplaza dentro de esos nodos y sus descendientes.
 */
export function replaceColor(artboard: Artboard, from: Rgba, to: Rgba, selection?: readonly string[]): number {
  const fromKey = colorKey(from);
  if (colorKey(to) === fromKey) return 0;
  let count = 0;
  for (const slot of colorSlots(artboard, selection)) {
    if (colorKey(slot.color) !== fromKey) continue;
    slot.write([...to] as Rgba);
    count++;
  }
  return count;
}

/** ¿Sale Selected Colors? Con varios elementos o con un contenedor; una sola forma ya tiene su Fill y su Stroke. */
export function showsSelectedColors(artboard: Artboard, selection: readonly string[]): boolean {
  if (selection.length > 1) return true;
  const node = selection.length === 1 ? findNode(artboard, selection[0]) : null;
  return node !== null && isContainer(node);
}

/** Qué seleccionar para "select matching": las formas que lo usan, o el artboard si solo lo usa el fondo. */
export function selectionOf(group: ColorGroup): { nodeIds: string[]; artboard: boolean } {
  return { nodeIds: group.nodeIds, artboard: group.nodeIds.length === 0 };
}
