// Qué propiedades admite cada nodo para una key y con qué valores: nada que el editor no pueda crear llega al documento.
import { isPaintProperty, supportsPaintProperty } from '../src/model/paints';
import { parseVertexProperty, supportsVertexProperty } from '../src/model/vertexTracks';
import type { AnimatableProperty, SceneNode } from '../src/model/types';

const BASE_PROPERTIES = ['x', 'y', 'rotation', 'scaleX', 'scaleY', 'opacity'] as const;
const LIMIT = 1_000_000;
const MAX_ROTATION = 36_000;

/** Las propiedades que ese nodo admite hoy, para el mensaje de error. */
export function validProperties(node: SceneNode): string[] {
  const list: string[] = [...BASE_PROPERTIES];
  if (node.type === 'bone') list.push('length');
  if (node.type === 'shape') {
    for (const paint of node.paints) list.push(`paint:${paint.id}:color`, ...(paint.kind === 'stroke' ? [`paint:${paint.id}:width`] : []));
  }
  return list;
}

function isAllowed(node: SceneNode, property: string): boolean {
  if ((BASE_PROPERTIES as readonly string[]).includes(property)) return true;
  if (property === 'length') return node.type === 'bone';
  if (parseVertexProperty(property)) return supportsVertexProperty(node, property);
  return isPaintProperty(property) && supportsPaintProperty(node, property);
}

/** Lanza un Error legible si la propiedad no existe en el nodo o el valor no es admisible. */
export function validateKeyValue(node: SceneNode, property: string, value: number | number[]): asserts property is AnimatableProperty {
  if (!isAllowed(node, property)) {
    throw new Error(`"${node.name}" (${node.type}) no tiene la propiedad "${property}" (se distinguen mayúsculas). Admite: ${validProperties(node).join(', ')}; y vertex:<trazado>:<vértice>:<canal> en formas de trazados.`);
  }
  const isColor = property.endsWith(':color');
  if (isColor) {
    if (!Array.isArray(value) || !value.every((c) => c >= 0 && c <= 1)) throw new Error('Un color es [r, g, b, a] con cada canal entre 0 y 1.');
    return;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${property} lleva un número finito.`);
  if (property === 'opacity' && (value < 0 || value > 1)) throw new Error('opacity va entre 0 y 1.');
  if (property === 'rotation' && Math.abs(value) > MAX_ROTATION) throw new Error(`rotation va en grados, como mucho ±${MAX_ROTATION}.`);
  if ((property === 'length' || property.endsWith(':width')) && value < 0) throw new Error(`${property} no puede ser negativa.`);
  if (Math.abs(value) > LIMIT) throw new Error(`${property}: el valor no puede pasar de ±${LIMIT}.`);
}
