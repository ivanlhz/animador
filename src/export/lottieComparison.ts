// Compara, fotograma a fotograma, el motor propio con lo que pinta lottie-web.
import { resolveArtboard } from '../engine/evaluate';
import { applyToPoint } from '../geometry/matrix';
import { locateNode, walkNodes } from '../model/tree';
import { isEmptyBounds } from '../geometry/pathOps';
import { localBounds } from '../model/editing';
import type { Animation, Artboard, SceneNode, Vec2 } from '../model/types';
import { worldMatrixOf } from '../render/scene';
import type { LottieDomProbe } from './lottieDomProbe';

export interface ComparisonRow {
  frame: number;
  nodeId: string;
  nodeName: string;
  /** Mayor distancia en px entre las esquinas de la caja de la capa según el motor y según lottie-web. */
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

function probePoints(node: SceneNode): Vec2[] {
  const b = localBounds(node);
  const origin: Vec2 = [node.transform.originX, node.transform.originY];
  if (isEmptyBounds(b)) return [origin];
  return [origin, [b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]];
}

/** Nodos animados y visibles: los que compareFrames compara en cada frame. */
export function animatedVisibleNodeIds(artboard: Artboard, animation: Animation): string[] {
  const animatedIds = new Set(animation.tracks.map((t) => t.nodeId));
  const ids: string[] = [];
  walkNodes(artboard.children, (node) => {
    if (animatedIds.has(node.id) && node.visible) ids.push(node.id);
  });
  return ids;
}

export function compareFrames(probe: LottieDomProbe, artboard: Artboard, animation: Animation, frames: number[]): ComparisonRow[] {
  const nodes = animatedVisibleNodeIds(artboard, animation).map((id) => ({ id, name: locateNode(artboard, id)!.node.name }));
  const rows: ComparisonRow[] = [];
  for (const frame of frames) {
    probe.goTo(frame);
    const resolved = resolveArtboard(artboard, animation, engineFrame(animation, frame));
    for (const { id, name } of nodes) {
      // Un nodo animado y visible que lottie-web no pinta es un fallo del exportador, no algo que saltar.
      if (!probe.has(id)) throw new Error(`lottie-web no ha pintado la capa animada "${name}" (${id})`);
      const location = locateNode(resolved, id)!;
      const ourMatrix = worldMatrixOf(resolved, id)!;
      const lottieMatrix = probe.matrixOf(id);
      // Las esquinas de la caja capturan posición, escala y rotación a la vez.
      const positionError = Math.max(
        ...probePoints(location.node).map((point) => {
          const ours = applyToPoint(ourMatrix, point);
          const theirs = applyToPoint(lottieMatrix, point);
          return Math.hypot(ours[0] - theirs[0], ours[1] - theirs[1]);
        }),
      );
      const opacityEngine = [...location.ancestors, location.node].reduce((o, n) => o * n.transform.opacity, 1);
      const opacityLottie = probe.opacityOf(id);
      rows.push({
        frame,
        nodeId: id,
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
