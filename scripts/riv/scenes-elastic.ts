// Escena de la interpolación Elastic: cada fila anima su x con un Elastic distinto (amplitud, periodo y modo)
// y el runtime oficial lee el ElasticInterpolator que escribe el exportador. Las matrices de mundo del runtime
// se comparan con las de nuestro motor (fórmula de elasticEase) en 13 instantes.
import type { ElasticMode, ShapeNode } from '../../src/model/types';
import { animation, board, documentOf, key, shape, solid, type Scene } from './scene';

const CASES: { name: string; amplitude: number; period: number; easing: ElasticMode }[] = [
  { name: 'Out', amplitude: 1, period: 0.5, easing: 'easeOut' },
  { name: 'In', amplitude: 1, period: 0.5, easing: 'easeIn' },
  { name: 'InOut', amplitude: 1, period: 0.5, easing: 'easeInOut' },
  { name: 'OutAmp2', amplitude: 2, period: 0.3, easing: 'easeOut' },
  { name: 'OutAmpMenor', amplitude: 0.5, period: 0.4, easing: 'easeOut' },
  { name: 'InAmpMenor', amplitude: 0.5, period: 0.4, easing: 'easeIn' },
  { name: 'InOutAmpMenor', amplitude: 0.5, period: 0.6, easing: 'easeInOut' },
  { name: 'PeriodoLargo', amplitude: 1.5, period: 1, easing: 'easeOut' },
  { name: 'Periodo0', amplitude: 1, period: 0, easing: 'easeOut' },
];

function elastico(): Scene {
  const artboard = board('Elastic', 300, 40 + CASES.length * 30);
  const play = animation('Elastic', { durationFrames: 60, loop: 'oneShot' });
  const nodes: ShapeNode[] = [];
  CASES.forEach((c, i) => {
    const node = shape(c.name, { kind: 'rectangle', width: 24, height: 20, cornerRadius: 4 }, { x: 40, y: 30 + i * 30 }, { fill: solid(0.15, 0.4, 0.9) });
    nodes.push(node);
    const interpolation = { type: 'elastic' as const, amplitude: c.amplitude, period: c.period, easing: c.easing };
    key(play, node.id, 'x', 0, 40, interpolation);
    key(play, node.id, 'x', 60, 220);
  });
  // Un color y una escala también pasan por el mismo interpolador.
  const extra = shape('ColorYEscala', { kind: 'rectangle', width: 24, height: 20, cornerRadius: 4 }, { x: 150, y: 30 + CASES.length * 30 }, { fill: solid(0.9, 0.2, 0.2) });
  nodes.push(extra);
  const outAmp2 = { type: 'elastic' as const, amplitude: 2, period: 0.3, easing: 'easeOut' as const };
  key(play, extra.id, 'fillColor', 0, [0.9, 0.2, 0.2, 1], outAmp2);
  key(play, extra.id, 'fillColor', 60, [0.1, 0.7, 0.3, 1]);
  key(play, extra.id, 'scaleX', 0, 1, outAmp2);
  key(play, extra.id, 'scaleX', 60, 2);
  artboard.children.push(...nodes);
  artboard.animations.push(play);
  return {
    name: 'elastic',
    description: 'Interpolación Elastic de Rive (ElasticInterpolator): Ease In, Out e In Out, amplitud 0,5, 1 y 2, periodos de 0 (el runtime lo toma como 0,5) a 1, en x, en color y en escala',
    document: documentOf(artboard),
    // Los pasos de 4 frames dejan ver las oscilaciones; los extremos y el reposo comprueban que el tramo termina en 1.
    probes: [{ kind: 'animation', animation: 'Elastic', seconds: [0, 0.05, 0.1, 0.17, 0.25, 0.33, 0.42, 0.5, 0.58, 0.67, 0.75, 0.85, 1] }],
  };
}

export const scenesElastic = (): Scene[] => [elastico()];
