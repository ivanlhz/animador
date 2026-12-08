// Pivotes de un SVG para animar: un comentario `<!-- pivot: x y (nota) -->` dentro del `<g id>` o un
// `<nombre>.pivots.json` aparte (`{ "id": [x, y] }`). Las coordenadas son las del contenido del grupo.
// Lo usan File > Import SVG y el servidor MCP, para que los dos importen igual.
import type { Vec2 } from '../model/types';

export interface PivotReading {
  pivots: Record<string, Vec2>;
  warnings: string[];
}

const PIVOT_COMMENT = /^\s*pivot\s*:\s*(-?\d*\.?\d+(?:e[-+]?\d+)?)[\s,]+(-?\d*\.?\d+(?:e[-+]?\d+)?)/i;

function isPoint(value: unknown): value is Vec2 {
  return Array.isArray(value) && value.length === 2 && value.every((n) => typeof n === 'number' && Number.isFinite(n));
}

/** Lee los pivotes de los grupos con id. El sidecar manda sobre el comentario; lo que no encaja se devuelve como aviso. */
export function readPivots(svgText: string, sidecar?: Record<string, unknown>): PivotReading {
  const pivots: Record<string, Vec2> = {};
  const warnings: string[] = [];
  const parsed = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const groups = Array.from(parsed.querySelectorAll('g[id]'));

  for (const group of groups) {
    const id = group.getAttribute('id')!;
    const comment = Array.from(group.childNodes).find((node) => node.nodeType === 8 && PIVOT_COMMENT.test(node.nodeValue ?? ''));
    const match = comment && PIVOT_COMMENT.exec(comment.nodeValue ?? '');
    if (!match) continue;
    pivots[id] = [parseFloat(match[1]), parseFloat(match[2])];
    if (group.getAttribute('transform')) warnings.push(`${id}: el grupo lleva transform; su pivote se interpreta en las coordenadas del contenido, no en las del SVG`);
  }

  const ids = new Set(groups.map((g) => g.getAttribute('id')));
  for (const [id, value] of Object.entries(sidecar ?? {})) {
    if (!isPoint(value)) warnings.push(`${id}: el pivote del pivots.json no es [x, y]`);
    else if (!ids.has(id)) warnings.push(`${id}: el pivots.json nombra un grupo que no está en el SVG`);
    else pivots[id] = value;
  }
  return { pivots, warnings };
}
