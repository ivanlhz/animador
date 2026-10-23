// Recortes del documento -> ClippingShape del .riv (src/shapes/clipping_shape.cpp de rive-runtime). Cada uno es un
// componente que cuelga del nodo recortado (parentId; recorta a todo lo que cuelga de él) y apunta a la forma que
// recorta (sourceId). Como las restricciones, se escriben detrás de todos los nodos para que la forma ya tenga índice.
//
// Rive no tiene "invertir": la documentación de Rive lo resuelve con un trazado del tamaño del artboard más el de la
// forma en la misma Shape y la regla Even-Odd en el recorte. Aquí se hace solo: para cada forma que recorta por
// fuera se añade, pegado a ella, un Node con una copia oculta de la forma y un rectángulo enorme (withInvertHelpers);
// el ClippingShape apunta a ese Node y usa Even-Odd.
import { activeClips, canBeClipSource } from '../../model/clips';
import { createGroup, createId, createShape } from '../../model/factory';
import { parsePaintProperty } from '../../model/paints';
import { locateNode, walkNodes } from '../../model/tree';
import type { Artboard, GroupNode, SceneNode, ShapeNode } from '../../model/types';
import { invertFramePath } from '../../render/clipping';
import type { RivContext } from './context';
import { rivObject } from './file';

/** FillRule del ClippingShape en rive-runtime: 0 = nonZero, 1 = evenOdd. */
export const CLIP_FILL_RULE = { nonZero: 0, evenOdd: 1 } as const;

/** Sufijo del id de la Shape auxiliar de una forma que recorta por fuera. */
const HELPER_SUFFIX = ':recorte-invertido';

const COPY_SUFFIX = ':copia-para-recortar';

export const invertHelperId = (sourceId: string) => `${sourceId}${HELPER_SUFFIX}`;

/** Propiedades que mueven la forma o recortan su trazado: las que la copia de la fuente tiene que repetir. */
const FOLLOWED_TRANSFORM = new Set(['x', 'y', 'scaleX', 'scaleY', 'rotation']);

const isFollowed = (property: string) => FOLLOWED_TRANSFORM.has(property) || parsePaintProperty(property)?.channel.startsWith('trim') === true;

/**
 * El Node auxiliar de una forma que recorta por fuera: dos formas ocultas y sin trazo, una copia de la fuente (mismo
 * trazado, transformación, restricciones, Bind, relleno y Trim Path, que Rive aplica al trazado del recorte) y otra con
 * el rectángulo enorme. Van en un Node sin transformación para que el ClippingShape recoja las dos (forAll) y las
 * junte en un solo trazado con Even-Odd; el rectángulo no puede ir en la copia porque su Trim Path lo recortaría.
 */
function invertHelper(source: ShapeNode): GroupNode {
  const copy = structuredClone(source);
  copy.id = `${source.id}${COPY_SUFFIX}`;
  copy.name = `${source.name} (copia para recortar)`;
  copy.visible = false;
  for (const paint of copy.paints) if (paint.kind === 'stroke') paint.enabled = false;
  copy.clips = undefined;
  for (const constraint of copy.constraints ?? []) constraint.id = createId('constraint');
  const frame = createShape({ kind: 'path', paths: [invertFramePath()] }, {}, `${source.name} (rectángulo enorme)`);
  frame.visible = false;
  for (const paint of frame.paints) paint.enabled = false;
  const helper = createGroup([copy, frame], {}, `${source.name} (recorte invertido)`);
  helper.id = invertHelperId(source.id);
  return helper;
}

/**
 * El artboard con un Node auxiliar junto a cada forma que recorta por fuera (con las pistas de la forma repetidas en su
 * copia) y los recortes invertidos apuntando a él. Si ningún recorte es invertido devuelve el mismo objeto.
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
        .filter((track) => track.nodeId === sourceId && isFollowed(track.property))
        .map((track) => ({ ...structuredClone(track), nodeId: `${sourceId}${COPY_SUFFIX}`, keyframes: track.keyframes.map((key) => ({ ...structuredClone(key), id: createId('key') })) }));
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
