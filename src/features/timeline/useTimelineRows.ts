import { useMemo } from 'react';
import { isContainer, walkNodes } from '../../model/tree';
import { paintPropertyOrder } from '../../model/paints';
import { propertyOrder } from '../../model/vertexTracks';
import { ANIMATABLE_PROPERTIES, type Animation, type Artboard, type Keyframe, type SceneNode, type Track } from '../../model/types';

export interface TimelineNodeRow {
  node: SceneNode;
  depth: number;
  tracks: Track[];
  /** Frames con alguna key (para la fila resumen gris). */
  summaryFrames: number[];
  keysByFrame: Map<number, Keyframe[]>;
}

function displayOrder(nodes: SceneNode[], depth: number, out: { node: SceneNode; depth: number }[]): void {
  // Igual que Hierarchy: arriba lo que se pinta encima.
  for (const node of [...nodes].reverse()) {
    out.push({ node, depth });
    if (isContainer(node)) displayOrder(node.children, depth + 1, out);
  }
}

/** Filas del timeline: capas animadas, más la selección para poder keyarla. */
export function useTimelineRows(artboard: Artboard, animation: Animation | null, selection: string[], showOnlySelected: boolean): TimelineNodeRow[] {
  return useMemo(() => {
    const ordered: { node: SceneNode; depth: number }[] = [];
    displayOrder(artboard.children, 0, ordered);
    const tracksByNode = new Map<string, Track[]>();
    for (const track of animation?.tracks ?? []) {
      if (track.keyframes.length === 0) continue;
      tracksByNode.set(track.nodeId, [...(tracksByNode.get(track.nodeId) ?? []), track]);
    }
    const selected = new Set(selection);
    // Selección extendida a descendientes para Show Only Selected sobre grupos.
    const selectedTree = new Set<string>();
    walkNodes(artboard.children, (node) => {
      if (selected.has(node.id) && isContainer(node)) walkNodes(node.children, (child) => selectedTree.add(child.id));
    });
    return ordered
      .filter(({ node }) => {
        const inSelection = selected.has(node.id) || selectedTree.has(node.id);
        if (showOnlySelected) return inSelection;
        return tracksByNode.has(node.id) || selected.has(node.id);
      })
      .map(({ node, depth }) => {
        const order = (property: Track['property']) => paintPropertyOrder(node, property, ANIMATABLE_PROPERTIES.length) ?? propertyOrder(property, ANIMATABLE_PROPERTIES);
        const tracks = (tracksByNode.get(node.id) ?? []).sort((a, b) => order(a.property) - order(b.property));
        const keysByFrame = new Map<number, Keyframe[]>();
        for (const track of tracks) for (const key of track.keyframes) keysByFrame.set(key.frame, [...(keysByFrame.get(key.frame) ?? []), key]);
        return { node, depth, tracks, summaryFrames: [...keysByFrame.keys()].sort((a, b) => a - b), keysByFrame };
      });
  }, [artboard, animation, selection, showOnlySelected]);
}
