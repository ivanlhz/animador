import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { canConnect } from '../../model/stateMachine';
import type { StateMachineLayer, Vec2 } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import { freeStatePosition, handleNear, NODE_HEIGHT, NODE_WIDTH, placeMenu, stateAtPoint, statesInRect, draggedStates, transitionsInRect, type HandleSpot, type MenuPlacement } from './graphGeometry';

/** Tipo MIME con el que la lista de Animations arrastra una animación al Graph. */
export const ANIMATION_DRAG_TYPE = 'application/x-animador-animation';

type Drag =
  | { kind: 'move'; start: Vec2; items: { id: string; origin: Vec2 }[]; moved: boolean }
  | { kind: 'connect'; fromId: string; from: Vec2; moved: boolean }
  | { kind: 'marquee'; start: Vec2; additive: boolean; base: string[]; baseTransitions: string[]; moved: boolean };

/** Flecha provisional mientras se arrastra desde un asa. */
export interface ConnectDraft {
  fromId: string;
  from: Vec2;
  to: Vec2;
  /** Estado bajo el cursor y si la transición hasta él está permitida. */
  targetId: string | null;
  valid: boolean;
}

export interface GraphMenu {
  /** Posición en el lienzo del Graph (donde irá el estado). */
  at: Vec2;
  /** Posición en pantalla del menú. */
  client: Vec2;
}

const DRAG_THRESHOLD = 3;

/**
 * Traduce el ratón en el Graph a acciones del store: arrastrar nodos (un solo
 * paso de deshacer), el asa que aparece al acercarse al borde de un estado y la
 * flecha provisional hasta el destino, soltar una animación para crear un
 * estado, el menú del clic derecho y el botón + de la barra.
 */
