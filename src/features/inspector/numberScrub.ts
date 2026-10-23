/** Funciones puras de los campos numéricos: arrastre, flechas, rueda y repetición del stepper. */

/** Píxeles de arrastre que valen un paso. */
export const PIXELS_PER_STEP = 2;
/** Espera antes de que un stepper pulsado empiece a repetir. */
export const HOLD_DELAY_MS = 400;
/** Unidades de rueda que valen un paso (una muesca de ratón en Chrome son 100). */
const WHEEL_UNITS_PER_STEP = 100;
const MAX_DIGITS = 6;

export interface Modifiers {
  shiftKey: boolean;
  ctrlKey: boolean;
}

export interface TickOptions {
  step: number;
  /** Factor de los modificadores (modifierFactor). */
  factor: number;
  decimals: number;
  min?: number;
  max?: number;
}

/** Suma 0 para que -0 no llegue nunca a un campo. */
const clean = (value: number) => value + 0;

export function decimalsOf(value: number): number {
  const text = String(Number(value.toFixed(MAX_DIGITS)));
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : text.length - dot - 1;
}

export function roundTo(value: number, digits: number): number {
  const scale = 10 ** digits;
  return clean(Math.round(value * scale) / scale);
}

export function clampValue(value: number, min?: number, max?: number): number {
  return Math.min(max ?? Infinity, Math.max(min ?? -Infinity, value));
}

/** Shift acelera x10, Ctrl afina x0,1 (el teclado es español: no se usa AltGr) y los dos juntos se anulan. */
export function modifierFactor({ shiftKey, ctrlKey }: Modifiers): number {
  return (shiftKey ? 10 : 1) * (ctrlKey ? 0.1 : 1);
}

/** Tamaño de un paso. Un campo entero nunca baja de 1. */
export function stepSize(step: number, factor: number, decimals: number): number {
  const raw = step * factor;
  if (decimals === 0) return Math.max(1, Math.round(raw));
  return roundTo(raw, Math.max(decimals, decimalsOf(step)) + (factor < 1 ? 1 : 0));
}

/** Aplica `ticks` pasos (con signo) a un valor, redondeando a la precisión del campo y respetando min y max. */
export function applyTicks(value: number, ticks: number, { step, factor, decimals, min, max }: TickOptions): number {
  if (ticks === 0) return value;
  const size = stepSize(step, factor, decimals);
  const digits = decimals === 0 ? 0 : Math.min(MAX_DIGITS, Math.max(decimals, decimalsOf(size)));
  return clampValue(roundTo(value + ticks * size, digits), min, max);
}

/** Pasos enteros que caben en los píxeles acumulados y los píxeles que sobran. */
export function takeTicks(pixels: number): { ticks: number; rest: number } {
  const ticks = Math.trunc(pixels / PIXELS_PER_STEP);
  return { ticks: clean(ticks), rest: clean(pixels - ticks * PIXELS_PER_STEP) };
}

/** Igual para la rueda: hacia arriba (deltaY negativo) suma. */
export function wheelTicks(rest: number, deltaY: number): { ticks: number; rest: number } {
  const total = rest - deltaY;
  const ticks = Math.trunc(total / WHEEL_UNITS_PER_STEP);
  return { ticks: clean(ticks), rest: clean(total - ticks * WHEEL_UNITS_PER_STEP) };
}

/** Repetición de un stepper mantenido: el intervalo baja y el salto crece con cada repetición. */
export function repeatSchedule(count: number): { interval: number; multiplier: number } {
  const interval = Math.max(30, 140 - count * 5);
  const multiplier = count >= 60 ? 10 : count >= 30 ? 5 : count >= 15 ? 2 : 1;
  return { interval, multiplier };
}
