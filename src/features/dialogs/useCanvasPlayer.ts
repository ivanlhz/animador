import { useEffect, useRef } from 'react';
import { frameAtTime, resolveArtboard } from '../../engine/evaluate';
import type { Animation, Artboard } from '../../model/types';
import { drawArtboard } from '../../render/canvasRenderer';

/**
 * Reproduce una animación con el motor propio en un canvas del ancho indicado.
 * restartKey: cambiarlo reinicia la reproducción desde el frame 0.
 */
export function useCanvasPlayer(artboard: Artboard, animation: Animation | null, width: number, playing: boolean, restartKey = 0) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const height = (width * artboard.height) / artboard.width;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const scale = (width / artboard.width) * dpr;
    const draw = (frame: number) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawArtboard(ctx, resolveArtboard(artboard, animation, frame), [scale, 0, 0, scale, 0, 0]);
    };
    if (!animation || !playing) {
      draw(0);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      draw(frameAtTime(animation, (now - start) / 1000));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [artboard, animation, width, height, playing, restartKey]);

  return { canvasRef, height };
}
