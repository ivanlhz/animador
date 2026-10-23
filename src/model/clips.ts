// Recortes (Clipping de Rive, F79): reglas del modelo. No pinta ni exporta nada.
//
// En Rive un ClippingShape cuelga del nodo recortado y apunta a una forma (sourceId); todo lo que cuelga de ese
// nodo se pinta recortado por el trazado de la forma. Varios recortes se intersecan. Aquí es node.clips.
import { createId } from './factory';
import { findNode, walkNodes } from './tree';
import type { Artboard, Clip, SceneNode, ShapeNode } from './types';

/** Se recorta cualquier nodo menos un hueso. */
export const canBeClipped = (node: SceneNode): boolean => node.type !== 'bone';

/** Recorta una forma que tenga trazado: el texto no (en Rive no es un Shape) ni los grupos (el editor de Rive pide una forma). */
export const canBeClipSource = (node: SceneNode): node is ShapeNode => node.type === 'shape' && node.geometry.kind !== 'text';

/** ¿Puede la forma `sourceId` recortar al nodo `nodeId`? Tiene que existir, ser una forma con trazado y no ser el propio nodo. */
export function clipSourceAllowed(artboard: Artboard, nodeId: string, sourceId: string): boolean {
  if (sourceId === nodeId) return false;
  const source = findNode(artboard, sourceId);
  return source !== null && canBeClipSource(source);
}

export function newClip(): Clip {
  return { id: createId('clip'), sourceId: null, invert: false };
}

/** Los recortes que de verdad recortan: con fuente y no apagados. */
export function activeClips(node: SceneNode): Clip[] {
  return (node.clips ?? []).filter((clip) => clip.sourceId !== null && clip.enabled !== false);
}

/** Quita los recortes cuya fuente está entre los nodos eliminados (un nodo sin recortes queda sin la lista). */
export function pruneClips(artboard: Artboard, removedIds: ReadonlySet<string>): void {
  walkNodes(artboard.children, (node) => {
    if (!node.clips) return;
    const kept = node.clips.filter((clip) => clip.sourceId === null || !removedIds.has(clip.sourceId));
    node.clips = kept.length > 0 ? kept : undefined;
  });
}

/** Ids nuevos para los recortes de una copia; una fuente copiada con ella se sustituye por su copia. */
export function remapClips(nodes: SceneNode[], idMap: ReadonlyMap<string, string>): void {
  walkNodes(nodes, (node) => {
    for (const clip of node.clips ?? []) {
      clip.id = createId('clip');
      if (clip.sourceId !== null) clip.sourceId = idMap.get(clip.sourceId) ?? clip.sourceId;
    }
  });
}

/** Al desagrupar, los hijos heredan el recorte del grupo (el del grupo va primero) con ids propios. */
export function inheritGroupClips(group: SceneNode, child: SceneNode): void {
  if (!group.clips?.length) return;
  child.clips = [...group.clips.map((clip) => ({ ...clip, id: createId('clip') })), ...(child.clips ?? [])];
}
