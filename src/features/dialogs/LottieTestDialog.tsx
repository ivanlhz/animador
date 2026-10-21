import { useState } from 'react';
import { exportWarnings } from '../../export/lottie';
import { OPACITY_TOLERANCE, POSITION_TOLERANCE } from '../../export/lottieComparison';
import { useActiveAnimation, useActiveArtboard, useEditor } from '../../store/useEditor';
import { useFileActions } from '../toolbar/useFileActions';
import { useCanvasPlayer } from './useCanvasPlayer';
import { useLottieTest } from './useLottieTest';

const SCREEN_WIDTH = 240;

/** Test Lottie: el Lottie exportado reproducido con lottie-web junto al motor propio. */
export function LottieTestDialog() {
  const artboard = useActiveArtboard();
  const animation = useActiveAnimation();
  const [runId, setRunId] = useState(0);
  const engine = useCanvasPlayer(artboard, animation, SCREEN_WIDTH, true, runId);
  const images = useEditor((s) => s.history.present.images);
  const test = useLottieTest(artboard, animation, images, runId);
  const { exportLottieFile } = useFileActions();
  const failures = test.rows.filter((r) => !r.ok).length;

  return (
    <div>
      <div className="compare">
        <div className="compare__column">
          <p className="eyebrow">Editor (motor propio)</p>
          <div className="phone" style={{ width: SCREEN_WIDTH + 28 }}>
            <div className="phone__screen" style={{ height: engine.height }}>
              <canvas ref={engine.canvasRef} style={{ width: SCREEN_WIDTH, height: engine.height }} />
            </div>
          </div>
        </div>
        <div className="compare__column">
          <p className="eyebrow">Lottie exportado (lottie-web)</p>
          <div className="phone" style={{ width: SCREEN_WIDTH + 28 }}>
            <div className="phone__screen" style={{ height: engine.height }}>
              <div ref={test.playerRef} className="lottie-host" data-testid="lottie-player" style={{ width: SCREEN_WIDTH, height: engine.height }} />
            </div>
          </div>
        </div>
        <div style={{ minWidth: 360 }}>
          <p className="eyebrow">Exportación</p>
          <p style={{ lineHeight: 1.7, margin: '6px 0 14px' }}>
            {animation ? animation.name : 'Sin animación (Lottie estático)'}
            {test.json && ` · ${test.json.fr} fps · frames ${test.json.ip} a ${test.json.op}`}
            {animation?.loop === 'pingPong' ? ' (Ping-Pong horneado: ida y vuelta)' : ''} · {(test.bytes / 1024).toFixed(1)} KB
          </p>
          <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
            <button className="btn" onClick={() => setRunId((n) => n + 1)}>
              Reiniciar ambos
            </button>
            <button className="btn btn--primary" onClick={exportLottieFile}>
              Descargar JSON
            </button>
          </div>
          {exportWarnings(animation, artboard).map((warning) => (
            <p key={warning} className="status-bad" data-testid="export-warning" style={{ lineHeight: 1.5 }}>
              {warning}
            </p>
          ))}
          {test.exportError && <p className="status-bad">No se puede exportar el Lottie: {test.exportError}</p>}
          {test.error && <p className="status-bad">Error de lottie-web: {test.error}</p>}
          <p className="eyebrow">Comparación de fotogramas</p>
          {test.rows.length === 0 ? (
            <p className="empty">No hay capas animadas que comparar.</p>
          ) : (
            <>
              <p className={failures ? 'status-bad' : 'status-ok'} data-testid="lottie-comparison-status">
                {failures ? `${failures} diferencias por encima de la tolerancia` : `Coinciden las ${test.rows.length} muestras`} (±{POSITION_TOLERANCE} px, ±{OPACITY_TOLERANCE * 100} % opacidad)
              </p>
              <div style={{ maxHeight: 300, overflow: 'auto' }}>
                <table className="compare__table">
                  <thead>
                    <tr>
                      <th>Frame</th>
                      <th style={{ textAlign: 'left' }}>Capa</th>
                      <th>Δ pos (px)</th>
                      <th>Opacidad editor</th>
                      <th>Opacidad Lottie</th>
                    </tr>
                  </thead>
                  <tbody>
                    {test.rows.map((row, i) => (
                      <tr key={i} className={row.ok ? '' : 'status-bad'}>
                        <td>{row.frame}</td>
                        <td style={{ textAlign: 'left' }}>{row.nodeName}</td>
                        <td>{row.positionError.toFixed(3)}</td>
                        <td>{row.opacityEngine.toFixed(3)}</td>
                        <td>{row.opacityLottie.toFixed(3)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
      <div ref={test.probeRef} style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0, pointerEvents: 'none' }} aria-hidden="true" />
    </div>
  );
}
