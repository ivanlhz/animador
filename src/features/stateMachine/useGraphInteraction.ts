import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { StateMachineLayer, Vec2 } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import { NODE_HEIGHT, NODE_WIDTH, placeMenu, type MenuPlacement } from './graphGeometry';

/** Tipo MIME con el que la lista de Animations arrastra una animación al Graph. */
export const ANIMATION_DRAG_TYPE = 'application/x-animador-animation';

type Drag = { kind: 'move'; stateId: string; start: Vec2; origin: Vec2; moved: boolean } | { kind: 'connect'; fromId: string };

export interface ConnectDraft {
  fromId: string;
  to: Vec2;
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
 * paso de deshacer), arrastrar desde el asa para crear una transición, soltar
 * una animación para crear un estado y el menú del clic derecho.
 */
export function useGraphInteraction(layer: StateMachineLayer | null) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [connect, setConnect] = useState<ConnectDraft | null>(null);
  const [menu, setMenu] = useState<GraphMenu | null>(null);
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

  const stateAt = (clientX: number, clientY: number): string | null => {
    const element = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-state-id]');
    return element?.dataset.stateId ?? null;
  };

  const onNodePointerDown = (event: ReactPointerEvent<HTMLElement>, stateId: string) => {
    if (event.button !== 0 || !layer) return;
    event.stopPropagation();
    setMenu(null);
    event.currentTarget.setPointerCapture(event.pointerId);
    const state = layer.states.find((s) => s.id === stateId);
    if (!state) return;
    editorStore.selectGraph({ kind: 'state', id: stateId });
    drag.current = { kind: 'move', stateId, start: [event.clientX, event.clientY], origin: state.position, moved: false };
  };

  const onHandlePointerDown = (event: ReactPointerEvent<HTMLElement>, stateId: string) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    setMenu(null);
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { kind: 'connect', fromId: stateId };
    setConnect({ fromId: stateId, to: toCanvas(event.clientX, event.clientY) });
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current) return;
    if (current.kind === 'connect') {
      setConnect({ fromId: current.fromId, to: toCanvas(event.clientX, event.clientY) });
      return;
    }
    const dx = event.clientX - current.start[0];
    const dy = event.clientY - current.start[1];
    if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    if (!current.moved) {
      current.moved = true;
      editorStore.beginTransaction();
    }
    editorStore.moveState(current.stateId, [Math.max(0, Math.round(current.origin[0] + dx)), Math.max(0, Math.round(current.origin[1] + dy))]);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const current = drag.current;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (current?.kind === 'move' && current.moved) editorStore.endTransaction();
    if (current?.kind === 'connect') {
      setConnect(null);
      const toId = stateAt(event.clientX, event.clientY);
      if (toId) editorStore.connectStates(current.fromId, toId);
    }
  };

  const onBackgroundPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    setMenu(null);
    editorStore.selectGraph(null);
  };

  const onContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    event.preventDefault();
    const at = toCanvas(event.clientX, event.clientY);
    setMenu({ at: [Math.round(at[0] - NODE_WIDTH / 2), Math.round(at[1] - NODE_HEIGHT / 2)], client: [event.clientX, event.clientY] });
  };

  const addStateFromMenu = (animationId: string | null) => {
    if (menu) editorStore.addState(animationId, menu.at);
    setMenu(null);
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
    menu,
    menuPlacement,
    addStateFromMenu,
    onNodePointerDown,
    onHandlePointerDown,
    canvasHandlers: { onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onPointerDown: onBackgroundPointerDown, onContextMenu, onDragOver, onDrop },
  };
}
