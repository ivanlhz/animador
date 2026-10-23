import { describe, expect, it } from 'vitest';
import { applyTicks, clampValue, decimalsOf, hasRoomForSteppers, isEdit, modifierFactor, PIXELS_PER_STEP, repeatSchedule, roundTo, stepSize, takeTicks, wheelTicks } from './numberScrub';

describe('decimalsOf', () => {
  it('cuenta los decimales de un paso', () => {
    expect(decimalsOf(1)).toBe(0);
    expect(decimalsOf(0.5)).toBe(1);
    expect(decimalsOf(0.05)).toBe(2);
    expect(decimalsOf(0.1 * 0.1)).toBe(2);
  });
});

describe('roundTo', () => {
  it('quita el ruido de coma flotante', () => {
    expect(roundTo(0.1 + 0.2, 2)).toBe(0.3);
    expect(roundTo(1.005, 0)).toBe(1);
  });
  it('no devuelve -0', () => {
    expect(Object.is(roundTo(-0.0001, 1), 0)).toBe(true);
  });
});

describe('clampValue', () => {
  it('respeta min y max, y deja pasar si faltan', () => {
    expect(clampValue(-3, 0, 10)).toBe(0);
    expect(clampValue(15, 0, 10)).toBe(10);
    expect(clampValue(5, 0, 10)).toBe(5);
    expect(clampValue(-999)).toBe(-999);
    expect(clampValue(999, undefined, undefined)).toBe(999);
  });
});

describe('modifierFactor', () => {
  it('Shift x10, Ctrl x0,1 y los dos juntos se anulan', () => {
    expect(modifierFactor({ shiftKey: false, ctrlKey: false })).toBe(1);
    expect(modifierFactor({ shiftKey: true, ctrlKey: false })).toBe(10);
    expect(modifierFactor({ shiftKey: false, ctrlKey: true })).toBe(0.1);
    expect(modifierFactor({ shiftKey: true, ctrlKey: true })).toBe(1);
  });
});

describe('stepSize', () => {
  it('decimales: step por el factor, sin ruido', () => {
    expect(stepSize(1, 1, 1)).toBe(1);
    expect(stepSize(1, 10, 1)).toBe(10);
    expect(stepSize(1, 0.1, 1)).toBe(0.1);
    expect(stepSize(0.1, 0.1, 2)).toBe(0.01);
    expect(stepSize(0.5, 0.1, 1)).toBe(0.05);
  });
  it('enteros: nunca baja de 1 y siempre es entero', () => {
    expect(stepSize(1, 0.1, 0)).toBe(1);
    expect(stepSize(1, 10, 0)).toBe(10);
    expect(stepSize(1, 1, 0)).toBe(1);
  });
});

describe('takeTicks', () => {
  it('un paso cada PIXELS_PER_STEP píxeles y el resto se arrastra', () => {
    expect(PIXELS_PER_STEP).toBe(2);
    expect(takeTicks(1)).toEqual({ ticks: 0, rest: 1 });
    expect(takeTicks(2)).toEqual({ ticks: 1, rest: 0 });
    expect(takeTicks(5)).toEqual({ ticks: 2, rest: 1 });
    expect(takeTicks(-5)).toEqual({ ticks: -2, rest: -1 });
  });
  it('los movimientos sueltos de 1 px se acumulan', () => {
    let rest = 0;
    let total = 0;
    for (let i = 0; i < 7; i++) {
      const taken = takeTicks(rest + 1);
      rest = taken.rest;
      total += taken.ticks;
    }
    expect(total).toBe(3);
  });
});

