import { describe, expect, it } from 'vitest';
import { easeProgress } from '../engine/easing';
import type { ElasticMode, Interpolation } from '../model/types';
import { BAKE_TOLERANCE, elasticBakeError, elasticBreakpoints } from './elasticBake';

const elastic = (amplitude: number, period: number, easing: ElasticMode): Extract<Interpolation, { type: 'elastic' }> => ({ type: 'elastic', amplitude, period, easing });

describe('horneado de Elastic para Lottie', () => {
  const cases: [string, ReturnType<typeof elastic>][] = [
    ['Out por defecto', elastic(1, 0.5, 'easeOut')],
    ['In', elastic(1, 0.5, 'easeIn')],
    ['In Out', elastic(1, 0.5, 'easeInOut')],
    ['amplitud 2, periodo 0,3', elastic(2, 0.3, 'easeOut')],
    ['amplitud 0,5', elastic(0.5, 0.4, 'easeInOut')],
    ['periodo 0,1 (muy oscilante)', elastic(1.5, 0.1, 'easeOut')],
  ];
  it.each(cases)('%s: los puntos empiezan en 0, terminan en 1 y el error medido cabe en la tolerancia', (_name, curve) => {
    const points = elasticBreakpoints(curve);
    expect(points[0]).toBe(0);
    expect(points[points.length - 1]).toBe(1);
    expect(points.every((p, i) => i === 0 || p > points[i - 1])).toBe(true);
    const error = elasticBakeError(curve, points);
    expect(error).toBeLessThanOrEqual(BAKE_TOLERANCE * 1.5);
    const at = (p: number) => easeProgress(curve, p);
    // Medida independiente: la polilínea contra la curva en 2000 puntos.
    let worst = 0;
    for (let i = 0; i <= 2000; i++) {
      const t = i / 2000;
      const j = Math.min(points.length - 2, points.reduce((last, p, k) => (p <= t ? k : last), 0));
      const [a, b] = [points[j], points[j + 1]];
      const chord = at(a) + (at(b) - at(a)) * ((t - a) / (b - a));
      worst = Math.max(worst, Math.abs(chord - easeProgress(curve, t)));
    }
    expect(worst).toBeLessThanOrEqual(BAKE_TOLERANCE * 1.5);
  });
});
