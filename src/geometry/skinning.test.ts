import { describe, expect, it } from 'vitest';
import type { BezierPath, BoneWeight, ShapeSkin, Vec2 } from '../model/types';
import { IDENTITY, multiply, rotationDeg, translation, type Matrix } from './matrix';
import { bindSkin, byteWeights, deformPaths, nearestBone, normalizeWeights, packWeights, setVertexWeights } from './skinning';

const straight = (vertices: Vec2[], closed = false): BezierPath => ({ vertices, inTangents: vertices.map(() => [0, 0]), outTangents: vertices.map(() => [0, 0]), closed });

/** Mundo de un hueso que nació con la matriz `bind` y ha girado `degrees` alrededor de su origen. */
const turned = (bind: Matrix, degrees: number): Matrix => multiply(bind, rotationDeg(degrees));

const close = (actual: Vec2, expected: Vec2, digits = 4) => {
  expect(actual[0]).toBeCloseTo(expected[0], digits);
  expect(actual[1]).toBeCloseTo(expected[1], digits);
};

describe('byteWeights (los pesos como los guarda Rive: bytes que suman 255)', () => {
  it('un peso entero es 255', () => {
    expect(byteWeights([{ tendon: 2, weight: 1 }])).toEqual([{ tendon: 2, byte: 255 }]);
  });

  it('reparte el resto al peso con más parte decimal para sumar siempre 255', () => {
    const bytes = byteWeights([{ tendon: 0, weight: 1 / 3 }, { tendon: 1, weight: 1 / 3 }, { tendon: 2, weight: 1 / 3 }]);
    expect(bytes.map((b) => b.byte)).toEqual([85, 85, 85]);
    const halves = byteWeights([{ tendon: 0, weight: 0.5 }, { tendon: 1, weight: 0.5 }]);
    expect(halves.reduce((sum, b) => sum + b.byte, 0)).toBe(255);
  });

  it('descarta los pesos de 0 y se queda con los 4 mayores', () => {
    const bytes = byteWeights([
      { tendon: 0, weight: 0.4 },
      { tendon: 1, weight: 0 },
      { tendon: 2, weight: 0.2 },
      { tendon: 3, weight: 0.15 },
      { tendon: 4, weight: 0.15 },
      { tendon: 5, weight: 0.1 },
    ]);
    expect(bytes).toHaveLength(4);
    expect(bytes.reduce((sum, b) => sum + b.byte, 0)).toBe(255);
    expect(bytes.map((b) => b.tendon)).not.toContain(1);
    expect(bytes.map((b) => b.tendon)).not.toContain(5);
  });
});

describe('packWeights (Weight.values e indices de Rive)', () => {
  it('empaqueta 4 bytes por campo y los índices de tendón empiezan en 1 (el 0 es la identidad)', () => {
    const packed = packWeights([{ tendon: 0, weight: 0.5 }, { tendon: 2, weight: 0.5 }]);
    const values = byteWeights([{ tendon: 0, weight: 0.5 }, { tendon: 2, weight: 0.5 }]);
    expect(packed.values).toBe((values[0].byte | (values[1].byte << 8)) >>> 0);
    expect(packed.indices).toBe((1 | (3 << 8)) >>> 0);
  });

  it('un cuarto peso con byte alto no produce un entero negativo', () => {
    const packed = packWeights([{ tendon: 0, weight: 0.25 }, { tendon: 1, weight: 0.25 }, { tendon: 2, weight: 0.25 }, { tendon: 3, weight: 0.25 }]);
    expect(packed.values).toBeGreaterThan(0);
    expect(Number.isInteger(packed.values)).toBe(true);
  });
});

describe('normalizeWeights', () => {
  it('suma siempre 1 y no deja negativos', () => {
    const normalized = normalizeWeights([{ tendon: 0, weight: 3 }, { tendon: 1, weight: 1 }, { tendon: 2, weight: -2 }]);
    expect(normalized.reduce((sum, w) => sum + w.weight, 0)).toBeCloseTo(1, 12);
    expect(normalized.find((w) => w.tendon === 0)!.weight).toBeCloseTo(0.75, 12);
    expect(normalized.map((w) => w.tendon)).not.toContain(2);
  });

  it('si no queda ningún peso positivo devuelve el primer hueso entero', () => {
    expect(normalizeWeights([{ tendon: 1, weight: 0 }])).toEqual([{ tendon: 1, weight: 1 }]);
  });
});

