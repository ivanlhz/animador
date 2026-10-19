// Compara, fotograma a fotograma, el motor propio con lo que pinta lottie-web.
import { resolveArtboard } from '../engine/evaluate';
import { applyToPoint } from '../geometry/matrix';
import { locateNode, walkNodes } from '../model/tree';
import type { Animation, Artboard } from '../model/types';
import { worldMatrixOf } from '../render/scene';
import type { LottieDomProbe } from './lottieDomProbe';

export interface ComparisonRow {
  frame: number;
  nodeName: string;
  /** Distancia en px entre la posición del origen según el motor y según lottie-web. */
  positionError: number;
  opacityEngine: number;
  opacityLottie: number;
  ok: boolean;
}

export const POSITION_TOLERANCE = 0.5;
export const OPACITY_TOLERANCE = 0.01;

/** Frame del motor que corresponde a un frame del Lottie (Ping-Pong se exporta horneado). */
export function engineFrame(animation: Animation, lottieFrame: number): number {
  if (animation.loop !== 'pingPong' || lottieFrame <= animation.durationFrames) return lottieFrame;
  return 2 * animation.durationFrames - lottieFrame;
}

export function compareFrames(probe: LottieDomProbe, artboard: Artboard, animation: Animation, frames: number[]): ComparisonRow[] {
  const animatedIds = new Set(animation.tracks.map((t) => t.nodeId));
  const nodes: { id: string; name: string }[] = [];
  walkNodes(artboard.children, (node) => {
    if (animatedIds.has(node.id) && node.visible) nodes.push({ id: node.id, name: node.name });
  });
  const rows: ComparisonRow[] = [];
  for (const frame of frames) {
    probe.goTo(frame);
    const resolved = resolveArtboard(artboard, animation, engineFrame(animation, frame));
    for (const { id, name } of nodes) {
      if (!probe.has(id)) continue;
      const location = locateNode(resolved, id)!;
      const origin: [number, number] = [location.node.transform.originX, location.node.transform.originY];
      const ours = applyToPoint(worldMatrixOf(resolved, id)!, origin);
      const theirs = applyToPoint(probe.matrixOf(id), origin);
      const opacityEngine = [...location.ancestors, location.node].reduce((o, n) => o * n.transform.opacity, 1);
      const opacityLottie = probe.opacityOf(id);
      const positionError = Math.hypot(ours[0] - theirs[0], ours[1] - theirs[1]);
      rows.push({
        frame,
        nodeName: name,
        positionError,
        opacityEngine,
        opacityLottie,
        ok: positionError <= POSITION_TOLERANCE && Math.abs(opacityEngine - opacityLottie) <= OPACITY_TOLERANCE,
      });
    }
  }
  return rows;
}

/** Fotogramas de muestra: repartidos por el Lottie, sin tocar op (lottie-web no lo pinta). */
export function sampleFrames(lottieFrames: number, count = 6): number[] {
  return Array.from({ length: count }, (_, i) => Math.round(((lottieFrames - 0.01) * i * 100) / (count - 1)) / 100);
}
