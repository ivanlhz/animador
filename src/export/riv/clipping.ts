// Recortes del documento -> ClippingShape del .riv (src/shapes/clipping_shape.cpp de rive-runtime). Cada uno es un
// componente que cuelga del nodo recortado (parentId; recorta a todo lo que cuelga de él) y apunta a la forma que
// recorta (sourceId). Como las restricciones, se escriben detrás de todos los nodos para que la forma ya tenga índice.
//
// Rive no tiene "invertir": la documentación de Rive lo resuelve con un trazado del tamaño del artboard más el de la
// forma en la misma Shape y la regla Even-Odd en el recorte. Aquí se hace solo: para cada forma que recorta por
// fuera se añade, pegada a ella, una Shape sin relleno ni trazo con su mismo trazado más un rectángulo enorme
// (withInvertHelpers); el ClippingShape apunta a esa Shape y usa Even-Odd.
import { geometryToPaths } from '../../geometry/shapes';
import { activeClips, canBeClipSource } from '../../model/clips';
import { createId } from '../../model/factory';
import { locateNode, walkNodes } from '../../model/tree';
import type { Artboard, BezierPath, SceneNode, ShapeNode } from '../../model/types';
import { invertFramePath } from '../../render/clipping';
import type { RivContext } from './context';
import { rivObject } from './file';

/** FillRule del ClippingShape en rive-runtime: 0 = nonZero, 1 = evenOdd. */
export const CLIP_FILL_RULE = { nonZero: 0, evenOdd: 1 } as const;

/** Propiedades que mueven una forma en el espacio de su padre: las que la Shape auxiliar tiene que repetir. */
const FOLLOWED_PROPERTIES = new Set(['x', 'y', 'scaleX', 'scaleY', 'rotation']);

/** Sufijo del id de la Shape auxiliar de una forma que recorta por fuera. */
const HELPER_SUFFIX = ':recorte-invertido';

export const invertHelperId = (sourceId: string) => `${sourceId}${HELPER_SUFFIX}`;

/** Copia de la forma lista para recortar: mismo trazado (y mismos huesos y restricciones) más el rectángulo enorme, sin pintar nada. */
function invertHelper(source: ShapeNode): ShapeNode {
  const helper = structuredClone(source);
  helper.id = invertHelperId(source.id);
  helper.name = `${source.name} (recorte invertido)`;
  helper.fill.enabled = false;
  helper.stroke.enabled = false;
  helper.trim = { start: 0, end: 1, offset: 0, mode: 'synced' };
  helper.clips = undefined;
  const paths: BezierPath[] = source.geometry.kind === 'path' ? source.geometry.paths : geometryToPaths(source.geometry);
  helper.geometry = { kind: 'path', paths: [...paths, invertFramePath()] };
  // El rectángulo enorme sigue al primer hueso: cualquier peso vale, sigue siendo enorme.
  if (helper.skin) helper.skin.weights = [...helper.skin.weights, invertFramePath().vertices.map(() => [{ tendon: 0, weight: 1 }])];
  for (const constraint of helper.constraints ?? []) constraint.id = createId('constraint');
  return helper;
}

/**
 * El artboard con una Shape auxiliar junto a cada forma que recorta por fuera (con sus pistas de movimiento
 * repetidas) y los recortes invertidos apuntando a ella. Si ningún recorte es invertido devuelve el mismo objeto.
 */
export function withInvertHelpers(artboard: Artboard): Artboard {
  const wanted = new Set<string>();
  walkNodes(artboard.children, (node) => {
    for (const clip of activeClips(node)) if (clip.invert) wanted.add(clip.sourceId!);
  });
  if (wanted.size === 0) return artboard;
  const copy = structuredClone(artboard);
  for (const sourceId of wanted) {
    const location = locateNode(copy, sourceId);
    if (!location || !canBeClipSource(location.node)) continue;
    const helper = invertHelper(location.node);
    location.siblings.splice(location.index + 1, 0, helper);
    for (const animation of copy.animations) {
      const tracks = animation.tracks
        .filter((track) => track.nodeId === sourceId && FOLLOWED_PROPERTIES.has(track.property))
        .map((track) => ({ ...structuredClone(track), nodeId: helper.id, keyframes: track.keyframes.map((key) => ({ ...structuredClone(key), id: createId('key') })) }));
      animation.tracks.push(...tracks);
    }
  }
  walkNodes(copy.children, (node) => {
    for (const clip of node.clips ?? []) if (clip.invert && clip.sourceId !== null && wanted.has(clip.sourceId)) clip.sourceId = invertHelperId(clip.sourceId);
  });
  return copy;
}

export function addClips(ctx: RivContext): void {
  walkNodes(ctx.artboard.children, (node: SceneNode) => {
    const clipped = ctx.slots.get(node.id)?.transform;
    for (const clip of node.clips ?? []) {
      if (clip.sourceId === null) {
        ctx.warn(`${node.name}: un recorte no tiene forma elegida; se omite`);
        continue;
      }
      const source = ctx.slots.get(clip.sourceId)?.transform;
      if (clipped === undefined || source === undefined) {
        ctx.warn(`${node.name}: la forma que recorta no se exporta; se omite el recorte`);
        continue;
      }
      ctx.add(rivObject('ClippingShape', { name: 'Clip', parentId: clipped, sourceId: source, fillRule: clip.invert ? CLIP_FILL_RULE.evenOdd : undefined, isVisible: clip.enabled === false ? false : undefined }));
    }
  });
}