export function useGraphInteraction(layer: StateMachineLayer | null) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [connect, setConnect] = useState<ConnectDraft | null>(null);
  const [handle, setHandle] = useState<HandleSpot | null>(null);
  const [menu, setMenu] = useState<GraphMenu | null>(null);
  /** Rectángulo de selección en curso, en coordenadas del lienzo. */
  const [marquee, setMarquee] = useState<{ from: Vec2; to: Vec2 } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  /** null hasta medir el menú: se pinta oculto en el clic y luego se coloca dentro de la ventana. */
  const [menuPlacement, setMenuPlacement] = useState<MenuPlacement | null>(null);

  useLayoutEffect(() => {
    const element = menuRef.current;
    if (!menu || !element) {
      setMenuPlacement(null);
      return;
    }
    setMenuPlacement(placeMenu(menu.client, { width: element.offsetWidth, height: element.scrollHeight }, { width: window.innerWidth, height: window.innerHeight }));
  }, [menu]);

  // El menú del clic derecho se cierra al pulsar fuera, con Esc (sin que Esc llegue a los atajos) o al cambiar el tamaño de la ventana.
  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setMenu(null);
    };
    const onResize = () => setMenu(null);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
    };
  }, [menu]);

  /** Cliente -> coordenadas del lienzo (ya cuenta el scroll porque el lienzo se desplaza con él). */
  const toCanvas = (clientX: number, clientY: number): Vec2 => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return [clientX - rect.left, clientY - rect.top];
  };

  /** Exit no tiene salidas: nunca enseña asa. */
  const withoutHandle = new Set(layer?.states.filter((s) => s.kind === 'exit').map((s) => s.id) ?? []);

  const startConnect = (event: ReactPointerEvent<HTMLElement>, spot: HandleSpot) => {
    event.stopPropagation();
    setMenu(null);
    canvasRef.current?.setPointerCapture(event.pointerId);
    drag.current = { kind: 'connect', fromId: spot.stateId, from: spot.at, moved: false };
    setConnect({ fromId: spot.stateId, from: spot.at, to: toCanvas(event.clientX, event.clientY), targetId: null, valid: false });
  };

  const onNodePointerDown = (event: ReactPointerEvent<HTMLElement>, stateId: string) => {
    if (event.button !== 0 || !layer) return;
    event.stopPropagation();
    setMenu(null);
    canvasRef.current?.setPointerCapture(event.pointerId);
    const state = layer.states.find((s) => s.id === stateId);
    if (!state) return;
    const { graphStates, graphSelection } = editorStore.getState();
    const selected = graphSelection?.kind === 'state' || graphSelection?.kind === 'transition' ? graphStates : [];
    // Shift suma o quita el estado; pulsar uno que ya forma parte de varios los arrastra a todos.
    if (event.shiftKey) editorStore.toggleGraphState(stateId);
    else if (!selected.includes(stateId)) editorStore.selectGraph({ kind: 'state', id: stateId });
    const moving = draggedStates(layer.states, editorStore.getState().graphStates);
    if (moving.length === 0) return;
    drag.current = { kind: 'move', start: [event.clientX, event.clientY], items: moving.map((s) => ({ id: s.id, origin: s.position })), moved: false };
  };

  /** El asa (la que sigue al cursor o la fija del estado seleccionado) empieza una transición. */
  const onHandlePointerDown = (event: ReactPointerEvent<HTMLElement>, spot: HandleSpot) => {
    if (event.button !== 0) return;
    startConnect(event, spot);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const current = drag.current;
    const point = toCanvas(event.clientX, event.clientY);
    if (!current) {
      setHandle(layer ? handleNear(layer.states, point, withoutHandle) : null);
      return;
    }
    if (current.kind === 'connect') {
      current.moved = true;
      const targetId = layer ? stateAtPoint(layer.states, point) : null;
      const valid = targetId !== null && layer !== null && canConnect(layer, current.fromId, targetId);
      setConnect({ fromId: current.fromId, from: current.from, to: point, targetId: targetId === current.fromId ? null : targetId, valid });
      return;
    }
    if (current.kind === 'marquee') {
      const [sx, sy] = current.start;
      if (!current.moved && Math.hypot(point[0] - sx, point[1] - sy) < DRAG_THRESHOLD) return;
      current.moved = true;
      setMarquee({ from: current.start, to: point });
      const hits = layer ? statesInRect(layer.states, current.start, point) : [];
      const transitionHits = layer ? transitionsInRect(layer, current.start, point) : [];
      // Shift alterna estados y transiciones: lo que ya estaba y el rectángulo vuelve a tocar se quita; lo demás se suma.
      const combine = (base: string[], found: string[]) => (current.additive ? [...base.filter((id) => !found.includes(id)), ...found.filter((id) => !base.includes(id))] : found);
      editorStore.selectGraphItems(combine(current.base, hits), combine(current.baseTransitions, transitionHits));
      return;
    }
    const dx = event.clientX - current.start[0];
    const dy = event.clientY - current.start[1];
    if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    if (!current.moved) {
      current.moved = true;
      editorStore.beginTransaction();
    }
    editorStore.moveStates(current.items.map(({ id, origin }) => ({ id, position: [Math.max(0, Math.round(origin[0] + dx)), Math.max(0, Math.round(origin[1] + dy))] as Vec2 })));
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const current = drag.current;
    drag.current = null;
    if (canvasRef.current?.hasPointerCapture(event.pointerId)) canvasRef.current.releasePointerCapture(event.pointerId);
    if (current?.kind === 'move' && current.moved) editorStore.endTransaction();
    if (current?.kind === 'marquee') {
      setMarquee(null);
      if (!current.moved && !current.additive) editorStore.selectGraph(null);
    }
    if (current?.kind === 'connect') {
      setConnect(null);
      const toId = layer ? stateAtPoint(layer.states, toCanvas(event.clientX, event.clientY)) : null;
      if (toId && toId !== current.fromId) editorStore.connectStates(current.fromId, toId);
      else if (!current.moved) editorStore.selectGraph({ kind: 'state', id: current.fromId });
    }
  };

  const onPointerLeave = () => {
    if (!drag.current) setHandle(null);
  };

  /** Pulsar en el hueco junto a un estado, con el asa a la vista, también arrastra una transición. */
  const onBackgroundPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    setMenu(null);
    if (handle) {
      startConnect(event, handle);
      return;
    }
    // Hueco vacío: empieza un rectángulo de selección; un clic sin arrastrar deselecciona al soltar.
    canvasRef.current?.setPointerCapture(event.pointerId);
    const { graphStates, graphTransitions, graphSelection } = editorStore.getState();
    const keeps = graphSelection?.kind === 'state' || graphSelection?.kind === 'transition';
    drag.current = {
      kind: 'marquee',
      start: toCanvas(event.clientX, event.clientY),
      additive: event.shiftKey,
      base: keeps ? graphStates : [],
      baseTransitions: keeps ? graphTransitions : [],
      moved: false,
    };
  };

  const onContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    event.preventDefault();
    const at = toCanvas(event.clientX, event.clientY);
    setMenu({ at: [Math.max(0, Math.round(at[0] - NODE_WIDTH / 2)), Math.max(0, Math.round(at[1] - NODE_HEIGHT / 2))], client: [event.clientX, event.clientY] });
  };

  const addStateFromMenu = (animationId: string | null) => {
    if (menu) editorStore.addState(animationId, menu.at);
    setMenu(null);
  };

  /** Botón + de la barra del Graph: el estado va al primer hueco libre. */
  const addStateInFreeSlot = (animationId: string | null) => {
    if (layer) editorStore.addState(animationId, freeStatePosition(layer.states.map((s) => s.position)));
  };

  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer.types.includes(ANIMATION_DRAG_TYPE)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const onDrop = (event: DragEvent<HTMLElement>) => {
    const animationId = event.dataTransfer.getData(ANIMATION_DRAG_TYPE);
    if (!animationId) return;
    event.preventDefault();
    const at = toCanvas(event.clientX, event.clientY);
    editorStore.addState(animationId, [Math.max(0, Math.round(at[0] - NODE_WIDTH / 2)), Math.max(0, Math.round(at[1] - NODE_HEIGHT / 2))]);
  };

  return {
    canvasRef,
    menuRef,
    connect,
    /** Asa que sigue al cursor; durante el arrastre se queda donde empezó. */
    handle: connect ? null : handle,
    marquee,
    menu,
    menuPlacement,
    addStateFromMenu,
    addStateInFreeSlot,
    onNodePointerDown,
    onHandlePointerDown,
    canvasHandlers: { onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onPointerLeave, onPointerDown: onBackgroundPointerDown, onContextMenu, onDragOver, onDrop },
  };
}
