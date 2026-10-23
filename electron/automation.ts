// Modo automatizado (ANIMADOR_AUTOMATION=1, lo ponen los checks al lanzar la app). Ningún diálogo nativo de mensaje
// llega a la pantalla: un check que cierra la ventana con cambios dejaba la confirmación abierta en el escritorio de
// Iván y había que pulsarla a mano. Los checks que prueban un diálogo instalan su propio mock encima de este.

export interface MessageBoxChoice {
  buttons?: string[];
  cancelId?: number;
}

export function isAutomation(env: Readonly<Record<string, string | undefined>>): boolean {
  return env.ANIMADOR_AUTOMATION === '1';
}

/** Respuesta sin preguntar: «No guardar» o «Descartar los cambios» si existen (cerrar sin colgarse); si no, Cancelar. */
export function automaticResponse({ buttons = [], cancelId }: MessageBoxChoice): number {
  const discard = buttons.findIndex((label) => label === 'No guardar' || label === 'Descartar los cambios');
  if (discard >= 0) return discard;
  return cancelId ?? 0;
}
