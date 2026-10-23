/** Funciones puras de los campos numéricos: arrastre, flechas, rueda y repetición del stepper. */

/** Píxeles de arrastre que valen un paso. */
export const PIXELS_PER_STEP = 2;
/** Píxeles que hay que mover el ratón antes de que sea un arrastre (y no un clic). */
export const DRAG_THRESHOLD_PX = PIXELS_PER_STEP;
/** Espera antes de que un stepper pulsado empiece a repetir. */
export const HOLD_DELAY_MS = 400;
/** Píxeles de rueda acumulados que valen un paso. */
const WHEEL_PIXELS_TO_STEP = 40;
/** Ancho mínimo del input para enseñar steppers: ocho cifras de 15 px caben en lo que deja libre el stepper. */
const MIN_INPUT_FOR_STEPPERS = 96;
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

/**
 * Pasos de un evento de rueda. Con deltaMode de línea o de página cada evento es una muesca: un paso. En píxeles
 * el navegador reparte la muesca según la escala de pantalla (100 a escala 1, ~67 a 1,5, 50 a 2), así que se
 * acumula hasta WHEEL_PIXELS_TO_STEP y entonces es un paso y se vacía el acumulador: una muesca da siempre un
 * paso, y un trackpad (deltas de pocas unidades) solo avanza un paso cada vez que junta ese umbral.
 * Hacia arriba (deltaY negativo) suma.
 */
export function wheelTicks(rest: number, deltaY: number, deltaMode = 0): { ticks: number; rest: number } {
  if (deltaY === 0) return { ticks: 0, rest };
  if (deltaMode !== 0) return { ticks: clean(-Math.sign(deltaY)), rest: 0 };
  const total = rest - deltaY;
  if (Math.abs(total) < WHEEL_PIXELS_TO_STEP) return { ticks: 0, rest: total };
  return { ticks: Math.sign(total), rest: 0 };
}

/** El stepper tapa unos 22 px del input: solo hay sitio si el texto de un número largo cabe a su izquierda. */
export function hasRoomForSteppers(inputWidth: number): boolean {
  return inputWidth >= MIN_INPUT_FOR_STEPPERS;
}

/** Decide si lo escrito es una edición: Enter siempre lo es; al salir solo si el número difiere del mostrado. */
export function isEdit(typed: number, shown: number, explicit: boolean): boolean {
  return explicit || typed !== shown;
}

/** Repetición de un stepper mantenido: el intervalo baja y el salto crece con cada repetición. */
export function repeatSchedule(count: number): { interval: number; multiplier: number } {
  const interval = Math.max(30, 140 - count * 5);
  const multiplier = count >= 60 ? 10 : count >= 30 ? 5 : count >= 15 ? 2 : 1;
  return { interval, multiplier };
}
