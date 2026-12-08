// Pivotes de un SVG para animar: un comentario `<!-- pivot: x y (nota) -->` dentro del `<g id>` o un
// `<nombre>.pivots.json` aparte (`{ "id": [x, y] }`). Las coordenadas son las del contenido del grupo.
// Los comentarios los leen File > Import SVG y el servidor MCP; el pivots.json solo el MCP (el selector de archivos
// del navegador no ve el archivo vecino), o su parámetro `pivots`.
import type { Vec2 } from '../model/types';

export interface PivotReading {
  pivots: Record<string, Vec2>;
  warnings: string[];
}

const PIVOT_COMMENT = /^\s*pivot\s*:\s*(-?\d*\.?\d+(?:e[-+]?\d+)?)[\s,]+(-?\d*\.?\d+(?:e[-+]?\d+)?)/i;

/** Todo comentario que empiece por «pivot», esté bien escrito o no. */
const LOOKS_LIKE_PIVOT = /^\s*pivot/i;

function isPoint(value: unknown): value is Vec2 {
  return Array.isArray(value) && value.length === 2 && value.every((n) => typeof n === 'number' && Number.isFinite(n));
}

/**
 * Lee los pivotes de los grupos con id (el SVG como texto o ya parseado). El sidecar manda sobre el comentario;
 * lo que no encaja (comentarios mal escritos, ids que no existen) se devuelve como aviso.
 */
export function readPivots(svg: string | Document, sidecar?: Record<string, unknown>): PivotReading {
  const pivots: Record<string, Vec2> = {};
  const warnings: string[] = [];
  const parsed = typeof svg === 'string' ? new DOMParser().parseFromString(svg, 'image/svg+xml') : svg;
  const groups = Array.from(parsed.querySelectorAll('g[id]'));

  for (const group of groups) {
    const id = group.getAttribute('id')!;
    const comments = Array.from(group.childNodes).filter((node) => node.nodeType === 8 && LOOKS_LIKE_PIVOT.test(node.nodeValue ?? ''));
    for (const bad of comments.filter((node) => !PIVOT_COMMENT.test(node.nodeValue ?? ''))) {
      warnings.push(`${id}: comentario de pivote mal escrito (<!--${bad.nodeValue}-->); el formato es <!-- pivot: x y -->`);
    }
    const match = comments.map((node) => PIVOT_COMMENT.exec(node.nodeValue ?? '')).find((m) => m !== null);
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
