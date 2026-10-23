import { describe, expect, it } from 'vitest';
import type { BoneWeight } from '../model/types';
import { editVertexWeight } from './skinning';

const total = (weights: BoneWeight[]) => weights.reduce((sum, w) => sum + w.weight, 0);
const of = (weights: BoneWeight[], tendon: number) => weights.find((w) => w.tendon === tendon)?.weight ?? 0;

describe('editVertexWeight (peso a mano de un hueso en un vértice)', () => {
  it('pone el peso pedido y reparte el resto entre los demás en proporción, sumando siempre 1', () => {
    const result = editVertexWeight([{ tendon: 0, weight: 0.5 }, { tendon: 1, weight: 0.3 }, { tendon: 2, weight: 0.2 }], 0, 0.8, 3);
    expect(of(result, 0)).toBeCloseTo(0.8, 12);
    expect(of(result, 1)).toBeCloseTo(0.12, 12);
    expect(of(result, 2)).toBeCloseTo(0.08, 12);
    expect(total(result)).toBeCloseTo(1, 12);
  });

  it('un hueso nuevo se suma quitando a los que ya había', () => {
    const result = editVertexWeight([{ tendon: 0, weight: 1 }], 2, 0.25, 3);
    expect(of(result, 2)).toBeCloseTo(0.25, 12);
    expect(of(result, 0)).toBeCloseTo(0.75, 12);
    expect(total(result)).toBeCloseTo(1, 12);
  });

  it('el 100 % de un hueso deja a los demás a 0 y los quita', () => {
    const result = editVertexWeight([{ tendon: 0, weight: 0.5 }, { tendon: 1, weight: 0.5 }], 1, 1, 2);
    expect(result).toEqual([{ tendon: 1, weight: 1 }]);
  });

  it('si el único hueso del vértice baja del 100 %, el resto va al hueso siguiente', () => {
    const result = editVertexWeight([{ tendon: 0, weight: 1 }], 0, 0.4, 3);
    expect(of(result, 0)).toBeCloseTo(0.4, 12);
    expect(of(result, 1)).toBeCloseTo(0.6, 12);
  });

  it('quitar el único hueso (0 %) lo pasa al siguiente en vez de dejar el vértice sin peso', () => {
    const result = editVertexWeight([{ tendon: 2, weight: 1 }], 2, 0, 3);
    expect(total(result)).toBeCloseTo(1, 12);
    expect(of(result, 2)).toBe(0);
  });

  it('con un solo hueso en el Bind no hay a dónde repartir: se queda al 100 %', () => {
    expect(editVertexWeight([{ tendon: 0, weight: 1 }], 0, 0.3, 1)).toEqual([{ tendon: 0, weight: 1 }]);
  });

  it('nunca pasa de 4 huesos: se pierden los de menos peso', () => {
    const start: BoneWeight[] = [0, 1, 2, 3].map((tendon) => ({ tendon, weight: 0.25 }));
    const result = editVertexWeight(start, 4, 0.4, 5);
    expect(result).toHaveLength(4);
    expect(of(result, 4)).toBeCloseTo(0.4, 12);
    expect(total(result)).toBeCloseTo(1, 12);
  });

  it('un peso fuera de 0..1 se recorta', () => {
    expect(of(editVertexWeight([{ tendon: 0, weight: 0.5 }, { tendon: 1, weight: 0.5 }], 0, 3, 2), 0)).toBe(1);
    expect(of(editVertexWeight([{ tendon: 0, weight: 0.5 }, { tendon: 1, weight: 0.5 }], 0, -1, 2), 0)).toBe(0);
  });
});
