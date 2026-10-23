// Tabla de atajos (los de Rive documentados en docs/rive-flujo.md, sección 2).
// Se usa para el manejador de teclado y para el panel de ayuda (Shift+/).
// Se comparan por event.code para que funcionen igual con teclado español.
import { DEFAULT_ELASTIC, EASING_PRESETS } from '../engine/easing';
import type { AlignAction } from '../model/align';
import type { EditorStore, SidebarTab, ToolId } from '../store/editorStore';

export interface Shortcut {
  combo: string;
  description: string;
  match: (event: KeyboardEvent) => boolean;
  run: (store: EditorStore, event: KeyboardEvent) => void;
}

const ctrl = (e: KeyboardEvent) => e.ctrlKey || e.metaKey;
const plain = (e: KeyboardEvent) => !ctrl(e) && !e.altKey;
const code = (value: string, options: { ctrl?: boolean; shift?: boolean; alt?: boolean } = {}) => (e: KeyboardEvent) =>
  e.code === value && ctrl(e) === !!options.ctrl && (options.shift === undefined || e.shiftKey === options.shift) && e.altKey === !!options.alt;

/** Animate con una animación en el Timeline (no con el Graph abierto): ahí ← y → recorren los frames en vez de empujar la selección. */
export const timelineVisible = (s: EditorStore): boolean => s.getState().mode === 'animate' && s.getState().activeStateMachineId === null && s.animation !== null;

const easing = (id: string) => EASING_PRESETS.find((p) => p.id === id)!.interpolation;

const tool = (key: string, id: ToolId, name: string): Shortcut => ({
  combo: key,
  description: `Herramienta ${name}`,
  match: (e) => plain(e) && !e.shiftKey && e.code === `Key${key}`,
  run: (store) => store.setTool(id),
});

// Align de Rive (docs/rive-flujo.md §2, tabla "Align and origin" de keyboard-shortcuts):
// Top/Bottom = Shift+W/S, Left/Right = Shift+A/D, Center (horizontal) / Middle (vertical) = Shift+H/V.
const alignShortcut = (letter: string, action: AlignAction, description: string): Shortcut => ({
  combo: `Shift + ${letter}`,
  description,
  match: (e) => e.code === `Key${letter}` && e.shiftKey && plain(e),
  run: (store) => store.alignSelection(action),
});

const ALIGN_SHORTCUTS: Shortcut[] = [
  alignShortcut('W', 'top', 'Align Top'),
  alignShortcut('S', 'bottom', 'Align Bottom'),
  alignShortcut('A', 'left', 'Align Left'),
  alignShortcut('D', 'right', 'Align Right'),
  alignShortcut('H', 'centerH', 'Align Center (centra en horizontal)'),
  alignShortcut('V', 'middleV', 'Align Middle (centra en vertical)'),
];

/** Ctrl+1..3 en el orden de la Sidebar de Rive (docs/rive-flujo.md §1). Ctrl+4 abre las animaciones (panel inferior, modo Animate). */
const SIDEBAR_KEYS: Record<string, SidebarTab> = { Digit1: 'hierarchy', Digit2: 'data', Digit3: 'assets' };

/** Borra lo que toque según el contexto: Graph, keys seleccionadas o capas. Lo comparten la tecla y Edit > Delete del menú nativo. */
export function deleteCurrentSelection(s: EditorStore): void {
  const state = s.getState();
  if (state.activeStateMachineId && state.graphSelection) s.deleteGraphSelection();
  else if (state.selectedKeyIds.length) s.deleteSelectedKeys();
  // En Edit Vertices, sin keys seleccionadas, Supr borra vértices; nunca el trazado (para eso se sale del modo).
  else if (state.vertexEdit) s.deleteSelectedVertices();
  else s.deleteSelection();
}

/** El Timeline está a la vista y tiene keys seleccionadas: Copiar, Pegar y Duplicar actúan sobre ellas y no sobre las capas. */
export function keysAreTheContext(s: EditorStore): boolean {
  return timelineVisible(s) && s.getState().selectedKeyIds.length > 0;
}

