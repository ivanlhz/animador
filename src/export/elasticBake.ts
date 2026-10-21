// Lottie no tiene Elastic: el exportador lo hornea en keys intermedias lineales. Aquí se eligen
// los puntos del tramo y se mide lo que se aparta la polilínea de la curva.
import { easeProgress } from '../engine/easing';
import type { Interpolation } from '../model/types';

type Elastic = Extract<Interpolation, { type: 'elastic' }>;

/** Error máximo admitido, como fracción del salto del tramo (0,05 %: 0,25 px en un movimiento de 500 px). */
export const BAKE_TOLERANCE = 0.0005;
const MAX_DEPTH = 12;
const PROBES = 8;

/** Progresos (de 0 a 1, ambos incluidos) donde poner keys para que la polilínea quede a BAKE_TOLERANCE de la curva. */
export function elasticBreakpoints(interpolation: Elastic): number[] {
  const ease = (p: number) => easeProgress(interpolation, p);
  const points = [0];
  const refine = (a: number, b: number, depth: number) => {
    const fa = ease(a);
    const fb = ease(b);
    let worst = 0;
    for (let i = 1; i <= PROBES; i++) {
      const t = i / (PROBES + 1);
      worst = Math.max(worst, Math.abs(ease(a + (b - a) * t) - (fa + (fb - fa) * t)));
    }
    if (worst <= BAKE_TOLERANCE || depth >= MAX_DEPTH) {
      points.push(b);
      return;
    }
    const mid = (a + b) / 2;
    refine(a, mid, depth + 1);
    refine(mid, b, depth + 1);
  };
  refine(0, 1, 0);
  return points;
}

/** Máxima distancia, como fracción del salto del tramo, entre la curva y la polilínea de sus puntos (muestreo denso). */
export function elasticBakeError(interpolation: Elastic, points = elasticBreakpoints(interpolation)): number {
  const ease = (p: number) => easeProgress(interpolation, p);
  let worst = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const fa = ease(a);
    const fb = ease(b);
    for (let step = 1; step < 64; step++) {
      const t = step / 64;
      worst = Math.max(worst, Math.abs(ease(a + (b - a) * t) - (fa + (fb - fa) * t)));
    }
  }
  return worst;
}
