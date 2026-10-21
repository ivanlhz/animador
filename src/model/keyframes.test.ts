import { describe, expect, it } from 'vitest';
import { createAnimation } from './factory';
import { ensureDurationCoversKeys, moveKeyframes, upsertKeyframe } from './keyframes';
import type { Animation } from './types';

function key(id: string, frame: number) {
  return { id, frame, value: 1, interpolation: { type: 'linear' as const } };
}

function animationWithKey(frame: number): Animation {
  const animation = createAnimation('t', { durationFrames: 60 });
  upsertKeyframe(animation, 'n', 'x', key('k1', frame));
  return animation;
}

describe('ensureDurationCoversKeys', () => {
  it('no toca la duración si todas las keys caben', () => {
    const animation = animationWithKey(60);
    expect(ensureDurationCoversKeys(animation)).toBe(false);
    expect(animation.durationFrames).toBe(60);
  });

  it('alarga hasta la última key y nunca acorta', () => {
    const animation = animationWithKey(100);
    expect(animation.durationFrames).toBe(100);
    moveKeyframes(animation, new Set(['k1']), -90);
    expect(animation.durationFrames).toBe(100);
  });

  it('upsertKeyframe y moveKeyframes aplican la regla', () => {
    const animation = animationWithKey(10);
    moveKeyframes(animation, new Set(['k1']), 75);
    expect(animation.durationFrames).toBe(85);
  });

  it('la Work Area que acababa en el final lo acompaña; una más corta se respeta', () => {
    const animation = animationWithKey(10);
    animation.workArea = { enabled: true, start: 0, end: 60 };
    upsertKeyframe(animation, 'n', 'y', key('k2', 90));
    expect(animation.workArea.end).toBe(90);
    animation.workArea.end = 30;
    upsertKeyframe(animation, 'n', 'y', key('k3', 120));
    expect(animation.workArea.end).toBe(30);
  });
});