/** Duplica las keys seleccionadas si el Timeline es el contexto, y si no las capas. Lo comparten la tecla y Edit > Duplicate del menú nativo. */
export function duplicateCurrentSelection(s: EditorStore): void {
  if (keysAreTheContext(s)) s.duplicateSelectedKeys();
  else s.duplicateSelection();
}

export const SHORTCUTS: Shortcut[] = [
  tool('V', 'select', 'Select'),
  tool('Q', 'translate', 'Translate'),
  tool('W', 'rotate', 'Rotate'),
  tool('E', 'scale', 'Scale'),
  tool('R', 'rectangle', 'Rectangle'),
  tool('O', 'ellipse', 'Ellipse'),
  tool('P', 'pen', 'Pen'),
  tool('T', 'text', 'Text'),
  tool('A', 'artboard', 'Artboard'),
  tool('G', 'group', 'Group'),
  tool('B', 'bone', 'Bone'),
  { combo: 'Tab', description: 'Cambiar entre Design y Animate', match: (e) => e.code === 'Tab' && plain(e), run: (s) => s.toggleMode() },
  {
    combo: 'Space',
    description: 'Play / pausa (Animate); con una State Machine en el Graph, la reproduce',
    match: (e) => e.code === 'Space' && plain(e) && !e.shiftKey,
    run: (s) => {
      if (s.getState().mode !== 'animate') return;
      if (s.getState().activeStateMachineId) s.toggleStateMachine();
      else s.togglePlay();
    },
  },
  { combo: 'Shift + Space', description: 'Reproducir / parar la State Machine (Play SM)', match: (e) => e.code === 'Space' && plain(e) && e.shiftKey, run: (s) => s.toggleStateMachine() },
  { combo: ',  /  .', description: 'Playhead 1 frame atrás / adelante', match: (e) => (e.code === 'Comma' || e.code === 'Period') && plain(e) && !e.shiftKey, run: (s, e) => s.stepPlayhead(e.code === 'Comma' ? -1 : 1) },
  { combo: 'Shift + ,  /  .', description: 'Playhead 10 frames', match: (e) => (e.code === 'Comma' || e.code === 'Period') && plain(e) && e.shiftKey, run: (s, e) => s.stepPlayhead(e.code === 'Comma' ? -10 : 10) },
  {
    combo: 'Ctrl + Shift + ,  /  .',
    description: 'Playhead al inicio / al final',
    match: (e) => (e.code === 'Comma' || e.code === 'Period') && ctrl(e) && e.shiftKey,
    run: (s, e) => s.setPlayhead(e.code === 'Comma' ? 0 : s.animation?.durationFrames ?? 0),
  },
  { combo: 'Ctrl + Z', description: 'Deshacer', match: code('KeyZ', { ctrl: true, shift: false }), run: (s) => s.undo() },
  { combo: 'Ctrl + Shift + Z  /  Ctrl + Y', description: 'Rehacer', match: (e) => code('KeyZ', { ctrl: true, shift: true })(e) || code('KeyY', { ctrl: true, shift: false })(e), run: (s) => s.redo() },
  ...ALIGN_SHORTCUTS,
  { combo: 'Ctrl + D', description: 'Duplicar la selección', match: code('KeyD', { ctrl: true, shift: false }), run: (s) => duplicateCurrentSelection(s) },
  { combo: 'Ctrl + G', description: 'Agrupar', match: code('KeyG', { ctrl: true, shift: false }), run: (s) => s.groupSelection() },
  { combo: 'Ctrl + Shift + G', description: 'Desagrupar', match: code('KeyG', { ctrl: true, shift: true }), run: (s) => s.ungroupSelection() },
  { combo: 'Ctrl + ]  /  [', description: 'Subir / bajar en el orden de capas', match: (e) => (e.code === 'BracketRight' || e.code === 'BracketLeft') && ctrl(e) && !e.altKey, run: (s, e) => s.reorderSelection(e.code === 'BracketRight' ? 'forward' : 'backward') },
  // AltGr en Windows llega como Ctrl+Alt: en teclado español AltGr+` escribe "[" y no debe mandar la capa al fondo.
  { combo: 'Ctrl + Alt + ]  /  [', description: 'Al tope / al fondo', match: (e) => (e.code === 'BracketRight' || e.code === 'BracketLeft') && ctrl(e) && e.altKey && !e.getModifierState('AltGraph'), run: (s, e) => s.reorderSelection(e.code === 'BracketRight' ? 'front' : 'back') },
  // Alternativa para teclado español, donde [ y ] van con AltGr. No chocan con el nudge: este exige que no haya Ctrl.
  { combo: 'Ctrl + ↑  /  ↓', description: 'Subir / bajar en el orden de capas', match: (e) => (e.code === 'ArrowUp' || e.code === 'ArrowDown') && ctrl(e) && !e.altKey && !e.shiftKey, run: (s, e) => s.reorderSelection(e.code === 'ArrowUp' ? 'forward' : 'backward') },
  { combo: 'Ctrl + Shift + ↑  /  ↓', description: 'Al tope / al fondo', match: (e) => (e.code === 'ArrowUp' || e.code === 'ArrowDown') && ctrl(e) && !e.altKey && e.shiftKey, run: (s, e) => s.reorderSelection(e.code === 'ArrowUp' ? 'front' : 'back') },
  {
    combo: '←  /  →  (Shift: 10)',
    description: 'Animate con Timeline: playhead 1 frame atrás / adelante (Shift: 10). Fuera de él, empujan la selección',
    match: (e) => (e.code === 'ArrowLeft' || e.code === 'ArrowRight') && plain(e),
    run: (s, e) => {
      const step = e.shiftKey ? 10 : 1;
      const sign = e.code === 'ArrowLeft' ? -1 : 1;
      if (timelineVisible(s)) s.stepPlayhead(sign * step);
      else s.nudgeSelection(sign * step, 0);
    },
  },
  {
    combo: 'Inicio  /  Fin',
    description: 'Animate con Timeline: playhead al primer / último frame',
    match: (e) => (e.code === 'Home' || e.code === 'End') && plain(e) && !e.shiftKey,
    run: (s, e) => {
      if (!timelineVisible(s)) return;
      s.setPlaying(false);
      s.setPlayhead(e.code === 'Home' ? 0 : s.animation?.durationFrames ?? 0);
    },
  },
  {
    combo: '↑  /  ↓  (Shift: 10)',
    description: 'Empujar la selección en vertical (crea keys de y en Animate)',
    match: (e) => (e.code === 'ArrowUp' || e.code === 'ArrowDown') && plain(e),
    run: (s, e) => s.nudgeSelection(0, (e.code === 'ArrowUp' ? -1 : 1) * (e.shiftKey ? 10 : 1)),
  },
  {
    combo: 'Alt + ←  /  →  (Shift: 10)',
    description: 'Empujar la selección en horizontal (en Animate, donde ← y → mueven el playhead)',
    match: (e) => (e.code === 'ArrowLeft' || e.code === 'ArrowRight') && e.altKey && !ctrl(e),
    run: (s, e) => s.nudgeSelection((e.code === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1), 0),
  },
  {
    combo: 'Backspace  /  Supr',
    description: 'Borrar la selección (o las keys seleccionadas, o el estado, transición o listener del Graph)',
    match: (e) => (e.code === 'Backspace' || e.code === 'Delete') && plain(e),
    run: (s) => deleteCurrentSelection(s),
  },
  { combo: 'Y', description: 'Modo origen (Freeze): las flechas mueven el pivote y el dibujo se queda quieto', match: (e) => e.code === 'KeyY' && plain(e) && !e.shiftKey, run: (s) => s.toggleOriginMode() },
  { combo: 'F', description: 'Encuadrar la selección', match: (e) => e.code === 'KeyF' && plain(e) && !e.shiftKey, run: (s) => s.requestFrameSelection() },
  { combo: 'Esc', description: 'Salir de Edit Vertices; fuera de él, seleccionar el padre', match: (e) => e.code === 'Escape' && plain(e), run: (s) => (s.getState().vertexEdit ? s.exitVertexEdit() : s.selectParent()) },
  {
    combo: 'Enter',
    description: 'Edit Vertices: entra en la edición de vértices del trazado seleccionado y, dentro, sale',
    // Con el foco en un botón o enlace, Enter es suyo (activarlo).
    match: (e) => (e.code === 'Enter' || e.code === 'NumpadEnter') && plain(e) && !e.shiftKey && !(e.target instanceof HTMLElement && e.target.closest('button, a, summary, [role="button"]')),
    run: (s) => s.toggleVertexEdit(),
  },
  { combo: 'Shift + K', description: 'Key a todos los vértices del trazado seleccionado', match: (e) => e.code === 'KeyK' && e.shiftKey && plain(e), run: (s) => s.keyAllVertices() },
  {
    combo: '1 … 0',
    description: 'Opacidad en pasos del 10 % (0 = 100 %)',
    match: (e) => /^Digit\d$/.test(e.code) && plain(e) && !e.shiftKey,
    run: (s, e) => {
      const digit = Number(e.code.slice(5));
      s.setSelectionOpacity(digit === 0 ? 1 : digit / 10);
    },
  },
  { combo: 'F6', description: 'Interpolación Hold en las keys seleccionadas', match: code('F6', { shift: false }), run: (s) => s.setInterpolation({ type: 'hold' }) },
  { combo: 'F7', description: 'Interpolación Linear', match: code('F7', { shift: false }), run: (s) => s.setInterpolation({ type: 'linear' }) },
  { combo: 'F10', description: 'Interpolación Elastic (Ease Out, Amplitude 1, Period 0,5)', match: code('F10', { shift: false }), run: (s) => s.setInterpolation(DEFAULT_ELASTIC) },
  { combo: 'F8', description: 'Cubic Ease In Out', match: code('F8', { shift: false }), run: (s) => s.setInterpolation(easing('easeInOut')) },
  { combo: 'Shift + F8', description: 'Cubic Ease In', match: code('F8', { shift: true }), run: (s) => s.setInterpolation(easing('easeIn')) },
  { combo: 'Ctrl + Shift + F8', description: 'Cubic Ease Out', match: code('F8', { ctrl: true, shift: true }), run: (s) => s.setInterpolation(easing('easeOut')) },
  { combo: 'Ctrl + 1 / 2 / 3', description: 'Pestañas Hierarchy / Data / Assets', match: (e) => ctrl(e) && !e.shiftKey && !e.altKey && Object.hasOwn(SIDEBAR_KEYS, e.code), run: (s, e) => s.setSidebarTab(SIDEBAR_KEYS[e.code]) },
  { combo: 'Ctrl + 4', description: 'Animations: pasa a Animate y muestra la lista en el panel inferior', match: (e) => ctrl(e) && !e.shiftKey && !e.altKey && e.code === 'Digit4', run: (s) => s.setMode('animate') },
  { combo: 'PageUp  /  PageDown', description: 'Animación anterior / siguiente', match: (e) => (e.code === 'PageUp' || e.code === 'PageDown') && plain(e), run: (s, e) => {
    const list = s.artboard.animations;
    const index = list.findIndex((a) => a.id === s.getState().activeAnimationId);
    const next = list[(index + (e.code === 'PageDown' ? 1 : -1) + list.length) % list.length];
    if (next) s.selectAnimation(next.id);
  } },
  { combo: 'Shift + /', description: 'Panel de atajos', match: (e) => (e.key === '?' || (e.code === 'Slash' && e.shiftKey)) && !ctrl(e), run: (s) => s.openDialog('shortcuts') },
];

/** Atajos que Rive tiene y aquí todavía no: se listan en la ayuda para no inventarlos. */
export const MISSING_SHORTCUTS = [
  'N Components, B Bones, Shift+B Weight y el resto de herramientas de rigging',
  'Ctrl+C / Ctrl+V / Ctrl+X de capas, y Ctrl+X de keys (las keys ya se copian y pegan)',
  'Alt+arrastrar para duplicar y Alt+, / . para mover keys',
  'Ctrl+, / . para saltar de key en key y U para revelar keys',
  'Shift+F3 Graph Editor y F9 Cubic Value',
  'Origin (Alt+W/S/A/D/H/V) y Distribute, que en Rive no tiene atajo documentado',
  'Ctrl+M para desactivar una layer de State Machine',
];
