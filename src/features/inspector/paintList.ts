// Helpers puros de la sección Fills and Strokes: orden de la lista en pantalla, parejas de Dash y unidades.
import type { DashEffect, ShapeNode, ShapePaint } from '../../model/types';
import { formatHex } from '../../ui/color';
import { paintColorOf } from '../../model/paints';

type Dash = DashEffect['dashes'][number];

/** La lista como se ve: arriba la pintura que se dibuja delante (la última del modelo). */
export const paintsOnScreen = (shape: Pick<ShapeNode, 'paints'>): ShapePaint[] => [...shape.paints].reverse();

/** Índice del modelo al que va una pintura al subirla o bajarla en pantalla; null si ya está en el extremo. */
export function paintMoveTarget(shape: Pick<ShapeNode, 'paints'>, paintId: string, direction: 'up' | 'down'): number | null {
  const index = shape.paints.findIndex((paint) => paint.id === paintId);
  if (index < 0) return null;
  const target = direction === 'up' ? index + 1 : index - 1;
  return target >= 0 && target < shape.paints.length ? target : null;
}

/** Lo que dice la fila en lugar del HEX: «#E11D48» para un color sólido y el tipo para un degradado. */
export function paintCaption(paint: ShapePaint): string {
  if (paint.paint.kind === 'solid') return formatHex(paintColorOf(paint));
  return paint.paint.kind === 'linear' ? 'Linear' : 'Radial';
}

export interface DashPair {
  dash: Dash;
  /** null si el patrón tiene un solo tramo suelto: el runtime repite el mismo largo como hueco. */
  gap: Dash | null;
}

/** El patrón en parejas de tramo y hueco, como se editan. */
export function dashPairs(effect: Pick<DashEffect, 'dashes'>): DashPair[] {
  const pairs: DashPair[] = [];
  for (let i = 0; i < effect.dashes.length; i += 2) pairs.push({ dash: effect.dashes[i], gap: effect.dashes[i + 1] ?? null });
  return pairs;
}

/** Completa un patrón impar repitiendo el último largo como hueco, para poder editar el hueco sin cambiar lo que se ve. */
function evenDashes(dashes: Dash[]): void {
  if (dashes.length % 2 === 1) dashes.push({ ...dashes[dashes.length - 1] });
}

/** Cambia el largo del tramo (`part` 'dash') o del hueco ('gap') de una pareja. El largo ya viene en la unidad de ese valor. */
export function setDashPartLength(effect: DashEffect, pairIndex: number, part: 'dash' | 'gap', length: number): void {
  evenDashes(effect.dashes);
  const dash = effect.dashes[pairIndex * 2 + (part === 'gap' ? 1 : 0)];
  if (dash) dash.length = Math.max(0, length);
}

/** Pasa el largo de px a % del trazado o al revés. Sin la longitud del trazado no se puede convertir: se parte de un valor de uso corriente. */
export function toggleDashPartUnit(effect: DashEffect, pairIndex: number, part: 'dash' | 'gap'): void {
  evenDashes(effect.dashes);
  const dash = effect.dashes[pairIndex * 2 + (part === 'gap' ? 1 : 0)];
  if (!dash) return;
  dash.isPercentage = !dash.isPercentage;
  dash.length = dash.isPercentage ? 0.1 : 10;
}

export function addDashPair(effect: DashEffect): void {
  evenDashes(effect.dashes);
  const last = effect.dashes[effect.dashes.length - 1];
  effect.dashes.push({ length: last?.length ?? 10, isPercentage: last?.isPercentage ?? false }, { length: last?.length ?? 10, isPercentage: last?.isPercentage ?? false });
}

/** Quita una pareja; el patrón nunca queda vacío. */
export function removeDashPair(effect: DashEffect, pairIndex: number): void {
  if (dashPairs(effect).length <= 1) return;
  evenDashes(effect.dashes);
  effect.dashes.splice(pairIndex * 2, 2);
}

/** El largo como lo muestra el campo: en % es la fracción por 100. */
export const dashLengthShown = (dash: Dash): number => (dash.isPercentage ? dash.length * 100 : dash.length);
export const dashLengthFromShown = (shown: number, isPercentage: boolean): number => (isPercentage ? shown / 100 : shown);

/** El offset del Dash como lo muestra el campo (en % es la fracción por 100) y su paso inverso. */
export const dashOffsetShown = (effect: Pick<DashEffect, 'offset' | 'offsetIsPercentage'>): number => (effect.offsetIsPercentage ? effect.offset * 100 : effect.offset);
export const dashOffsetFromShown = (shown: number, isPercentage: boolean): number => (isPercentage ? shown / 100 : shown);
