import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { Vec2 } from '../../model/types';
import { editorStore } from '../../store/useEditor';

/** Rango vertical visible del editor de curva: deja sitio a curvas que se pasan (Back). */
export const CURVE_Y_MIN = -0.6;
export const CURVE_Y_MAX = 1.6;

export function curveToScreen([x, y]: Vec2, size: number, padding: number): Vec2 {
  const inner = size - padding * 2;
  return [padding + x * inner, padding + ((CURVE_Y_MAX - y) / (CURVE_Y_MAX - CURVE_Y_MIN)) * inner];
}

function screenToCurve([sx, sy]: Vec2, size: number, padding: number): Vec2 {
  const inner = size - padding * 2;
  const x = Math.min(1, Math.max(0, (sx - padding) / inner));
  const y = CURVE_Y_MAX - ((sy - padding) / inner) * (CURVE_Y_MAX - CURVE_Y_MIN);
  return [x, Math.round(y * 1000) / 1000];
}

/** Arrastre de los dos manejadores; x se limita a 0..1 como en CSS y en Rive. */
export function useCurveDrag(size: number, padding: number, onChange: (handle: 1 | 2, point: Vec2, transient: boolean) => void) {
  const svgRef = useRef<SVGSVGElement>(null);
  const onHandlePointerDown = (handle: 1 | 2) => (event: ReactPointerEvent<SVGCircleElement>) => {
    event.stopPropagation();
    const svg = svgRef.current;
    if (!svg) return;
    editorStore.beginTransaction();
    const toCurve = (e: PointerEvent | ReactPointerEvent) => {
      const rect = svg.getBoundingClientRect();
      return screenToCurve([e.clientX - rect.left, e.clientY - rect.top], size, padding);
    };
    const onMove = (move: PointerEvent) => onChange(handle, toCurve(move), true);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      editorStore.endTransaction();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };
  return { svgRef, onHandlePointerDown };
}
