import { isPaintProperty, readPaintProperty, supportsPaintProperty, writePaintProperty } from './paints';
import type { AnimatableProperty, KeyframeValue, SceneNode } from './types';
import { parseVertexProperty, readVertexChannel, supportsVertexProperty, writeVertexProperty } from './vertexTracks';

/**
 * Grupos, imágenes y huesos solo animan transform y opacidad (y los huesos, además, su longitud). Las formas, además,
 * sus pinturas (`paint:`; el texto no admite efectos, como en Rive) y los vértices de sus trazados.
 */
export function supportsProperty(node: SceneNode, property: AnimatableProperty): boolean {
  if (parseVertexProperty(property)) return supportsVertexProperty(node, property);
  if (isPaintProperty(property)) return supportsPaintProperty(node, property);
  if (property === 'length') return node.type === 'bone';
  return true;
}

export function readProperty(node: SceneNode, property: AnimatableProperty): KeyframeValue {
  const vertex = parseVertexProperty(property);
  if (vertex) {
    const path = node.type === 'shape' && node.geometry.kind === 'path' ? node.geometry.paths[vertex.path] : undefined;
    return path && vertex.index < path.vertices.length ? readVertexChannel(path, vertex.index, vertex.channel) : 0;
  }
  if (isPaintProperty(property)) return readPaintProperty(node, property);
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
  return 0;
}

/** Escribe el valor en el nodo (muta). Los colores solo se aplican a pinturas sólidas. */
export function writeProperty(node: SceneNode, property: AnimatableProperty, value: KeyframeValue): void {
  if (!supportsProperty(node, property)) return;
  if (parseVertexProperty(property)) {
    if (node.type === 'shape' && typeof value === 'number') writeVertexProperty(node, property, value);
    return;
  }
  if (isPaintProperty(property)) {
    writePaintProperty(node, property, value);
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
  }
}
