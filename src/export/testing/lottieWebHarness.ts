// Reproduce un Lottie con lottie-web real (renderer SVG) dentro de jsdom.
// Solo para tests: así se compara el motor propio contra el reproductor de referencia.
import type { AnimationItem, LottiePlayer } from 'lottie-web';
import type { CubicSegment } from '../../geometry/pathOps';
import type { Vec2 } from '../../model/types';
import { createDomProbe, type LottieDomProbe } from '../lottieDomProbe';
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

export interface LottieProbe extends LottieDomProbe {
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
  return {
    ...createDomProbe(container, animation),
    destroy() {
      animation.destroy();
      container.remove();
    },
  };
}
