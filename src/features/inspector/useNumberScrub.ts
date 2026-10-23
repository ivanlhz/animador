import { useCallback, useEffect, useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { editorStore } from '../../store/useEditor';
import { applyTicks, DRAG_THRESHOLD_PX, HOLD_DELAY_MS, modifierFactor, repeatSchedule, takeTicks, wheelTicks } from './numberScrub';

export interface NumberScrubOptions {
  value: number;
  step: number;
  decimals: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  /** Todo el campo (prefijo, input y steppers): la rueda se escucha aquí para que un stepper encima del input no la robe. */
  fieldRef: RefObject<HTMLElement | null>;
  onChange: (value: number, transient: boolean) => void;
}

export type NumberScrubApi = ReturnType<typeof useNumberScrub>;

/** Una sacudida de pointermove mayor que esto es un salto espurio del pointer lock, no una mano. */
const MAX_LOCKED_MOVE = 300;
const WHEEL_IDLE_MS = 300;

/**
 * Lógica de edición de un campo numérico sin escribir: arrastre del prefijo o la etiqueta, steppers con
 * repetición, flechas y rueda con foco. Todo gesto continuo es una sola transacción del editor (un paso
 * de deshacer): los cambios van transient y el valor final se confirma al soltar.
 */
export function useNumberScrub(options: NumberScrubOptions) {
  const live = useRef(options);
  live.current = options;
  const cleanups = useRef(new Set<() => void>());

  /** Una edición continua: pasos transient dentro de una transacción y confirmación al cerrarla. */
  const openEdit = useCallback(() => {
    editorStore.beginTransaction();
    const edit = { value: live.current.value, changed: false };
    let closed = false;
    return {
      push(ticks: number, factor: number) {
        const { step, decimals, min, max, onChange } = live.current;
        const next = applyTicks(edit.value, ticks, { step, factor, decimals, min, max });
        if (next === edit.value) return;
        edit.value = next;
        edit.changed = true;
        onChange(next, true);
      },
      close(commit: boolean) {
        if (closed) return;
        closed = true;
        if (commit && edit.changed) live.current.onChange(edit.value, false);
        editorStore.endTransaction();
      },
    };
  }, []);

  const startScrub = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (live.current.disabled || event.button !== 0) return;
      const handle = event.currentTarget;
      const edit = openEdit();
      let lastX = event.clientX;
      let carry = 0;
      let total = 0;
      let dragging = false;

      const onMove = (move: PointerEvent) => {
        const locked = Boolean(document.pointerLockElement);
        const dx = locked ? (Math.abs(move.movementX) > MAX_LOCKED_MOVE ? 0 : move.movementX || 0) : move.clientX - lastX;
        lastX = move.clientX;
        total += dx;
        carry += dx;
        if (!dragging) {
          // Un clic no es un arrastre: ni oculta el cursor con el pointer lock ni cambia el valor.
          if (Math.abs(total) < DRAG_THRESHOLD_PX) return;
          dragging = true;
          requestLock(handle);
        }
        const taken = takeTicks(carry);
        carry = taken.rest;
        if (taken.ticks === 0) return;
        edit.push(taken.ticks, modifierFactor(move));
      };
      const stop = (commit: boolean) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        cleanups.current.delete(unmount);
        if (dragging) releaseLock(handle);
        edit.close(commit);
        if (dragging) swallowNextClick();
        else if (commit) live.current.inputRef.current?.focus();
      };
      const onUp = () => stop(true);
      const unmount = () => stop(false);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      cleanups.current.add(unmount);
    },
    [openEdit],
  );

  const startHold = useCallback(
    (direction: 1 | -1, event: ReactPointerEvent<HTMLElement>) => {
      if (live.current.disabled || event.button !== 0) return;
      // Sin esto el botón le quita el foco al campo y se pierde lo que se estuviera escribiendo.
      event.preventDefault();
      const factor = modifierFactor(event);
      const edit = openEdit();
      let repeats = 0;
      let timer: ReturnType<typeof setTimeout> | undefined;
      edit.push(direction, factor);

      const repeat = () => {
        edit.push(direction * repeatSchedule(repeats).multiplier, factor);
        repeats++;
        timer = setTimeout(repeat, repeatSchedule(repeats).interval);
      };
      const stop = (commit: boolean) => {
        clearTimeout(timer);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        cleanups.current.delete(unmount);
        edit.close(commit);
      };
      const onUp = () => stop(true);
      const unmount = () => stop(false);
      timer = setTimeout(repeat, HOLD_DELAY_MS);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      cleanups.current.add(unmount);
    },
    [openEdit],
  );

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const { value, step, decimals, min, max, onChange } = live.current;
    onChange(applyTicks(value, event.key === 'ArrowUp' ? 1 : -1, { step, factor: modifierFactor(event), decimals, min, max }), false);
  }, []);

  // La rueda solo actúa con el foco en el campo: sin él, desplaza el panel como siempre.
  const { inputRef, fieldRef } = options;
  useEffect(() => {
    const input = inputRef.current;
    const field = fieldRef.current;
    if (!input || !field) return;
    let edit: ReturnType<typeof openEdit> | null = null;
    let rest = 0;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const finish = (commit = true) => {
      clearTimeout(idle);
      cleanups.current.delete(unmount);
      edit?.close(commit);
      edit = null;
      rest = 0;
    };
    const unmount = () => finish(false);
    const onWheel = (event: WheelEvent) => {
      if (live.current.disabled || document.activeElement !== input) return;
      event.preventDefault();
      const taken = wheelTicks(rest, event.deltaY || event.deltaX, event.deltaMode);
      rest = taken.rest;
      if (taken.ticks !== 0) {
        if (!edit) {
          edit = openEdit();
          cleanups.current.add(unmount);
        }
        edit.push(taken.ticks, modifierFactor(event));
      }
      clearTimeout(idle);
      idle = setTimeout(() => finish(), WHEEL_IDLE_MS);
    };
    const onBlur = () => finish();
    field.addEventListener('wheel', onWheel, { passive: false });
    input.addEventListener('blur', onBlur);
    return () => {
      field.removeEventListener('wheel', onWheel);
      input.removeEventListener('blur', onBlur);
      finish(false);
    };
  }, [inputRef, fieldRef, openEdit]);

  useEffect(
    () => () => {
      const pending = cleanups.current;
      [...pending].forEach((cleanup) => cleanup());
      pending.clear();
    },
    [],
  );

  return { startScrub, startHold, onKeyDown };
}

/** Pointer lock para que el arrastre no se detenga en el borde de la pantalla; si el navegador no lo da, se sigue sin él. */
function requestLock(target: HTMLElement) {
  try {
    const request = target.requestPointerLock?.() as Promise<void> | undefined;
    request?.catch?.(() => undefined);
  } catch {
    /* sin pointer lock */
  }
}

function releaseLock(target: HTMLElement) {
  if (document.pointerLockElement === target) {
    document.exitPointerLock?.();
    return;
  }
  // El bloqueo aún no se había concedido al soltar: se libera en cuanto llegue.
  const release = () => {
    if (document.pointerLockElement === target) document.exitPointerLock?.();
  };
  document.addEventListener('pointerlockchange', release);
  setTimeout(() => document.removeEventListener('pointerlockchange', release), 500);
}

/** Tras arrastrar, el clic que sigue al soltar no debe enfocar el campo ni activar nada. */
function swallowNextClick() {
  const eat = (event: Event) => event.preventDefault();
  window.addEventListener('click', eat, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 0);
}
