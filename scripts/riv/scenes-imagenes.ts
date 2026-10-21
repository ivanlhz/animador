// Escenas de imágenes (F60): PNG con alfa generados en el momento, exportados como ImageAsset + Image y
// pintados por el runtime oficial; se comparan sus píxeles con los de nuestro renderer.
import { makePng, makeTestPng } from '../../src/importers/testing/pngFixture';
import { createGroup, createImage } from '../../src/model/factory';
import type { ImageAsset } from '../../src/model/types';
import { bytesToBase64 } from '../../src/text/fonts';
import { animation, BACK_OUT, board, documentOf, EASE_IN_OUT, key, shape, solid, type Scene } from './scene';

function assetOf(id: string, name: string, bytes: Uint8Array, width: number, height: number): ImageAsset {
  return { id, name, format: 'png', width, height, data: bytesToBase64(bytes.slice().buffer) };
}

/** Círculo rojo opaco con borde antialiasado, anillo azul semitransparente y banda verde con alfa creciente. */
const figura = () => assetOf('img_figura', 'figura.png', makeTestPng(96, 80), 96, 80);

/** Degradado de alfa de izquierda a derecha sobre un color liso: lo más difícil de igualar entre dos renderizadores. */
const degradado = () => assetOf('img_alfa', 'alfa.png', makePng(64, 64, (x, y) => [40 + y * 3, 120, 220 - x * 2, Math.round((255 * x) / 63)]), 64, 64);

function basica(): Scene {
  const artboard = board('Imagen', 400, 300);
  const node = createImage(figura(), { x: 110, y: 100 }, 'Figura');
  artboard.children.push(node);
  const move = animation('Mover', { durationFrames: 60, loop: 'loop' });
  key(move, node.id, 'x', 0, 110, EASE_IN_OUT);
  key(move, node.id, 'x', 60, 290);
  key(move, node.id, 'y', 0, 100);
  key(move, node.id, 'y', 60, 190);
  key(move, node.id, 'rotation', 0, 0);
  key(move, node.id, 'rotation', 60, 120);
  key(move, node.id, 'scaleX', 0, 1, BACK_OUT);
  key(move, node.id, 'scaleX', 60, 1.5);
  key(move, node.id, 'scaleY', 0, 1);
  key(move, node.id, 'scaleY', 60, 0.8);
  key(move, node.id, 'opacity', 0, 1);
  key(move, node.id, 'opacity', 60, 0.4);
  artboard.animations.push(move);
  return {
    name: 'imagen-basica',
    description: 'PNG con alfa (borde antialiasado, anillo semitransparente y banda con degradado de alfa) en el centro de su bitmap: posición, giro, escala no uniforme y opacidad animados con curvas',
    document: { ...documentOf(artboard), images: [figura()] },
    probes: [{ kind: 'animation', animation: 'Mover', seconds: [0, 0.2, 0.5, 0.75, 1, 1.5] }],
  };
}

function alfaParcial(): Scene {
  const artboard = board('Alfa', 400, 300);
  const base = shape('Base', { kind: 'rectangle', width: 400, height: 90, cornerRadius: 0 }, { x: 200, y: 150 }, { fill: solid(0.15, 0.2, 0.45), stroke: null });
  const grande = createImage(degradado(), { x: 130, y: 150, originX: 0, originY: 0, scaleX: 2, scaleY: 2 }, 'Degradado');
  const velado = createImage(degradado(), { x: 330, y: 150, opacity: 0.5, rotation: 15 }, 'Velado');
  artboard.children.push(base, grande, velado);
  const move = animation('Mover', { durationFrames: 30, loop: 'oneShot' });
  key(move, grande.id, 'opacity', 0, 1);
  key(move, grande.id, 'opacity', 30, 0.6);
  key(move, velado.id, 'rotation', 0, 15);
  key(move, velado.id, 'rotation', 30, 75);
  artboard.animations.push(move);
  return {
    name: 'imagen-alfa-parcial',
    description: 'El mismo PNG (degradado de alfa) dos veces, con un solo asset: a 200 % desde la esquina y semitransparente (alfa del nodo por alfa del bitmap) y girado, sobre una franja de color para que el alfa se vea',
    document: { ...documentOf(artboard), images: [degradado()] },
    probes: [{ kind: 'animation', animation: 'Mover', seconds: [0, 0.25, 0.5] }],
  };
}

function enGrupo(): Scene {
  const artboard = board('Grupo', 400, 300);
  const fondo = shape('Fondo', { kind: 'ellipse', width: 140, height: 140 }, { x: 200, y: 150 }, { fill: solid(0.95, 0.8, 0.2), stroke: null });
  const izquierda = createImage(figura(), { x: -60, y: 0, originX: 10, originY: 70 }, 'Izquierda');
  const derecha = createImage(figura(), { x: 60, y: 0, scaleX: -1 }, 'Derecha');
  const grupo = createGroup([izquierda, derecha], { x: 200, y: 150, originX: 0, originY: 0 }, 'Pareja');
  const encima = shape('Encima', { kind: 'rectangle', width: 60, height: 20, cornerRadius: 6 }, { x: 200, y: 150 }, { fill: solid(0.1, 0.6, 0.3, 0.8), stroke: null });
  artboard.children.push(fondo, grupo, encima);
  const move = animation('Girar', { durationFrames: 60, loop: 'loop' });
  key(move, grupo.id, 'rotation', 0, 0);
  key(move, grupo.id, 'rotation', 60, 200);
  key(move, grupo.id, 'opacity', 0, 1);
  key(move, grupo.id, 'opacity', 60, 0.5);
  key(move, izquierda.id, 'rotation', 0, 0);
  key(move, izquierda.id, 'rotation', 60, -90);
  artboard.animations.push(move);
  return {
    name: 'imagen-en-grupo',
    description: 'Dos capas con el mismo asset dentro de un grupo que gira y se desvanece (una con origen en un punto del bitmap, otra espejada), entre una elipse debajo y un rectángulo encima: orden de pintado y matrices de mundo',
    document: { ...documentOf(artboard), images: [figura()] },
    probes: [{ kind: 'animation', animation: 'Girar', seconds: [0, 0.3, 0.6, 1] }],
  };
}

export const scenesImagenes = (): Scene[] => [basica(), alfaParcial(), enGrupo()];
