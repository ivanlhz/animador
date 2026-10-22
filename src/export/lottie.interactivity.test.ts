// Lottie no tiene interactividad ni restricciones (F73): se avisa y el JSON lleva cada nodo sin restringir.
import { describe, expect, it } from 'vitest';
import { gatoOjosExample } from '../examples/gatoOjosExample';
import { createArtboard, createShape } from '../model/factory';
import { walkNodes } from '../model/tree';
import { exportLottie, exportWarnings } from './lottie';

describe('avisos de Lottie para el gato de F73', () => {
  const artboard = gatoOjosExample().artboards[0];
  const animation = artboard.animations[0];

  it('avisa de que los listeners (Pointer Move y Align Target) no se exportan y de las restricciones', () => {
    const warnings = exportWarnings(animation, artboard);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toContain('State Machine Ojos: Lottie no tiene interactividad');
    expect(warnings[0]).toContain('Pointer Move');
    expect(warnings[0]).toContain('Align Target');
    expect(warnings[0]).toContain('El .riv sí los lleva');
    expect(warnings[1]).toContain('Pupila izquierda, Pupila derecha');
    expect(warnings[1]).toContain('Lottie no tiene restricciones');
  });

  it('sin listeners ni restricciones no avisa de nada', () => {
    const plain = createArtboard('A', 100, 100);
    plain.children.push(createShape({ kind: 'ellipse', width: 4, height: 4 }, {}));
    expect(exportWarnings(null, plain)).toEqual([]);
  });

  it('el Lottie es el mismo con y sin restricciones: se exporta sin restringir', () => {
    const bare = structuredClone(artboard);
    walkNodes(bare.children, (node) => {
      node.constraints = undefined;
    });
    // Aunque la pose restringida se vea distinta, el JSON no la lleva.
    const moved = structuredClone(artboard);
    walkNodes(moved.children, (node) => {
      if (node.constraints) node.transform.x += 90;
    });
    const withConstraints = JSON.stringify(exportLottie(moved, animation));
    walkNodes(moved.children, (node) => {
      node.constraints = undefined;
    });
    expect(withConstraints).toEqual(JSON.stringify(exportLottie(moved, animation)));
    expect(JSON.stringify(exportLottie(bare, animation))).not.toEqual(withConstraints);
  });
});
