export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Un rombo del Timeline: las keys que representa (una, o todas las del frame en la fila resumen) y su caja en pantalla. */
export interface KeyBox {
  ids: string[];
  box: Box;
}

export function boxBetween(a: readonly [number, number], b: readonly [number, number]): Box {
  return { minX: Math.min(a[0], b[0]), minY: Math.min(a[1], b[1]), maxX: Math.max(a[0], b[0]), maxY: Math.max(a[1], b[1]) };
}

const touches = (a: Box, b: Box) => a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;

/** Keys cuyos rombos toca el rectángulo (intersección, como el marquee del Stage). Un rombo resumen aporta todas sus keys. */
export function keysInBox(keys: readonly KeyBox[], rect: Box): string[] {
  const hits = new Set<string>();
  for (const { ids, box } of keys) if (touches(box, rect)) for (const id of ids) hits.add(id);
  return [...hits];
}

/**
 * Selección resultante del rectángulo. Sin Shift sustituye lo que había. Con Shift alterna, igual que el
 * marquee del Stage: lo que ya estaba y el rectángulo vuelve a tocar se quita; lo demás se suma.
 */
export function combineMarquee(base: readonly string[], hits: readonly string[], additive: boolean): string[] {
  if (!additive) return [...hits];
  return [...base.filter((id) => !hits.includes(id)), ...hits.filter((id) => !base.includes(id))];
}
