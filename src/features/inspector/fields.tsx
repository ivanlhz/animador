import { createContext, useCallback, useContext, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Icon } from '../common/icons';
import type { Label } from '../../ui/labels';
import { clampValue, hasRoomForSteppers, isEdit } from './numberScrub';
import { useNumberScrub } from './useNumberScrub';

const format = (value: number, decimals: number) => {
  const fixed = value.toFixed(decimals);
  return decimals > 0 ? String(Number(fixed)) : fixed;
};

interface NumberFieldProps {
  value: number;
  onChange: (value: number, transient: boolean) => void;
  prefix?: string;
  /** Unidad tras el valor (p. ej. «%»); no se arrastra. */
  suffix?: string;
  decimals?: number;
  step?: number;
  min?: number;
  max?: number;
  keyed?: boolean;
  /** Varios elementos con valores distintos: el campo queda vacío con el texto «Mixto». */
  mixed?: boolean;
  title?: string;
  /** Nombre accesible del campo cuando no tiene prefijo ni etiqueta propia. */
  label?: string;
  /** El valor no se puede editar (ni escribiendo ni arrastrando el prefijo). */
  disabled?: boolean;
}

type ScrubStart = (event: ReactPointerEvent<HTMLElement>) => void;

/** Lo usa un campo sin prefijo para ofrecer el arrastre en la etiqueta de su fila; devuelve cómo retirarlo. */
const ScrubLabelContext = createContext<((start: ScrubStart) => () => void) | null>(null);

const SCRUB_HINT = 'Arrastra en horizontal para cambiar el valor (Shift x10, Ctrl x0,1)';

function StepperArrow({ direction }: { direction: 'up' | 'down' }) {
  return (
    <svg width="9" height="6" viewBox="0 0 9 6" aria-hidden="true">
      <path d={direction === 'up' ? 'M0.5 5.5 4.5 0.5 8.5 5.5Z' : 'M0.5 0.5 4.5 5.5 8.5 0.5Z'} fill="currentColor" />
    </svg>
  );
}

/**
 * Campo numérico: se escribe y se confirma con Enter o al salir. También se cambia sin teclear: arrastrando el
 * prefijo (o la etiqueta de la fila), con los botones que salen al pasar el ratón, con las flechas y con la rueda
 * mientras tiene el foco. La lógica está en useNumberScrub; aquí solo se pinta.
 */
export function NumberField({ value, onChange, prefix, suffix, decimals = 1, step = 1, min, max, keyed, mixed, title, label, disabled }: NumberFieldProps) {
  const shown = () => (mixed ? '' : format(value, decimals));
  const [text, setText] = useState(shown());
  const inputRef = useRef<HTMLInputElement>(null);
  const fieldRef = useRef<HTMLLabelElement>(null);
  const enterPressed = useRef(false);
  const [roomy, setRoomy] = useState(false);
  const registerLabel = useContext(ScrubLabelContext);
  // Sin prefijo no hay dónde agarrar el valor: el propio input se arrastra mientras no tiene el foco (con foco, arrastrar selecciona texto).
  const dragFromInput = !prefix && !disabled;
  const unfocused = (input: HTMLInputElement) => document.activeElement !== input;
  // Mientras se escribe no se pisa el texto; se mira el foco real del DOM.
  useEffect(() => {
    if (document.activeElement !== inputRef.current) setText(shown());
  }, [value, decimals, mixed]);

  const apply = (next: number, transient: boolean) => {
    setText(format(next, decimals));
    onChange(next, transient);
  };
  const scrub = useNumberScrub({ value, step, decimals, min, max, disabled, inputRef, fieldRef, onChange: apply });

  // Los steppers solo salen si el input tiene sitio para un número largo a su izquierda; en los campos estrechos (pares W/H, X/Y) taparían el texto.
  useEffect(() => {
    const input = inputRef.current;
    if (!input || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setRoomy(hasRoomForSteppers(entry.contentRect.width)));
    observer.observe(input);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (prefix || disabled || !registerLabel) return;
    return registerLabel(scrub.startScrub);
  }, [prefix, disabled, registerLabel, scrub.startScrub]);

  /** Enter confirma siempre lo escrito (en Animate crea la key); al salir solo si el número difiere del mostrado. */
  const commit = (explicit: boolean) => {
    if (mixed && text.trim() === '') return;
    const parsed = Number(text.replace(',', '.'));
    if (!Number.isFinite(parsed)) return setText(shown());
    if (!isEdit(parsed, Number(shown()), explicit)) return setText(shown());
    const next = clampValue(decimals === 0 ? Math.round(parsed) : parsed, min, max);
    setText(format(next, decimals));
    onChange(next, false);
  };

  return (
    <label ref={fieldRef} className={`number-field ${keyed ? 'number-field--keyed' : ''} ${dragFromInput ? 'number-field--drag' : ''}`} title={title}>
      {prefix && (
        <span title={disabled ? undefined : SCRUB_HINT} onPointerDown={scrub.startScrub}>
          {prefix}
        </span>
      )}
      <input
        ref={inputRef}
        role="spinbutton"
        aria-label={label}
        aria-valuenow={mixed ? undefined : value}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuetext={mixed ? 'Mixto' : undefined}
        disabled={disabled}
        inputMode="decimal"
        placeholder={mixed ? 'Mixto' : undefined}
        value={text}
        onPointerDown={(event) => event.button === 0 && dragFromInput && unfocused(event.currentTarget) && scrub.startScrub(event)}
        // Sin esto el clic enfoca al bajar el botón y ya no se puede distinguir un clic de un arrastre: el foco lo da el clic sin mover.
        // Solo el botón principal: el derecho enfoca como siempre para que Pegar del menú contextual tenga destino.
        onMouseDown={(event) => event.button === 0 && dragFromInput && unfocused(event.currentTarget) && event.preventDefault()}
        onFocus={(event) => event.target.select()}
        onBlur={() => {
          if (enterPressed.current) enterPressed.current = false;
          else commit(false);
        }}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            enterPressed.current = true;
            commit(true);
            event.currentTarget.blur();
          } else scrub.onKeyDown(event);
        }}
      />
      {suffix && <em className="number-field__suffix">{suffix}</em>}
      {!disabled && roomy && (
        <div className="number-field__steppers" aria-hidden="true">
          <button type="button" tabIndex={-1} className="number-field__step" aria-label="Aumentar" title="Aumentar (mantén pulsado para repetir; Shift x10, Ctrl x0,1)" onPointerDown={(event) => scrub.startHold(1, event)}>
            <StepperArrow direction="up" />
          </button>
          <button type="button" tabIndex={-1} className="number-field__step" aria-label="Disminuir" title="Disminuir (mantén pulsado para repetir; Shift x10, Ctrl x0,1)" onPointerDown={(event) => scrub.startHold(-1, event)}>
            <StepperArrow direction="down" />
          </button>
        </div>
      )}
    </label>
  );
}

