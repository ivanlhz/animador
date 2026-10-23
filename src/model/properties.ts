import type { AnimatableProperty, KeyframeValue, Rgba, SceneNode } from './types';
import { parseVertexProperty, readVertexChannel, supportsVertexProperty, writeVertexProperty } from './vertexTracks';

export const SHAPE_ONLY_PROPERTIES: ReadonlySet<AnimatableProperty> = new Set([
  'fillColor',
  'strokeColor',
  'trimStart',
  'trimEnd',
  'trimOffset',
]);

const TRIM_PROPERTIES: ReadonlySet<AnimatableProperty> = new Set(['trimStart', 'trimEnd', 'trimOffset']);

/** Grupos, imágenes y huesos solo animan transform y opacidad (y los huesos, además, su longitud); el texto, además, los colores (Trim Path no, como en Rive). */
export function supportsProperty(node: SceneNode, property: AnimatableProperty): boolean {
  if (parseVertexProperty(property)) return supportsVertexProperty(node, property);
  if (property === 'length') return node.type === 'bone';
  if (node.type !== 'shape') return !SHAPE_ONLY_PROPERTIES.has(property);
  return node.geometry.kind !== 'text' || !TRIM_PROPERTIES.has(property);
}

export function readProperty(node: SceneNode, property: AnimatableProperty): KeyframeValue {
  const vertex = parseVertexProperty(property);
  if (vertex) {
    const path = node.type === 'shape' && node.geometry.kind === 'path' ? node.geometry.paths[vertex.path] : undefined;
    return path && vertex.index < path.vertices.length ? readVertexChannel(path, vertex.index, vertex.channel) : 0;
  }
  const t = node.transform;
  switch (property) {
    case 'x':
      return t.x;
    case 'y':
      return t.y;
    case 'scaleX':
      return t.scaleX;
    case 'scaleY':
      return t.scaleY;
    case 'rotation':
      return t.rotation;
    case 'opacity':
      return t.opacity;
    case 'length':
      return node.type === 'bone' ? node.length : 0;
  }
  if (node.type !== 'shape') return 0;
  switch (property) {
    case 'fillColor':
      return node.fill.paint.kind === 'solid' ? [...node.fill.paint.color] as Rgba : [...node.fill.paint.stops[0].color] as Rgba;
    case 'strokeColor':
      return node.stroke.paint.kind === 'solid' ? [...node.stroke.paint.color] as Rgba : [...node.stroke.paint.stops[0].color] as Rgba;
    case 'trimStart':
      return node.trim.start;
    case 'trimEnd':
      return node.trim.end;
    case 'trimOffset':
      return node.trim.offset;
  }
  return 0;
}

/** Escribe el valor en el nodo (muta). Los colores solo se aplican a pinturas sólidas. */
export function writeProperty(node: SceneNode, property: AnimatableProperty, value: KeyframeValue): void {
  if (!supportsProperty(node, property)) return;
  if (parseVertexProperty(property)) {
    if (node.type === 'shape' && typeof value === 'number') writeVertexProperty(node, property, value);
    return;
  }
  const t = node.transform;
  if (typeof value === 'number') {
    switch (property) {
      case 'x':
        t.x = value;
        return;
      case 'y':
        t.y = value;
        return;
      case 'scaleX':
        t.scaleX = value;
        return;
      case 'scaleY':
        t.scaleY = value;
        return;
      case 'rotation':
        t.rotation = value;
        return;
      case 'opacity':
        t.opacity = value;
        return;
      case 'length':
        if (node.type === 'bone') node.length = Math.max(0, value);
        return;
    }
    if (node.type !== 'shape') return;
    if (property === 'trimStart') node.trim.start = value;
    else if (property === 'trimEnd') node.trim.end = value;
    else if (property === 'trimOffset') node.trim.offset = value;
    return;
  }
  if (node.type !== 'shape') return;
  const paint = property === 'fillColor' ? node.fill.paint : property === 'strokeColor' ? node.stroke.paint : null;
  if (paint?.kind === 'solid') paint.color = [...value] as Rgba;
}
