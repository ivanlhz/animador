// Textos de la sección Colors del artboard (F83), puros para poder probarlos sin pintar.
import type { ColorUse } from '../../model/artboardColors';

const USE_NAMES: Record<ColorUse['kind'], [string, string]> = {
  fill: ['Fill', 'Fills'],
  stroke: ['Stroke', 'Strokes'],
  stop: ['parada de degradado', 'paradas de degradado'],
  background: ['fondo', 'fondo'],
  key: ['key', 'keys'],
};

/** "2 Fills, 1 Stroke y 1 key": de qué se compone el recuento de un color. */
export function describeUses(uses: ColorUse[]): string {
  const counts = new Map<ColorUse['kind'], number>();
  for (const use of uses) counts.set(use.kind, (counts.get(use.kind) ?? 0) + 1);
  const parts = [...counts].map(([kind, n]) => `${n} ${USE_NAMES[kind][n === 1 ? 0 : 1]}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : (parts[0] ?? '');
}

/** Alfa en %; vacío si es 100 %, que es lo normal y no hace falta decirlo. */
export function alphaText(alpha: number): string {
  const percent = Math.round(alpha * 100);
  return percent >= 100 ? '' : `${percent} %`;
}

/** "1 uso" o "N usos". */
export const usesText = (count: number): string => (count === 1 ? '1 uso' : `${count} usos`);
