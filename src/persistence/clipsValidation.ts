// Validación de los recortes (F79) al abrir un archivo. Un archivo sin clips (todos los anteriores a F79) pasa tal cual.
import { canBeClipped, clipSourceAllowed } from '../model/clips';
import { walkNodes } from '../model/tree';
import type { Artboard } from '../model/types';

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Cada recorte: id, invert booleano, enabled ausente o booleano, y una forma que exista en el artboard, no sea texto
 * ni el propio nodo (o ninguna). Los huesos no se recortan.
 */
export function assertClips(artboard: Artboard, path: string): void {
  walkNodes(artboard.children, (node) => {
    if (node.clips === undefined) return;
    const valid =
      canBeClipped(node) &&
      Array.isArray(node.clips) &&
      (node.clips as unknown[]).every(
        (clip) =>
          isObject(clip) &&
          typeof clip.id === 'string' &&
          typeof clip.invert === 'boolean' &&
          (clip.enabled === undefined || typeof clip.enabled === 'boolean') &&
          (clip.sourceId === null || (typeof clip.sourceId === 'string' && clipSourceAllowed(artboard, node.id, clip.sourceId))),
      );
    if (!valid) throw new Error(`Recorte no válido en ${path} (${node.name})`);
  });
}
