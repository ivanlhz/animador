import { useMemo, useSyncExternalStore } from 'react';
import type { TextGeometry } from '../../model/types';
import type { TextStylePatch } from '../../store/editorStore';
import { editorStore, useEditor } from '../../store/useEditor';
import { fontFamilies } from '../../text/fonts';
import { loadSystemFace, systemFonts, systemFontsMessage, type SystemFace } from '../../text/systemFonts';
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
  const system = useSyncExternalStore(systemFonts.subscribe, systemFonts.getState);
  const systemFamilies = system.status === 'ready' ? system.families : [];
  /** Las del sistema que el documento aún no tiene (las que ya están se eligen como cualquier otra). */
  const systemOnly = systemFamilies.filter((f) => !families.some((known) => known.family === f.family));
  /** Caras del sistema de la familia actual de un peso que el documento todavía no embebe. */
  const systemWeights = (systemFamilies.find((f) => f.family === geometry.fontFamily)?.faces ?? []).map((face) => face.weight);
  const weights = [...new Set([...(family?.weights ?? [geometry.fontWeight]), ...systemWeights])].sort((a, b) => a - b);

  /** Embebe la cara del sistema en el documento y la aplica a este texto (como Load font…). */
  const embedFace = async (face: SystemFace) => {
    try {
      editorStore.addFontAsset(`${face.data.fullName}.ttf`, await loadSystemFace(face), nodeId);
    } catch (error) {
      editorStore.notify(`No se pudo leer la fuente ${face.data.fullName}: ${error instanceof Error ? error.message : String(error)}`, 'error');
    }
  };
  const closest = (faces: SystemFace[], weight: number) => faces.reduce((best, face) => (Math.abs(face.weight - weight) < Math.abs(best.weight - weight) ? face : best));

  return {
    families,
    /** La familia ya no está (fuente embebida quitada): se pinta con Inter. */
    missingFamily: !family,
    weights,
    systemFamilies: systemOnly,
    systemScanning: system.status === 'scanning' ? system : null,
    /** Pide permiso para leer las fuentes del sistema y lista las OFL (o dice por qué no se puede). */
    scanSystemFonts: async () => {
      const result = await systemFonts.scan();
      editorStore.notify(systemFontsMessage(result), result.status === 'ready' && result.families.length ? 'info' : 'error');
    },
    /** Elegir una familia: una conocida solo cambia el estilo; una del sistema se embebe (la cara más cercana al peso actual). */
    chooseFamily: (name: string) => {
      const fromSystem = systemOnly.find((f) => f.family === name);
      if (fromSystem) void embedFace(closest(fromSystem.faces, geometry.fontWeight));
      else setStyle({ fontFamily: name });
    },
    /** Elegir un peso que la familia solo tiene en el sistema lo embebe. */
    chooseWeight: (weight: number) => {
      const owned = family?.weights.includes(weight);
      const face = systemFamilies.find((f) => f.family === geometry.fontFamily)?.faces.find((f) => f.weight === weight);
      if (!owned && face) void embedFace(face);
      else setStyle({ fontWeight: weight });
    },
    /** Interlineado en px aunque esté en Auto. */
    lineHeight: layout.lineHeight,
    setStyle,
    /** Fixed parte del ancho que tiene ahora la caja, así el texto no salta. */
    setWidthMode: (mode: 'auto' | 'fixed') => setStyle({ width: mode === 'auto' ? null : Math.max(1, Math.ceil(layout.width)) }),
    loadFont: () => void loadFontFile(nodeId),
  };
}
