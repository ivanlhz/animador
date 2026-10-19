import { useMemo } from 'react';
import type { TextGeometry } from '../../model/types';
import type { TextStylePatch } from '../../store/editorStore';
import { editorStore, useEditor } from '../../store/useEditor';
import { fontFamilies } from '../../text/fonts';
import { layoutText } from '../../text/layout';
import { useFileActions } from '../toolbar/useFileActions';

export const WEIGHT_NAMES: Record<number, string> = {
  100: 'Thin',
  200: 'ExtraLight',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'SemiBold',
  700: 'Bold',
  800: 'ExtraBold',
  900: 'Black',
};

/** Datos y acciones de la sección Text del Inspector para un texto. */
export function useTextInspector(nodeId: string, geometry: TextGeometry) {
  const fonts = useEditor((s) => s.history.present.fonts);
  const families = useMemo(() => fontFamilies(fonts), [fonts]);
  const { loadFontFile } = useFileActions();
  const layout = layoutText(geometry);
  const family = families.find((f) => f.family === geometry.fontFamily);
  const setStyle = (patch: TextStylePatch, transient = false) => editorStore.setTextStyle(nodeId, patch, { transient });

  return {
    families,
    /** La familia ya no está (fuente embebida quitada): se pinta con Inter. */
    missingFamily: !family,
    weights: family?.weights ?? [geometry.fontWeight],
    /** Interlineado en px aunque esté en Auto. */
    lineHeight: layout.lineHeight,
    setStyle,
    /** Fixed parte del ancho que tiene ahora la caja, así el texto no salta. */
    setWidthMode: (mode: 'auto' | 'fixed') => setStyle({ width: mode === 'auto' ? null : Math.max(1, Math.ceil(layout.width)) }),
    loadFont: () => void loadFontFile(nodeId),
  };
}
