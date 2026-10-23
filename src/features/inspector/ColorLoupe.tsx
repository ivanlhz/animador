// Lupa del cuentagotas: solo pinta. Un círculo con los píxeles ampliados alrededor del puntero, una retícula en el
// píxel central y el HEX debajo. La capa que la contiene cubre la ventana para que el clic no llegue a nada de debajo.
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { clampLoupe, type Lens } from '../../ui/loupe';

/** Píxeles de lado de la rejilla (impar, para que haya uno central) y cuánto se amplía cada uno. */
export const LOUPE_SIZE = 11;
const ZOOM = 10;
const BORDER = 3;
const DIAMETER = LOUPE_SIZE * ZOOM + BORDER * 2;
const LABEL_HEIGHT = 26;

interface ColorLoupeProps {
  lens: Lens | null;
  x: number;
  y: number;
}

export function ColorLoupe({ lens, x, y }: ColorLoupeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !lens) return;
    const pixels = ctx.createImageData(lens.size, lens.size);
    lens.cells.forEach((cell, i) => pixels.data.set(cell ? [cell[0], cell[1], cell[2], 255] : [0, 0, 0, 0], i * 4));
    ctx.putImageData(pixels, 0, 0);
  }, [lens]);

  const at = clampLoupe(x, y, DIAMETER, LABEL_HEIGHT, window.innerWidth, window.innerHeight);

  return createPortal(
    <div className="loupe-layer" role="presentation">
      <div className="loupe" data-testid="color-loupe" style={{ left: at.x - DIAMETER / 2, top: at.y - DIAMETER / 2, width: DIAMETER, height: DIAMETER, borderWidth: BORDER }}>
        <canvas ref={canvasRef} className="loupe__pixels" width={LOUPE_SIZE} height={LOUPE_SIZE} />
        <span className="loupe__reticle" style={{ width: ZOOM, height: ZOOM }} />
      </div>
      <span className="loupe__hex" data-testid="color-loupe-hex" style={{ left: at.x, top: at.y + DIAMETER / 2 + 4 }}>
        {lens?.hex ?? 'sin color'}
      </span>
    </div>,
    document.body,
  );
}
