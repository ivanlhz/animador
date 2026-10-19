import { useEffect } from 'react';
import { frameAtTime, cycleSeconds, playbackRange } from '../../engine/evaluate';
import { editorStore, useEditor } from '../../store/useEditor';

/**
 * Bucle de reproducción del editor. Arranca desde el playhead actual y
 * respeta Loop, Ping-Pong, One-Shot, Work Area y Playback Speed.
 */
export function usePlayback(): void {
  const playing = useEditor((s) => s.playing);
  const animationId = useEditor((s) => s.activeAnimationId);

  useEffect(() => {
    const animation = editorStore.animation;
    if (!playing || !animation) return;
    const [start, end] = playbackRange(animation);
    const fromFrame = editorStore.getState().playheadFrame;
    // Tiempo inicial equivalente al playhead para no saltar al darle a Play.
    const within = fromFrame >= start && fromFrame < end ? fromFrame : start;
    const speed = animation.speed || 1;
    let offsetSeconds = speed >= 0 ? (within - start) / (animation.fps * speed) : (within - end) / (animation.fps * speed);
    if (animation.loop === 'oneShot' && (speed >= 0 ? within >= end : within <= start)) offsetSeconds = 0;
    const startedAt = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const current = editorStore.animation;
      if (!current) return;
      const seconds = offsetSeconds + (now - startedAt) / 1000;
      editorStore.setPlayhead(frameAtTime(current, seconds));
      if (current.loop === 'oneShot' && seconds >= cycleSeconds(current)) {
        editorStore.setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, animationId]);
}
