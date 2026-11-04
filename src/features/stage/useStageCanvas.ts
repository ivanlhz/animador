import { useEffect, useRef, useState } from 'react';
import { EMPTY_BOUNDS, isEmptyBounds, pathsBounds, unionBounds } from '../../geometry/pathOps';
import { localBounds } from '../../model/editing';
import { findNode } from '../../model/tree';
import type { Artboard } from '../../model/types';
import { drawArtboard } from '../../render/canvasRenderer';
import { worldMatrixOf } from '../../render/scene';
import { editorStore, useEditor } from '../../store/useEditor';
import { canvasPalette, useResolvedTheme } from '../../ui/theme';
import { registerStageSampler, renderCleanStage } from './cleanStage';
import { drawOverlay, type OverlayInput } from './drawOverlay';
import { fitViewport, viewMatrix } from './stageGeometry';

/** Tamaño del canvas, encuadre automático y pintado de artboard + interfaz. */
export function useStageCanvas(overlay: Omit<OverlayInput, 'viewport'>) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const viewport = useEditor((s) => s.viewport);
  const frameRequest = useEditor((s) => s.frameRequest);
  const artboardId = useEditor((s) => s.activeArtboardId);
  // Las imágenes se decodifican aparte: al terminar una, el Stage se repinta con ella.
  useEditor((s) => s.imagesVersion);
  // Lo mismo con las fuentes del catálogo: hasta que llega la descarga el texto se pinta con Inter, y al llegar se repinta con la suya.
  useEditor((s) => s.fontsVersion);
  // Re-pinta el canvas al cambiar de tema: sus colores salen de las variables CSS.
  useResolvedTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  const fittedFor = useRef<string | null>(null);

  // Si el Stage cambia de tamaño (p. ej. aparece el Timeline), el contenido se queda centrado.
  const previousSize = useRef(size);
  useEffect(() => {
    const previous = previousSize.current;
    previousSize.current = size;
    if (previous.width === 0 || size.width === 0 || fittedFor.current !== artboardId) return;
    const view = editorStore.getState().viewport;
    editorStore.setViewport({ ...view, panX: view.panX + (size.width - previous.width) / 2, panY: view.panY + (size.height - previous.height) / 2 });
  }, [size, artboardId]);

  // Encuadra el artboard al cambiar de artboard o al tener tamaño por primera vez.
  useEffect(() => {
    if (size.width === 0 || fittedFor.current === artboardId) return;
    fittedFor.current = artboardId;
    const artboard = editorStore.artboard;
    editorStore.setViewport(fitViewport({ minX: 0, minY: 0, maxX: artboard.width, maxY: artboard.height }, size.width, size.height));
  }, [size, artboardId]);

  // F: encuadra la selección (o el artboard si no hay).
  useEffect(() => {
    if (frameRequest === 0 || size.width === 0) return;
    const artboard: Artboard = editorStore.artboard;
    let bounds = { ...EMPTY_BOUNDS };
    for (const id of editorStore.getState().selection) {
      const node = findNode(artboard, id);
      const world = worldMatrixOf(artboard, id);
      if (!node || !world) continue;
      const local = localBounds(node, world);
      if (isEmptyBounds(local)) continue;
      const corners = pathsBounds(
        [{ vertices: [[local.minX, local.minY], [local.maxX, local.minY], [local.maxX, local.maxY], [local.minX, local.maxY]], inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]], outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]], closed: true }],
        world,
      );
      bounds = unionBounds(bounds, corners);
    }
    if (isEmptyBounds(bounds)) bounds = { minX: 0, minY: 0, maxX: artboard.width, maxY: artboard.height };
    editorStore.setViewport(fitViewport(bounds, size.width, size.height, 90));
  }, [frameRequest, size]);

  // El cuentagotas pide un render limpio con lo que el Stage muestra ahora mismo (fotograma y encuadre actuales).
  const shown = useRef({ artboard: overlay.artboard, viewport });
  shown.current = { artboard: overlay.artboard, viewport };
  useEffect(
    () =>
      registerStageSampler(() => {
        const canvas = canvasRef.current;
        return canvas ? renderCleanStage(canvas, shown.current.artboard, shown.current.viewport) : null;
      }),
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || size.width === 0) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(size.width * dpr) || canvas.height !== Math.round(size.height * dpr)) {
      canvas.width = Math.round(size.width * dpr);
      canvas.height = Math.round(size.height * dpr);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const view = viewMatrix(viewport);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.shadowColor = canvasPalette().shadow;
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#fff';
    ctx.fillRect(view[4], view[5], overlay.artboard.width * view[0], overlay.artboard.height * view[3]);
    ctx.restore();
    drawArtboard(ctx, overlay.artboard, [view[0] * dpr, 0, 0, view[3] * dpr, view[4] * dpr, view[5] * dpr], true, true);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawOverlay(ctx, { ...overlay, viewport });
    ctx.restore();
  });

  return { canvasRef, viewport };
}
