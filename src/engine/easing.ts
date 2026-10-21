import type { ElasticMode, Interpolation } from '../model/types';

/**
 * Función de easing cubic-bezier como la de CSS: x(t) se invierte con Newton y,
 * si no converge, con bisección (x es monótona porque x1, x2 están en 0..1).
 */
export function cubicBezierEase(x1: number, y1: number, x2: number, y2: number): (progress: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const sampleDerivativeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

  const solveT = (x: number): number => {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const error = sampleX(t) - x;
      if (Math.abs(error) < 1e-7) return t;
      const derivative = sampleDerivativeX(t);
      if (Math.abs(derivative) < 1e-6) break;
      t -= error / derivative;
    }
    let low = 0;
    let high = 1;
    t = x;
    for (let i = 0; i < 60; i++) {
      const value = sampleX(t);
      if (Math.abs(value - x) < 1e-7) return t;
      if (value < x) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return t;
  };

  return (progress: number) => {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    return sampleY(solveT(progress));
  };
}

/**
 * ElasticEase del runtime de Rive (src/animation/elastic_ease.cpp de rive-runtime, MIT), con
 * las mismas fórmulas. Un periodo 0 vale 0,5 (ElasticInterpolator::initialize). No se recorta a
 * 0..1: el runtime tampoco, y el tramo termina en 1 ± 2^-10 por el amortiguamiento.
 */
export function elasticEase(amplitude: number, period: number, mode: ElasticMode): (progress: number) => number {
  const p = period === 0 ? 0.5 : period;
  const s = amplitude < 1 ? p / 4 : (p / (2 * Math.PI)) * Math.asin(1 / amplitude);
  const turn = (2 * Math.PI) / p;
  const actualAmplitude = (time: number) => {
    if (amplitude < 1) {
      const t = Math.abs(s);
      const absTime = Math.abs(time);
      if (absTime < t) {
        const l = absTime / t;
        return amplitude * l + (1 - l);
      }
    }
    return amplitude;
  };
  const easeOut = (factor: number) => actualAmplitude(factor) * Math.pow(2, -10 * factor) * Math.sin((factor - s) * turn) + 1;
  const easeIn = (factor: number) => {
    const time = factor - 1;
    return -(actualAmplitude(time) * Math.pow(2, 10 * time) * Math.sin((-time - s) * turn));
  };
  const easeInOut = (factor: number) => {
    const time = factor * 2 - 1;
    const a = actualAmplitude(time);
    if (time < 0) return -0.5 * a * Math.pow(2, 10 * time) * Math.sin((-time - s) * turn);
    return 0.5 * (a * Math.pow(2, -10 * time) * Math.sin((time - s) * turn)) + 1;
  };
  return mode === 'easeIn' ? easeIn : mode === 'easeOut' ? easeOut : easeInOut;
}

const easeCache = new Map<string, (progress: number) => number>();

/** Progreso con easing para un tramo, con progress en 0..1. */
export function easeProgress(interpolation: Interpolation, progress: number): number {
  switch (interpolation.type) {
    case 'hold':
      return 0;
    case 'linear':
      return progress;
    case 'cubic': {
      const key = `${interpolation.x1},${interpolation.y1},${interpolation.x2},${interpolation.y2}`;
      let ease = easeCache.get(key);
      if (!ease) {
        ease = cubicBezierEase(interpolation.x1, interpolation.y1, interpolation.x2, interpolation.y2);
        easeCache.set(key, ease);
      }
      return ease(progress);
    }
    case 'elastic': {
      const key = `e${interpolation.amplitude},${interpolation.period},${interpolation.easing}`;
      let ease = easeCache.get(key);
      if (!ease) {
        ease = elasticEase(interpolation.amplitude, interpolation.period, interpolation.easing);
        easeCache.set(key, ease);
      }
      return ease(progress);
    }
  }
}

/** Curva equivalente para recorrer el tramo en sentido inverso (Ping-Pong). */
export function reverseInterpolation(interpolation: Interpolation): Interpolation {
  // Recorrer un Elastic al revés es el Elastic del modo contrario: 1 - easeOut(1 - t) = easeIn(t).
  if (interpolation.type === 'elastic') {
    return { ...interpolation, easing: interpolation.easing === 'easeIn' ? 'easeOut' : interpolation.easing === 'easeOut' ? 'easeIn' : 'easeInOut' };
  }
  if (interpolation.type !== 'cubic') return interpolation;
  return {
    type: 'cubic',
    x1: 1 - interpolation.x2,
    y1: 1 - interpolation.y2,
    x2: 1 - interpolation.x1,
    y2: 1 - interpolation.y1,
  };
}

export interface EasingPreset {
  id: string;
  label: string;
  hint: string;
  interpolation: Interpolation;
}

const cubic = (x1: number, y1: number, x2: number, y2: number): Interpolation => ({ type: 'cubic', x1, y1, x2, y2 });

/** Elastic que reciben las keys al pulsarlo: Amplitude 1, Period 0,5 y Ease Out (el modo por defecto del ElasticInterpolator del runtime). */
export const DEFAULT_ELASTIC: Interpolation = { type: 'elastic', amplitude: 1, period: 0.5, easing: 'easeOut' };

// Back y Bounce no caben exactos en una sola cúbica: son aproximaciones con
// sobrepaso. Para un rebote real, el preset "Pop" encadena varios keyframes.
export const EASING_PRESETS: EasingPreset[] = [
  { id: 'linear', label: 'Linear', hint: 'Velocidad constante', interpolation: { type: 'linear' } },
  { id: 'hold', label: 'Hold', hint: 'Salta al siguiente valor sin transición', interpolation: { type: 'hold' } },
  { id: 'easeIn', label: 'Ease In', hint: 'Arranca despacio y acelera', interpolation: cubic(0.42, 0, 1, 1) },
  { id: 'easeOut', label: 'Ease Out', hint: 'Arranca rápido y frena', interpolation: cubic(0, 0, 0.58, 1) },
  { id: 'easeInOut', label: 'Ease In Out', hint: 'Despacio, rápido y despacio', interpolation: cubic(0.42, 0, 0.58, 1) },
  { id: 'backIn', label: 'Back In', hint: 'Toma impulso hacia atrás antes de salir', interpolation: cubic(0.36, 0, 0.66, -0.56) },
  { id: 'backOut', label: 'Back Out', hint: 'Se pasa un poco y vuelve', interpolation: cubic(0.34, 1.56, 0.64, 1) },
  { id: 'bounce', label: 'Bounce', hint: 'Rebote aproximado con una sola curva (sobrepaso fuerte)', interpolation: cubic(0.22, 2.2, 0.48, 0.72) },
  { id: 'elasticOut', label: 'Elastic Out', hint: 'Se pasa y oscila hasta asentarse (Elastic de Rive, Ease Out)', interpolation: DEFAULT_ELASTIC },
  { id: 'elasticIn', label: 'Elastic In', hint: 'Oscila con amplitud creciente antes de salir (Elastic de Rive, Ease In)', interpolation: { ...DEFAULT_ELASTIC, easing: 'easeIn' } },
  { id: 'elasticInOut', label: 'Elastic In Out', hint: 'Oscila al salir y al llegar (Elastic de Rive, Ease In Out)', interpolation: { ...DEFAULT_ELASTIC, easing: 'easeInOut' } },
];

/** Las que entiende una transición de Rive: su runtime solo lee una curva cúbica (sin ella, mezcla lineal), no existe Hold. */
export const TRANSITION_EASING_PRESETS = EASING_PRESETS.filter((preset) => preset.interpolation.type === 'linear' || preset.interpolation.type === 'cubic');
