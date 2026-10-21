import { describe, expect, it } from 'vitest';
import { cubicBezierEase, easeProgress, EASING_PRESETS, elasticEase, reverseInterpolation, TRANSITION_EASING_PRESETS } from './easing';

describe('cubicBezierEase', () => {
  it('es la identidad con (0,0,1,1)', () => {
    const ease = cubicBezierEase(0, 0, 1, 1);
    for (const t of [0, 0.1, 0.37, 0.5, 0.9, 1]) expect(ease(t)).toBeCloseTo(t, 5);
  });

  it('respeta los extremos', () => {
    const ease = cubicBezierEase(0.42, 0, 0.58, 1);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
  });

  it('coincide con valores conocidos de CSS ease-in-out (0.42,0,0.58,1)', () => {
    const ease = cubicBezierEase(0.42, 0, 0.58, 1);
    expect(ease(0.5)).toBeCloseTo(0.5, 5);
    // Valor de referencia calculado resolviendo x(t)=0.25 con bisección de alta precisión.
    expect(ease(0.25)).toBeCloseTo(0.129161, 4);
  });

  it('ease-in empieza lento y ease-out empieza rápido', () => {
    const easeIn = cubicBezierEase(0.42, 0, 1, 1);
    const easeOut = cubicBezierEase(0, 0, 0.58, 1);
    expect(easeIn(0.3)).toBeLessThan(0.3);
    expect(easeOut(0.3)).toBeGreaterThan(0.3);
  });

  it('back sobrepasa 1 antes de terminar', () => {
    const preset = EASING_PRESETS.find((p) => p.id === 'backOut')!;
    const { x1, y1, x2, y2 } = preset.interpolation as { x1: number; y1: number; x2: number; y2: number };
    const ease = cubicBezierEase(x1, y1, x2, y2);
    const max = Math.max(...Array.from({ length: 101 }, (_, i) => ease(i / 100)));
    expect(max).toBeGreaterThan(1.05);
  });

  it('es monótona en x aunque y salga de rango', () => {
    const ease = cubicBezierEase(0.34, 1.56, 0.64, 1);
    expect(Number.isFinite(ease(0.5))).toBe(true);
  });
});

describe('easeProgress', () => {
  it('hold mantiene el valor inicial hasta el final del tramo', () => {
    expect(easeProgress({ type: 'hold' }, 0.99)).toBe(0);
    expect(easeProgress({ type: 'hold' }, 1)).toBe(0);
  });

  it('linear devuelve t', () => {
    expect(easeProgress({ type: 'linear' }, 0.3)).toBeCloseTo(0.3);
  });
});

describe('reverseInterpolation', () => {
  it('refleja la curva para reproducir el tramo al revés', () => {
    const forward = { type: 'cubic' as const, x1: 0.42, y1: 0, x2: 1, y2: 1 };
    const backward = reverseInterpolation(forward);
    for (const t of [0.1, 0.4, 0.8]) {
      expect(easeProgress(backward, t)).toBeCloseTo(1 - easeProgress(forward, 1 - t), 5);
    }
  });
});

describe('TRANSITION_EASING_PRESETS', () => {
  it('ofrece solo lo que entiende una transición de Rive: Linear y curvas cúbicas, sin Hold', () => {
    expect(TRANSITION_EASING_PRESETS.map((p) => p.id)).toEqual(['linear', 'easeIn', 'easeOut', 'easeInOut', 'backIn', 'backOut', 'bounce']);
  });
});

describe('Elastic (ElasticEase de rive-runtime)', () => {
  // Valores calculados a mano con las fórmulas de elastic_ease.cpp (amplitud 1, periodo 0,5: s = 0,5 / 2π · asin(1) = 0,125).
  it('Ease Out: 0 al salir, sobrepaso a la primera oscilación y 1 ± 2^-10 al final', () => {
    const out = elasticEase(1, 0.5, 'easeOut');
    expect(out(0)).toBeCloseTo(0, 12);
    // f = 0,25: 2^-2,5 · sin((0,25 - 0,125) · 4π) + 1 = 0,17678 · 1 + 1.
    expect(out(0.25)).toBeCloseTo(1 + Math.pow(2, -2.5), 10);
    expect(Math.max(...Array.from({ length: 201 }, (_, i) => out(i / 200)))).toBeGreaterThan(1.1);
    expect(Math.abs(out(1) - 1)).toBeLessThan(2 ** -10 + 1e-9);
  });

  it('Ease In es el Ease Out reflejado y Ease In Out pasa por 0,5 en el centro', () => {
    const out = elasticEase(1.7, 0.35, 'easeOut');
    const inn = elasticEase(1.7, 0.35, 'easeIn');
    for (const t of [0.05, 0.3, 0.61, 0.95]) expect(inn(t)).toBeCloseTo(1 - out(1 - t), 10);
    expect(elasticEase(1, 0.5, 'easeInOut')(0.5)).toBeCloseTo(0.5, 10);
    expect(elasticEase(2, 0.3, 'easeInOut')(0.5)).toBeCloseTo(0.5, 10);
    const inOut = elasticEase(1, 0.5, 'easeInOut');
    for (const t of [0.1, 0.3, 0.45]) expect(inOut(1 - t)).toBeCloseTo(1 - inOut(t), 10);
  });

  it('con amplitud menor que 1 arranca suave (se mezcla de 1 a la amplitud durante s) y empieza en 0', () => {
    for (const mode of ['easeIn', 'easeOut', 'easeInOut'] as const) {
      const ease = elasticEase(0.5, 0.4, mode);
      expect(ease(0)).toBeCloseTo(0, 2);
      expect(ease(1)).toBeCloseTo(1, 2);
    }
  });

  it('un periodo 0 se toma como 0,5 (ElasticInterpolator::initialize)', () => {
    const zero = elasticEase(1, 0, 'easeOut');
    const half = elasticEase(1, 0.5, 'easeOut');
    for (const t of [0.1, 0.5, 0.9]) expect(zero(t)).toBe(half(t));
  });

  it('easeProgress lo evalúa y reverseInterpolation intercambia Ease In y Ease Out', () => {
    const curve = { type: 'elastic' as const, amplitude: 1, period: 0.5, easing: 'easeOut' as const };
    expect(easeProgress(curve, 0.25)).toBeCloseTo(1 + 2 ** -2.5, 10);
    const reversed = reverseInterpolation(curve);
    expect(reversed).toMatchObject({ type: 'elastic', easing: 'easeIn' });
    for (const t of [0.1, 0.4, 0.8]) expect(easeProgress(reversed, t)).toBeCloseTo(1 - easeProgress(curve, 1 - t), 10);
    expect(reverseInterpolation({ ...curve, easing: 'easeInOut' })).toMatchObject({ easing: 'easeInOut' });
  });

  it('hay presets Elastic Out, In e In Out', () => {
    expect(EASING_PRESETS.filter((p) => p.interpolation.type === 'elastic').map((p) => p.id)).toEqual(['elasticOut', 'elasticIn', 'elasticInOut']);
  });
});
