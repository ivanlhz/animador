// Restricciones del documento -> constraints del .riv. Cada una es un componente del artboard que
// cuelga del nodo que restringe (parentId) y apunta a su target (targetId); Rive las aplica en el
// orden de la lista (TransformComponent::addConstraint), así que se escriben en el del modelo.
import type { DistanceMode } from '../../model/types';
import { walkNodes } from '../../model/tree';
import type { RivContext } from './context';
import { rivObject } from './file';

/** DistanceConstraint::Mode de rive-runtime. */
const DISTANCE_MODE: Record<DistanceMode, number> = { closer: 0, further: 1, exact: 2 };

/**
 * Se añaden detrás de todos los nodos: así el target ya tiene índice aunque esté más abajo en la jerarquía.
 * Una restricción sin target, o con uno que no se exporta, se omite con aviso (Rive la rechaza si no tiene target).
 */
export function addConstraints(ctx: RivContext): void {
  walkNodes(ctx.artboard.children, (node) => {
    const constrained = ctx.slots.get(node.id)?.transform;
    for (const constraint of node.constraints ?? []) {
      const target = constraint.targetId ? ctx.slots.get(constraint.targetId)?.transform : undefined;
      if (constrained === undefined || target === undefined) {
        ctx.warn(`${node.name}: la restricción de distancia no tiene un target exportado; se omite`);
        continue;
      }
      ctx.add(rivObject('DistanceConstraint', { name: 'Distance', parentId: constrained, targetId: target, distance: constraint.distance, modeValue: DISTANCE_MODE[constraint.mode], strength: constraint.strength }));
    }
  });
}
