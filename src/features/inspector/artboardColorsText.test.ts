import { describe, expect, it } from 'vitest';
import type { ColorUse } from '../../model/artboardColors';
import { alphaText, describeUses, usesText } from './artboardColorsText';

const fill = (nodeId: string): ColorUse => ({ kind: 'fill', nodeId });

describe('artboardColorsText', () => {
  it('describeUses desglosa el recuento con singular, plural y "y" final', () => {
    expect(describeUses([{ kind: 'background' }])).toBe('1 fondo');
    expect(describeUses([fill('a'), fill('b')])).toBe('2 Fills');
    expect(describeUses([fill('a'), fill('b'), { kind: 'key', nodeId: 'a', animationId: 'x', keyId: 'k' }])).toBe('2 Fills y 1 key');
    expect(
      describeUses([
        fill('a'),
        { kind: 'stroke', nodeId: 'a' },
        { kind: 'stop', nodeId: 'a', target: 'fill', index: 0 },
        { kind: 'stop', nodeId: 'a', target: 'fill', index: 1 },
      ]),
    ).toBe('1 Fill, 1 Stroke y 2 paradas de degradado');
  });

  it('alphaText solo dice el alfa cuando no es 100 %', () => {
    expect(alphaText(1)).toBe('');
    expect(alphaText(0.5)).toBe('50 %');
    expect(alphaText(0.004)).toBe('0 %');
    expect(alphaText(0.996)).toBe('');
  });

  it('usesText', () => {
    expect(usesText(1)).toBe('1 uso');
    expect(usesText(3)).toBe('3 usos');
  });
});
