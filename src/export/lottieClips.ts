// Recortes (F79) en el Lottie. Una máscara de Lottie (masksProperties) es de una capa y su trazado sería una forma
// animada que habría que hornear fotograma a fotograma; un track matte, en cambio, usa una capa normal con la misma
// cadena de grupos y las mismas pistas que la forma, así que sigue su animación y su jerarquía sin hornear nada.
//
// Cada nodo recortado va en su propia capa, precedida de la capa matte (td = 1) con la forma que recorta en blanco
// opaco; la capa recibe tt = 1 (alfa) o tt = 2 (alfa invertido, el Invert). Varios recortes, o un nodo cuyo contenido
// ocupa varias capas, se agrupan en una composición (ty 0) que es la que recibe el matte: así se intersecan.
import { activeClips, canBeClipSource } from '../model/clips';
import { fillsOf } from '../model/paints';
import { findNode, isContainer, walkNodes } from '../model/tree';
import type { Artboard, Clip, SceneNode } from '../model/types';
import { effectKey } from '../render/paintPaths';
import type { LottieLayer, LottieShapeLayer } from './lottieTypes';

/** Qué nodos llevan recortes exportables: los activos cuya forma existe y puede recortar. */
export interface ClipLookup {
  of(node: SceneNode): Clip[];
  /** ¿Alguno de sus descendientes (no él) lleva recortes? Entonces su contenido no cabe en una sola capa. */
  below(node: SceneNode): boolean;
}

export const NO_CLIPS: ClipLookup = { of: () => [], below: () => false };

export function clipLookup(artboard: Artboard): ClipLookup {
  const own = (node: SceneNode) => activeClips(node).filter((clip) => {
    const source = findNode(artboard, clip.sourceId!);
    return source !== null && canBeClipSource(source) && source.id !== node.id;
  });
  const below = new Map<string, boolean>();
  const hasBelow = (node: SceneNode): boolean => {
    if (!below.has(node.id)) below.set(node.id, isContainer(node) && node.children.some((child) => own(child).length > 0 || hasBelow(child)));
    return below.get(node.id)!;
  };
  return { of: own, below: hasBelow };
}

/** Las piezas que el exportador pone para construir capas (sus detalles son de lottie.ts). */
export interface ClipLayerFactory {
  /** Capa matte con la forma que recorta, en blanco opaco y con td = 1. */
  matte(clip: Clip): LottieShapeLayer;
  /** Agrupa capas en una composición del tamaño del artboard. */
  precomp(layers: LottieLayer[]): LottieLayer;
}

/**
 * Las capas del contenido de un nodo, con cada uno de sus recortes aplicado (el primero, lo más adentro). Devuelve
 * pares [matte, capa]: el matte va justo encima de lo que recorta, como pide Lottie.
 */
export function applyClips(content: LottieLayer[], clips: Clip[], factory: ClipLayerFactory): LottieLayer[] {
  let layers = content;
  for (const clip of clips) {
    // Un resultado ya recortado son dos capas (matte y capa): un segundo recorte las agrupa para recortar el conjunto.
    const target = layers.length === 1 ? layers[0] : factory.precomp(layers);
    layers = [factory.matte(clip), { ...target, tt: clip.invert ? 2 : 1 }];
  }
  return layers;
}

/**
 * Lo que un recorte pierde en Lottie: la forma que recorta va con su trazado de diseño, sin deformar por huesos y sin
 * restricciones, igual que el resto de lo que dibuja un Lottie. El .riv sí los aplica.
 */
export function clipWarnings(artboard: Artboard): string[] {
  const lookup = clipLookup(artboard);
  const skinned = new Set<string>();
  const constrained = new Set<string>();
  const manyFills = new Set<string>();
  walkNodes(artboard.children, (node) => {
    for (const clip of lookup.of(node)) {
      const source = findNode(artboard, clip.sourceId!);
      if (source?.type === 'shape' && source.skin) skinned.add(source.name);
      if (source?.type === 'shape' && new Set(fillsOf(source).map((fill) => fill.effects.map(effectKey).join(';'))).size > 1) manyFills.add(source.name);
      if (source?.constraints?.length) constrained.add(source.name);
    }
  });
  const warnings: string[] = [];
  if (skinned.size > 0) warnings.push(`Recorte con una forma enlazada a huesos (${[...skinned].join(', ')}): Lottie no puede deformarla con los huesos, así que recorta con su trazado de diseño. El .riv sí recorta con el trazado deformado.`);
  if (constrained.size > 0) warnings.push(`Recorte con una forma restringida (${[...constrained].join(', ')}): Lottie no tiene restricciones, así que recorta desde su posición y animación propias. El .riv sí las lleva.`);
  if (manyFills.size > 0) warnings.push(`Recorte con una forma con varios Fill de Trim distinto (${[...manyFills].join(', ')}): Lottie recorta solo con el Trim del primer Fill. El .riv y el Stage recortan con la unión de todos.`);
  return warnings;
}
