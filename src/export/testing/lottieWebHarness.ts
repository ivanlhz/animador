// Reproduce un Lottie con lottie-web real (renderer SVG) dentro de jsdom y lee
// del DOM lo que ha pintado: matrices, opacidades, colores y trazados.
// Solo para tests: así se compara el motor propio contra el reproductor de referencia.
import type { AnimationItem, LottiePlayer } from 'lottie-web';
import { IDENTITY, multiply, type Matrix } from '../../geometry/matrix';
import type { CubicSegment } from '../../geometry/pathOps';
import type { Vec2 } from '../../model/types';
import type { LottieAnimation } from '../lottieTypes';

let playerPromise: Promise<LottiePlayer> | null = null;

/** lottie-web toca canvas al cargarse; jsdom no lo implementa, así que se sustituye por un objeto inerte. */
function stubCanvas(): void {
  const inert = () =>
    new Proxy({} as Record<string | symbol, unknown>, {
      get: (target, key) => (key in target ? target[key] : () => ({})),
      set: (target, key, value) => {
        target[key] = value;
        return true;
      },
    });
  HTMLCanvasElement.prototype.getContext = inert as unknown as HTMLCanvasElement['getContext'];
}

function loadPlayer(): Promise<LottiePlayer> {
  if (!playerPromise) {
    stubCanvas();
    playerPromise = import('lottie-web/build/player/lottie_svg').then((module) => module.default as unknown as LottiePlayer);
  }
  return playerPromise;
}

function parseMatrix(attribute: string | null): Matrix {
  if (!attribute) return [...IDENTITY];
  const match = /matrix\(([^)]+)\)/.exec(attribute);
  if (!match) return [...IDENTITY];
  const values = match[1].split(/[ ,]+/).map(Number);
  return values as Matrix;
}

/** Convierte el atributo d que genera lottie-web (solo M, C y z) en segmentos cúbicos. */
export function parseLottiePathData(d: string): CubicSegment[][] {
  const tokens = d.match(/[MCz]|-?[\d.]+(?:e-?\d+)?/g) ?? [];
  const subpaths: CubicSegment[][] = [];
  let current: CubicSegment[] = [];
  let cursor: Vec2 = [0, 0];
  let start: Vec2 = [0, 0];
  let i = 0;
  const read = (): number => Number(tokens[i++]);
  while (i < tokens.length) {
    const command = tokens[i++];
    if (command === 'M') {
      if (current.length) subpaths.push(current);
      current = [];
      cursor = [read(), read()];
      start = cursor;
    } else if (command === 'C') {
      const c1: Vec2 = [read(), read()];
      const c2: Vec2 = [read(), read()];
      const end: Vec2 = [read(), read()];
      current.push([cursor, c1, c2, end]);
      cursor = end;
    } else if (command === 'z') {
      if (cursor[0] !== start[0] || cursor[1] !== start[1]) current.push([cursor, cursor, start, start]);
      cursor = start;
    }
  }
  if (current.length) subpaths.push(current);
  return subpaths;
}

export interface LottieProbe {
  goTo(frame: number): void;
  /** Matriz acumulada desde el artboard hasta el grupo del nodo. */
  matrixOf(nodeId: string): Matrix;
  /** Opacidad acumulada desde la raíz hasta el grupo del nodo. */
  opacityOf(nodeId: string): number;
  /** Color [r, g, b] en 0..255 y opacidad de relleno o trazo. */
  paintOf(nodeId: string, kind: 'fill' | 'stroke'): { rgb: [number, number, number]; opacity: number };
  /** Atributo d del relleno o trazo, en coordenadas locales del nodo. */
  pathDataOf(nodeId: string, kind: 'fill' | 'stroke'): string;
  destroy(): void;
}

export async function probeLottie(json: LottieAnimation): Promise<LottieProbe> {
  const lottie = await loadPlayer();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const animation: AnimationItem = lottie.loadAnimation({
    container,
    renderer: 'svg',
    loop: false,
    autoplay: false,
    animationData: JSON.parse(JSON.stringify(json)),
  });
  if (!animation.isLoaded) {
    await new Promise<void>((resolve) => animation.addEventListener('DOMLoaded', () => resolve()));
  }

  const element = (id: string): Element => {
    const found = container.querySelector(`[id="${id}"]`);
    if (!found) throw new Error(`lottie-web no ha pintado el elemento ${id}`);
    return found;
  };

  const ancestorsOf = (id: string): Element[] => {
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
      return ancestorsOf(nodeId).reduce<Matrix>((m, g) => multiply(m, parseMatrix(g.getAttribute('transform'))), [...IDENTITY]);
    },
    opacityOf(nodeId) {
      return ancestorsOf(nodeId).reduce((o, g) => o * Number(g.getAttribute('opacity') ?? 1), 1);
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
    destroy() {
      animation.destroy();
      container.remove();
    },
  };
}