describe('deformPaths', () => {
  // Dos huesos: A en el origen (cadera) y B a 100 px a la derecha. El trazado cruza ambos.
  const bindA = translation(0, 0);
  const bindB = translation(100, 0);
  const skin = (weights: BoneWeight[][][], bind: Matrix = IDENTITY): ShapeSkin => ({
    bind,
    tendons: [{ boneId: 'a', bind: bindA }, { boneId: 'b', bind: bindB }],
    weights,
  });

  it('en la pose del bind devuelve el trazado en mundo, sin cambiarlo', () => {
    const path = straight([[0, 0], [50, 10], [100, 0]]);
    const result = deformPaths([path], skin([[[{ tendon: 0, weight: 1 }], [{ tendon: 0, weight: 0.5 }, { tendon: 1, weight: 0.5 }], [{ tendon: 1, weight: 1 }]]]), (id) => (id === 'a' ? bindA : bindB));
    result[0].vertices.forEach((vertex, i) => close(vertex, path.vertices[i]));
  });

  it('un vértice al 100 % de un hueso lo sigue como un sólido rígido', () => {
    const path = straight([[0, 0], [100, 0]]);
    const turnedB = turned(bindB, 90);
    const result = deformPaths([path], skin([[[{ tendon: 0, weight: 1 }], [{ tendon: 1, weight: 1 }]]]), (id) => (id === 'a' ? bindA : turnedB));
    close(result[0].vertices[0], [0, 0]);
    close(result[0].vertices[1], [100, 0]);
    // El hueso B gira 90 grados alrededor de su origen (100, 0): un punto de B a +50 en X acaba +50 en Y.
    const probe = deformPaths([straight([[150, 0]])], skin([[[{ tendon: 1, weight: 1 }]]]), (id) => (id === 'a' ? bindA : turnedB));
    close(probe[0].vertices[0], [100, 50]);
  });

  it('mezcla las matrices de los huesos con sus pesos (skinning lineal)', () => {
    const turnedB = turned(bindB, 90);
    const point: Vec2 = [150, 0];
    const half = deformPaths([straight([point])], skin([[[{ tendon: 0, weight: 0.5 }, { tendon: 1, weight: 0.5 }]]]), (id) => (id === 'a' ? bindA : turnedB));
    // Media entre quedarse (150, 0) y girar a (100, 50).
    close(half[0].vertices[0], [125, 25], 0); // 128/255 y 127/255, no 1/2 y 1/2: el runtime pesa en bytes
  });

  it('aplica la matriz de la forma al hacer el bind: los vértices están en su espacio local', () => {
    const bind = translation(10, 20);
    const result = deformPaths([straight([[5, 5]])], { bind, tendons: [{ boneId: 'a', bind: translation(10, 20) }], weights: [[[{ tendon: 0, weight: 1 }]]] }, () => multiply(translation(0, 7), translation(10, 20)));
    close(result[0].vertices[0], [15, 32]);
  });

  it('deforma las tangentes como puntos de control y deja rectas las que son cero', () => {
    const turnedA = turned(bindA, 90);
    const path: BezierPath = { vertices: [[10, 0], [50, 0]], inTangents: [[-5, 0], [0, 0]], outTangents: [[5, 0], [0, 0]], closed: false };
    const result = deformPaths([path], skin([[[{ tendon: 0, weight: 1 }], [{ tendon: 0, weight: 1 }]]]), (id) => (id === 'a' ? turnedA : bindB));
    close(result[0].vertices[0], [0, 10]);
    close(result[0].outTangents[0], [0, 5]);
    close(result[0].inTangents[0], [0, -5]);
    expect(result[0].outTangents[1]).toEqual([0, 0]);
    expect(result[0].inTangents[1]).toEqual([0, 0]);
  });

  it('usa los pesos de 8 bits del runtime, no los reales', () => {
    const turnedA = turned(bindA, 90);
    const weights = [[[{ tendon: 0, weight: 0.3333333 }, { tendon: 1, weight: 0.6666667 }]]];
    const result = deformPaths([straight([[100, 0]])], skin(weights), (id) => (id === 'a' ? turnedA : bindB));
    // 85/255 al hueso que gira y 170/255 al que se queda: (100 * 170/255 + 0, 100 * 85/255)
    close(result[0].vertices[0], [100 * (170 / 255), 100 * (85 / 255)]);
  });

  it('un vértice sin pesos queda en la pose del bind', () => {
    const result = deformPaths([straight([[10, 0], [20, 0]])], skin([[[{ tendon: 0, weight: 1 }]]]), () => turned(bindA, 90));
    close(result[0].vertices[0], [0, 10]);
    close(result[0].vertices[1], [20, 0]);
  });

  it('un hueso que ya no está cuenta como la pose del bind', () => {
    const result = deformPaths([straight([[10, 0]])], skin([[[{ tendon: 0, weight: 1 }]]]), () => undefined);
    close(result[0].vertices[0], [10, 0]);
  });

  it('conserva closed y no toca los radii (se redondea después, en mundo)', () => {
    const path: BezierPath = { ...straight([[0, 0], [10, 0], [10, 10]], true), radii: [0, 3, 0] };
    const [result] = deformPaths([path], skin([[[{ tendon: 0, weight: 1 }], [{ tendon: 0, weight: 1 }], [{ tendon: 0, weight: 1 }]]]), () => bindA);
    expect(result.closed).toBe(true);
    expect(result.radii).toEqual([0, 3, 0]);
  });
});