/**
 * Nombre editable: Enter o salir del campo guardan si cambió; Esc cancela y
 * vuelve al nombre anterior (como renombrar en la lista de Animations o en las layers).
 */
export function NameField({ value, label, onCommit }: { value: string; label: string; onCommit: (name: string) => void }) {
  return (
    <input
      key={value}
      className="select"
      aria-label={label}
      defaultValue={value}
      onBlur={(event) => {
        const name = event.target.value.trim();
        if (name && name !== value) onCommit(name);
        else event.target.value = value;
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {
          event.currentTarget.value = value;
          event.currentTarget.blur();
        }
      }}
    />
  );
}

/** Cadena de proporción a la derecha de un par de campos. */
export function AspectLock({ locked, onToggle }: { locked: boolean; onToggle: () => void }) {
  const label = locked ? 'Proporción bloqueada: un valor arrastra al otro' : 'Proporción libre: cada valor es independiente';
  return (
    <button type="button" className={`aspect-lock ${locked ? 'aspect-lock--on' : ''}`} title={label} aria-label={label} aria-pressed={locked} onClick={onToggle}>
      <Icon name={locked ? 'link' : 'unlink'} size={14} />
    </button>
  );
}

export function FieldRow({ label, children, keyButton }: { label: Label | string; children: ReactNode; keyButton?: ReactNode }) {
  const text = typeof label === 'string' ? label : label.text;
  const hint = typeof label === 'string' ? undefined : label.hint;
  // Un campo sin prefijo (Thickness, Points...) cede su arrastre a la etiqueta de la fila.
  const [scrub, setScrub] = useState<{ start: ScrubStart } | null>(null);
  const registerLabel = useCallback((start: ScrubStart) => {
    setScrub((current) => current ?? { start });
    return () => setScrub((current) => (current?.start === start ? null : current));
  }, []);
  return (
    <div className="field-row">
      <div
        className={`field-row__label ${scrub ? 'field-row__label--scrub' : ''}`}
        title={scrub ? [hint, SCRUB_HINT].filter(Boolean).join('. ') : hint}
        onPointerDown={(event) => scrub && !(event.target as HTMLElement).closest('button') && scrub.start(event)}
      >
        {keyButton}
        {text}
      </div>
      <ScrubLabelContext.Provider value={registerLabel}>
        <div>{children}</div>
      </ScrubLabelContext.Provider>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, disabled, className }: { value: T; options: { id: T; label: string; hint?: string }[]; onChange: (value: T) => void; disabled?: boolean; className?: string }) {
  return (
    <div className={`segmented ${className ?? ''}`}>
      {options.map((option) => (
        <button key={option.id} aria-pressed={value === option.id} title={option.hint} disabled={disabled} onClick={() => onChange(option.id)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
