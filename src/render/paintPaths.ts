// Trazado con el que se pinta cada pintura (F85): el de la forma con la lista ordenada de efectos de la pintura aplicada
// (Trim Path y Dash Path, en su orden; el orden cambia el resultado, docs/rive-flujo.md 5.14).
import { dashPaths, trimPaths } from '../geometry/pathOps';
import type { BezierPath, PaintEffect, ShapePaint } from '../model/types';

/** Los efectos que cuentan en esta pintura: el runtime ignora el Dash en un Fill. */
export function activeEffects(paint: ShapePaint): PaintEffect[] {
  return paint.kind === 'fill' ? paint.effects.filter((effect) => effect.kind !== 'dash') : paint.effects;
}

/** Clave por valores de un efecto: dos pinturas con el mismo efecto comparten su resultado aunque sean efectos distintos. */
export function effectKey(effect: PaintEffect): string {
  if (effect.kind === 'trim') return `t${effect.start},${effect.end},${effect.offset},${effect.mode}`;
  return `d${effect.dashes.map(({ length, isPercentage }) => `${length}${isPercentage ? '%' : ''}`).join('/')},${effect.offset}${effect.offsetIsPercentage ? '%' : ''}`;
}

function applyEffect(paths: BezierPath[], effect: PaintEffect): BezierPath[] {
  return effect.kind === 'trim' ? trimPaths(paths, effect) : dashPaths(paths, effect);
}

/**
 * Resolutor de trazados por pintura sobre un trazado base. Guarda el resultado de cada prefijo de la cadena de efectos:
 * dos pinturas que empiezan igual (o que son iguales) no repiten el cálculo y reciben el mismo array, y el pintor se
 * apoya en esa identidad para no volver a trazar el contexto. Una pintura sin efectos recibe el trazado base.
 */
export function createPaintPaths(base: () => BezierPath[]): (paint: ShapePaint) => BezierPath[] {
  const cache = new Map<string, BezierPath[]>();
  return (paint) => {
    let key = '';
    let paths: BezierPath[] | null = null;
    for (const effect of activeEffects(paint)) {
      key += `${effectKey(effect)};`;
      let next = cache.get(key);
      if (!next) cache.set(key, (next = applyEffect(paths ?? base(), effect)));
      paths = next;
    }
    return paths ?? base();
  };
}

/**
 * Trazados que recortan cuando la forma es fuente de un recorte (F79): la unión de los trazados de todos sus Fill con
 * su Trim, también los apagados (medido en el runtime, 5.14 punto 4). Sin ningún Fill, el trazado entero.
 */
export function clipPaths(fills: readonly ShapePaint[], resolve: (paint: ShapePaint) => BezierPath[], base: () => BezierPath[]): BezierPath[] {
  if (fills.length === 0) return base();
  return [...new Set(fills.map(resolve))].flat();
}
