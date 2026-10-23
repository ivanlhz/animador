// Contexto 2D que no pinta: apunta cada llamada y cada propiedad que se asigna. Sirve para comparar dos renders por lo
// que ordenan al canvas (trazados, estilos, transformaciones, recortes) sin depender de un navegador.
import { resolveArtboard } from '../../engine/evaluate';
import { IDENTITY } from '../../geometry/matrix';
import type { Artboard } from '../../model/types';
import { drawArtboard } from '../canvasRenderer';

const round = (value: number) => Math.round(value * 1e4) / 1e4;

class Recorded {
  calls: string[] = [];
  constructor(readonly label: string) {}
  record(name: string, args: unknown[]) {
    this.calls.push(`${name}(${args.map(show).join(',')})`);
  }
}

function show(value: unknown): string {
  if (typeof value === 'number') return String(round(value));
  if (Array.isArray(value)) return `[${value.map(show).join(',')}]`;
  if (value instanceof Recorded) return `${value.label}{${value.calls.join(';')}}`;
  return typeof value === 'object' && value !== null ? '#object' : String(value);
}

/** Path2D de mentira: un trazado de glifo queda reducido a las órdenes que recibió. */
export class RecordingPath2D extends Recorded {
  constructor() {
    super('Path2D');
    return new Proxy(this, {
      get: (target, key, receiver) => (typeof key === 'string' && key in target ? Reflect.get(target, key, receiver) : (...args: unknown[]) => target.record(key.toString(), args)),
    });
  }
}

class RecordedGradient extends Recorded {
  addColorStop(...args: unknown[]) {
    this.record('stop', args);
  }
}

/** Contexto que devuelve su registro en `log`. */
export function recordingContext(): { ctx: CanvasRenderingContext2D; log: string[] } {
  const log: string[] = [];
  const ctx = new Proxy(
    {},
    {
      get: (_target, key) => {
        if (typeof key !== 'string') return undefined;
        return (...args: unknown[]) => {
          if (key === 'createLinearGradient' || key === 'createRadialGradient') return new RecordedGradient(`${key}${show(args)}`);
          log.push(`${key}(${args.map(show).join(',')})`);
          return undefined;
        };
      },
      set: (_target, key, value) => {
        log.push(`${String(key)}=${show(value)}`);
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;
  return { ctx, log };
}

/** Registro de pintar un fotograma de una animación (null = el diseño sin animar). */
export function renderLog(artboard: Artboard, animationIndex: number | null, frame: number): string[] {
  const holder = globalThis as { Path2D?: unknown };
  const original = holder.Path2D;
  holder.Path2D = RecordingPath2D;
  try {
    const { ctx, log } = recordingContext();
    const animation = animationIndex === null ? null : artboard.animations[animationIndex];
    drawArtboard(ctx, resolveArtboard(artboard, animation, frame), IDENTITY);
    return log;
  } finally {
    holder.Path2D = original;
  }
}

/** Fotogramas que se comparan de un artboard: el diseño y, de cada animación, el principio, el medio y el final. */
export function sampleFrames(artboard: Artboard): { animationIndex: number | null; frame: number }[] {
  return [
    { animationIndex: null, frame: 0 },
    ...artboard.animations.flatMap((animation, animationIndex) => [0, 0.37, 0.5, 1].map((t) => ({ animationIndex, frame: animation.durationFrames * t }))),
  ];
}
