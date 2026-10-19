// Historial de deshacer/rehacer sobre estados inmutables.

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

export const HISTORY_LIMIT = 200;

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

/** Nuevo estado como paso deshacible. */
export function pushState<T>(history: History<T>, next: T, previous: T = history.present): History<T> {
  if (next === previous) return { ...history, present: next };
  return { past: [...history.past, previous].slice(-HISTORY_LIMIT), present: next, future: [] };
}

/** Sustituye el presente sin crear paso (estados intermedios de un arrastre). */
export function replaceState<T>(history: History<T>, next: T): History<T> {
  return { ...history, present: next };
}

export function undo<T>(history: History<T>): History<T> {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future] };
}

export function redo<T>(history: History<T>): History<T> {
  if (history.future.length === 0) return history;
  const [next, ...rest] = history.future;
  return { past: [...history.past, history.present], present: next, future: rest };
}