describe('bindSkin (Bind: pesos por defecto al hueso más cercano)', () => {
  // Cadena de 3 huesos de 100 px sobre el eje X, mundo = traslación.
  const bones = [
    { id: 'b1', world: translation(0, 0), length: 100 },
    { id: 'b2', world: translation(100, 0), length: 100 },
    { id: 'b3', world: translation(200, 0), length: 100 },
  ];

  it('cada vértice recibe el 100 % del hueso más cercano a su segmento', () => {
    const path = straight([[10, 5], [150, -8], [290, 3]]);
    const skin = bindSkin([path], IDENTITY, bones);
    expect(skin.tendons.map((t) => t.boneId)).toEqual(['b1', 'b2', 'b3']);
    expect(skin.weights[0].map((vertex) => vertex)).toEqual([[{ tendon: 0, weight: 1 }], [{ tendon: 1, weight: 1 }], [{ tendon: 2, weight: 1 }]]);
  });

  it('guarda las matrices de mundo del bind de la forma y de cada hueso', () => {
    const shapeWorld = translation(5, 5);
    const skin = bindSkin([straight([[0, 0]])], shapeWorld, bones);
    expect(skin.bind).toEqual(shapeWorld);
    expect(skin.tendons[1].bind).toEqual(translation(100, 0));
  });

  it('mide en mundo: el vértice local pasa por la matriz de la forma antes de comparar', () => {
    const skin = bindSkin([straight([[0, 0]])], translation(250, 0), bones);
    expect(skin.weights[0][0]).toEqual([{ tendon: 2, weight: 1 }]);
  });

  it('en la pose del bind el trazado no se mueve', () => {
    const path = straight([[10, 5], [150, -8], [290, 3]]);
    const skin = bindSkin([path], IDENTITY, bones);
    const [result] = deformPaths([path], skin, (id) => bones.find((b) => b.id === id)!.world);
    result.vertices.forEach((vertex, i) => close(vertex, path.vertices[i]));
  });
});

describe('nearestBone y setVertexWeights', () => {
  it('nearestBone mide hasta el segmento del hueso, de su origen a su punta, no hasta su origen', () => {
    const bones = [
      { id: 'a', world: translation(0, 0), length: 100 },
      { id: 'b', world: translation(0, 60), length: 100 },
    ];
    // (90, 40) queda a 40 del segmento de A y a 20 del de B, pero a 98 del origen de B y a 98 del de A.
    expect(nearestBone([90, 40], bones)).toBe(1);
    expect(nearestBone([90, 10], bones)).toBe(0);
  });

  it('en un empate gana el primer hueso', () => {
    const bones = [
      { id: 'a', world: translation(0, 0), length: 10 },
      { id: 'b', world: translation(0, 20), length: 10 },
    ];
    expect(nearestBone([5, 10], bones)).toBe(0);
  });

  it('setVertexWeights normaliza a 1 y respeta el máximo de 4', () => {
    const skin: ShapeSkin = { bind: IDENTITY, tendons: [0, 1, 2, 3, 4].map((i) => ({ boneId: `b${i}`, bind: IDENTITY })), weights: [[[{ tendon: 0, weight: 1 }]]] };
    setVertexWeights(skin, 0, 0, [
      { tendon: 0, weight: 5 },
      { tendon: 1, weight: 4 },
      { tendon: 2, weight: 3 },
      { tendon: 3, weight: 2 },
      { tendon: 4, weight: 1 },
    ]);
    const stored = skin.weights[0][0];
    expect(stored).toHaveLength(4);
    expect(stored.reduce((sum, w) => sum + w.weight, 0)).toBeCloseTo(1, 12);
    expect(stored.map((w) => w.tendon)).not.toContain(4);
  });
});
