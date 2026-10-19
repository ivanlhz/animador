// Lee del DOM lo que ha pintado lottie-web (renderer SVG): matrices, opacidades,
// colores y trazados de los grupos exportados (cada grupo lleva el id del nodo en ln).
// Lo usan los tests (en jsdom) y la ventana Test Lottie (en el navegador).
import type { AnimationItem } from 'lottie-web';
import { IDENTITY, multiply, type Matrix } from '../geometry/matrix';

function parseMatrix(attribute: string | null): Matrix {
  const match = attribute ? /matrix\(([^)]+)\)/.exec(attribute) : null;
  return match ? (match[1].split(/[ ,]+/).map(Number) as Matrix) : [...IDENTITY];
}

export interface LottieDomProbe {
  goTo(frame: number): void;
  /** Matriz acumulada desde el artboard hasta el grupo del nodo. */
  matrixOf(nodeId: string): Matrix;
  /** Opacidad acumulada desde la raíz hasta el grupo del nodo. */
  opacityOf(nodeId: string): number;
  /** Color [r, g, b] en 0..255 y opacidad del relleno o trazo. */
  paintOf(nodeId: string, kind: 'fill' | 'stroke'): { rgb: [number, number, number]; opacity: number };
  /** Atributo d del relleno o trazo, en coordenadas locales del nodo. */
  pathDataOf(nodeId: string, kind: 'fill' | 'stroke'): string;
  has(nodeId: string): boolean;
}

export function createDomProbe(container: Element, animation: AnimationItem): LottieDomProbe {
  const element = (id: string): Element => {
    const found = container.querySelector(`[id="${id}"]`);
    if (!found) throw new Error(`lottie-web no ha pintado el elemento ${id}`);
    return found;
  };

  const groupChain = (id: string): Element[] => {
    const chain: Element[] = [];
    let node: Element | null = element(id);
    while (node && node.tagName.toLowerCase() !== 'svg') {
      if (node.tagName.toLowerCase() === 'g') chain.unshift(node);
      node = node.parentElement;
    }
    return chain;
  };

  return {
    goTo(frame) {
      animation.goToAndStop(frame, true);
    },
    matrixOf(nodeId) {
      return groupChain(nodeId).reduce<Matrix>((m, g) => multiply(m, parseMatrix(g.getAttribute('transform'))), [...IDENTITY]);
    },
    opacityOf(nodeId) {
      return groupChain(nodeId).reduce((o, g) => o * Number(g.getAttribute('opacity') ?? 1), 1);
    },
    paintOf(nodeId, kind) {
      const path = element(`${nodeId}-${kind}`);
      const color = path.getAttribute(kind) ?? 'rgb(0,0,0)';
      const rgb = (color.match(/\d+/g) ?? ['0', '0', '0']).slice(0, 3).map(Number) as [number, number, number];
      return { rgb, opacity: Number(path.getAttribute(`${kind}-opacity`) ?? 1) };
    },
    pathDataOf(nodeId, kind) {
      return element(`${nodeId}-${kind}`).getAttribute('d') ?? '';
    },
    has(nodeId) {
      return container.querySelector(`[id="${nodeId}"]`) !== null;
    },
  };
}
