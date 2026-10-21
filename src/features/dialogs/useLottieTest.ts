import { useEffect, useMemo, useRef, useState } from 'react';
import type { AnimationItem, LottiePlayer } from 'lottie-web';
import { exportLottie } from '../../export/lottie';
import { compareFrames, sampleFrames, type ComparisonRow } from '../../export/lottieComparison';
import { createDomProbe } from '../../export/lottieDomProbe';
import type { Animation, Artboard, ImageAsset } from '../../model/types';

// lottie-web se carga solo al abrir Test Lottie: es grande y el editor no lo necesita.
const loadLottie = () => import('lottie-web/build/player/lottie_svg').then((m) => m.default as unknown as LottiePlayer);

/**
 * Exporta la animación, la reproduce con lottie-web y, en un segundo
 * reproductor oculto, compara fotogramas con el motor propio.
 */
export function useLottieTest(artboard: Artboard, animation: Animation | null, images: readonly ImageAsset[] | undefined, restartKey: number) {
  const playerRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const json = useMemo(() => exportLottie(artboard, animation, { images }), [artboard, animation, images]);
  const [rows, setRows] = useState<ComparisonRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const bytes = useMemo(() => new Blob([JSON.stringify(json)]).size, [json]);

  useEffect(() => {
    const container = playerRef.current;
    if (!container) return;
    setError(null);
    let item: AnimationItem | null = null;
    let cancelled = false;
    loadLottie()
      .then((lottie) => {
        if (cancelled) return;
        item = lottie.loadAnimation({ container, renderer: 'svg', loop: json.meta.loop !== 'oneShot', autoplay: false, animationData: structuredClone(json) });
        // Igual que haría la app: la dirección de meta.direction se aplica en el reproductor.
        item.setDirection(json.meta.direction);
        if (json.meta.direction < 0) item.goToAndPlay(json.op - 1, true);
        else item.play();
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
    return () => {
      cancelled = true;
      item?.destroy();
    };
  }, [json, restartKey]);

  useEffect(() => {
    const container = probeRef.current;
    if (!container || !animation) {
      setRows([]);
      return;
    }
    let item: AnimationItem | null = null;
    let cancelled = false;
    loadLottie().then((lottie) => {
      if (cancelled) return;
      const probe = lottie.loadAnimation({ container, renderer: 'svg', loop: false, autoplay: false, animationData: structuredClone(json) });
      item = probe;
      const run = () => {
        try {
          setRows(compareFrames(createDomProbe(container, probe), artboard, animation, sampleFrames(json.op)));
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      };
      if (probe.isLoaded) run();
      else probe.addEventListener('DOMLoaded', run);
    });
    return () => {
      cancelled = true;
      item?.destroy();
    };
  }, [json, artboard, animation]);

  return { playerRef, probeRef, json, rows, error, bytes };
}
