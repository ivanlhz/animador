import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

const MARGIN = 8;
const GAP = 6;

/**
 * Posición fija del menú dentro de la ventana. Los paneles (Sidebar, panel inferior) recortan lo que
 * sobresale, así que el menú se saca de su flujo: debajo del botón (o encima si no cabe), alineado a su
 * borde izquierdo o derecho y desplazado lo justo para no salirse por los lados.
 */
export function placeMenu(anchor: DOMRect, menu: { width: number; height: number }, viewport: { width: number; height: number }, align: 'left' | 'right'): { left: number; top: number; maxHeight?: number } {
  const preferred = align === 'right' ? anchor.right - menu.width : anchor.left;
  const left = Math.max(MARGIN, Math.min(preferred, viewport.width - menu.width - MARGIN));
  const below = viewport.height - anchor.bottom - GAP - MARGIN;
  const above = anchor.top - GAP - MARGIN;
  if (menu.height <= below || below >= above) return { left, top: anchor.bottom + GAP, ...(menu.height > below ? { maxHeight: below } : {}) };
  const height = Math.min(menu.height, above);
  return { left, top: anchor.top - GAP - height, ...(menu.height > above ? { maxHeight: above } : {}) };
}

/** Abre y cierra un menú; se cierra al pulsar fuera o con Esc. `menuStyle` y `menuRef` lo colocan sin que el panel lo recorte. */
export function useDropdown<T extends HTMLElement>(align: 'left' | 'right' = 'left') {
  const [open, setOpen] = useState(false);
  const ref = useRef<T>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<{ left: number; top: number; maxHeight?: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPlacement(null);
      return;
    }
    const anchor = ref.current;
    const menu = menuRef.current;
    if (!anchor || !menu) return;
    setPlacement(placeMenu(anchor.getBoundingClientRect(), { width: menu.offsetWidth, height: menu.scrollHeight }, { width: window.innerWidth, height: window.innerHeight }, align));
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape') {
        event.preventDefault();
        setOpen(false);
      }
    };
    const close = () => setOpen(false);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  // Antes de medir, el menú se pinta invisible donde caiga; después, fijo en su sitio.
  const menuStyle: CSSProperties = placement
    ? { position: 'fixed', left: placement.left, top: placement.top, right: 'auto', maxHeight: placement.maxHeight, overflowY: placement.maxHeight ? 'auto' : undefined }
    : { position: 'fixed', left: 0, top: 0, right: 'auto', visibility: 'hidden' };

  return { open, setOpen, toggle: () => setOpen((v) => !v), ref, menuRef, menuStyle };
}
