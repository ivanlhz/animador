import { useState } from 'react';
import { editorStore, useActiveAnimation, useActiveArtboard } from '../../store/useEditor';
import { useCanvasPlayer } from './useCanvasPlayer';

const PHONE_SCREEN_WIDTH = 272;

/** Preview dentro de un marco de móvil, con el motor propio. */
export function PreviewDialog() {
  const artboard = useActiveArtboard();
  const animation = useActiveAnimation();
  const [runId, setRunId] = useState(0);
  const { canvasRef, height } = useCanvasPlayer(artboard, animation, PHONE_SCREEN_WIDTH, true, runId);

  return (
    <div className="compare">
      <div className="phone">
        <div className="phone__notch" />
        <div className="phone__screen" style={{ height }}>
          <canvas ref={canvasRef} style={{ width: PHONE_SCREEN_WIDTH, height }} />
        </div>
      </div>
      <div style={{ maxWidth: 320 }}>
        <p className="eyebrow">Animation</p>
        <select className="select" value={animation?.id ?? ''} onChange={(e) => editorStore.selectAnimation(e.target.value || null)} style={{ marginBottom: 16 }}>
          <option value="">(sin animación)</option>
          {artboard.animations.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <p style={{ color: 'var(--ink-soft)', lineHeight: 1.6 }}>
          {artboard.width} × {artboard.height} a escala del móvil. One-Shot se queda en el último frame; pulsa repetir para verla otra vez.
        </p>
        <button className="btn" onClick={() => setRunId((n) => n + 1)}>
          Repetir
        </button>
      </div>
    </div>
  );
}