describe('applyTicks', () => {
  const base = { step: 1, factor: 1, decimals: 1 };
  it('suma pasos con signo', () => {
    expect(applyTicks(10, 3, base)).toBe(13);
    expect(applyTicks(10, -4, base)).toBe(6);
  });
  it('Shift y Ctrl cambian el tamaño del paso', () => {
    expect(applyTicks(10, 2, { ...base, factor: 10 })).toBe(30);
    expect(applyTicks(10, 3, { ...base, factor: 0.1 })).toBe(10.3);
  });
  it('respeta min y max', () => {
    expect(applyTicks(2, -10, { ...base, min: 0 })).toBe(0);
    expect(applyTicks(98, 10, { ...base, max: 100 })).toBe(100);
  });
  it('en campos enteros redondea el valor de partida y el resultado', () => {
    expect(applyTicks(7.4, 1, { step: 1, factor: 0.1, decimals: 0 })).toBe(8);
    expect(applyTicks(7, 2, { step: 1, factor: 10, decimals: 0 })).toBe(27);
  });
  it('0,1 + 0,2 no deja ruido', () => {
    expect(applyTicks(0.1, 2, { step: 0.1, factor: 1, decimals: 2 })).toBe(0.3);
  });
  it('sin pasos devuelve el mismo valor', () => {
    expect(applyTicks(4.25, 0, base)).toBe(4.25);
  });
});

describe('repeatSchedule', () => {
  it('el intervalo baja y el salto crece con las repeticiones, hasta un tope', () => {
    const first = repeatSchedule(0);
    const later = repeatSchedule(30);
    const last = repeatSchedule(10_000);
    expect(first.multiplier).toBe(1);
    expect(later.interval).toBeLessThan(first.interval);
    expect(last.interval).toBeGreaterThanOrEqual(30);
    expect(last.multiplier).toBeGreaterThan(first.multiplier);
    expect(last.multiplier).toBeLessThanOrEqual(10);
  });
  it('es monótono', () => {
    let previous = repeatSchedule(0);
    for (let i = 1; i < 200; i++) {
      const next = repeatSchedule(i);
      expect(next.interval).toBeLessThanOrEqual(previous.interval);
      expect(next.multiplier).toBeGreaterThanOrEqual(previous.multiplier);
      previous = next;
    }
  });
});

describe('wheelTicks', () => {
  it('una muesca da exactamente un paso a escala 1, 1,5 y 2 (100, 67 y 50 píxeles)', () => {
    for (const notch of [100, 67, 50]) {
      expect(wheelTicks(0, -notch)).toEqual({ ticks: 1, rest: 0 });
      expect(wheelTicks(0, notch)).toEqual({ ticks: -1, rest: 0 });
    }
  });
  it('una muesca nunca da dos pasos aunque llegue grande', () => {
    expect(wheelTicks(0, -400)).toEqual({ ticks: 1, rest: 0 });
  });
  it('en líneas o páginas cada evento es un paso, sea cual sea el delta', () => {
    expect(wheelTicks(0, -3, 1)).toEqual({ ticks: 1, rest: 0 });
    expect(wheelTicks(0, 1, 2)).toEqual({ ticks: -1, rest: 0 });
  });
  it('un trackpad (deltas de 2 px) no dispara un paso por evento', () => {
    let rest = 0;
    let steps = 0;
    for (let i = 0; i < 30; i++) {
      const taken = wheelTicks(rest, -2);
      rest = taken.rest;
      steps += taken.ticks;
    }
    expect(steps).toBe(1);
  });
  it('un delta cero no hace nada', () => {
    expect(wheelTicks(10, 0)).toEqual({ ticks: 0, rest: 10 });
  });
});

describe('hasRoomForSteppers', () => {
  it('los inputs estrechos (pares W/H y X/Y) no tienen steppers y los anchos sí', () => {
    expect(hasRoomForSteppers(48)).toBe(false);
    expect(hasRoomForSteppers(70)).toBe(false);
    expect(hasRoomForSteppers(176)).toBe(true);
  });
});

describe('isEdit', () => {
  it('Enter siempre es una edición, aunque coincida con lo mostrado', () => {
    expect(isEdit(4, 4, true)).toBe(true);
  });
  it('al salir solo lo es si el número difiere del mostrado', () => {
    expect(isEdit(4, 4, false)).toBe(false);
    expect(isEdit(Number('4.0'), 4, false)).toBe(false);
    expect(isEdit(5, 4, false)).toBe(true);
  });
});
