// Selector de color propio, al estilo de Rive: cuadrado de saturación y brillo,
// tono, alpha, HEX, modos RGB y HSL, y el color anterior junto al nuevo.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Rgba } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import { formatHex, hslToHsv, hsvToHsl, hsvToRgb, parseHex, rgbaEqual, rgbToHsv, toByte, type Hsv } from '../../ui/color';
import { Icon } from '../common/icons';
import { NumberField, Segmented } from './fields';
import { ColorLoupe } from './ColorLoupe';
import { isDesktop, loadPixelSources, pixelSourceAvailable } from './pixelSource';
import { useColorLoupe } from './useColorLoupe';
import { useEyeDropper } from './useEyeDropper';

type Mode = 'rgb' | 'hsl';

const POPOVER_WIDTH = 252;
const GAP = 12;
const MARGIN = 8;

const css = ([r, g, b]: number[], alpha = 1) => `rgba(${toByte(r)}, ${toByte(g)}, ${toByte(b)}, ${alpha})`;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

interface ColorPickerProps {
  value: Rgba;
  /** `transient` es true mientras dura un arrastre: el store los agrupa en un solo paso de deshacer. */
  onChange: (color: Rgba, transient: boolean) => void;
  /** Elemento junto al que se abre. */
  anchor: HTMLElement;
  onClose: () => void;
}

/** Campo HEX: se edita como texto y se confirma con Enter o al salir. Acepta #RGB, #RRGGBB y #RRGGBBAA. */
function HexField({ rgb, onCommit }: { rgb: number[]; onCommit: (text: string) => boolean }) {
  const shown = formatHex(rgb as [number, number, number]);
  const [text, setText] = useState(shown);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (document.activeElement !== inputRef.current) setText(shown);
  }, [shown]);
  return (
    <input
      ref={inputRef}
      className="cp__hex"
      aria-label="HEX"
      spellCheck={false}
      value={text}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        if (!onCommit(text)) setText(shown);
      }}
      onKeyDown={(event) => event.key === 'Enter' && (event.target as HTMLInputElement).blur()}
    />
  );
}

export function ColorPicker({ value, onChange, anchor, onClose }: ColorPickerProps) {
  const original = useRef(value).current;
  const lastEmitted = useRef<Rgba>(value);
  const [hsv, setHsv] = useState<Hsv>(() => rgbToHsv(value));
  const [alpha, setAlpha] = useState(value[3]);
  const [mode, setMode] = useState<Mode>('rgb');
  const popoverRef = useRef<HTMLDivElement>(null);
  const svRef = useRef<HTMLDivElement>(null);
  /** true mientras hay un cuentagotas abierto: ni pulsar fuera ni Esc ni el tamaño cierran el popover. */
  const pickingRef = useRef(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  // Si el valor cambia desde fuera (deshacer, otra capa), se vuelve a leer sin perder el tono de los grises.
  useEffect(() => {
    if (rgbaEqual(value, lastEmitted.current)) return;
    lastEmitted.current = value;
    setHsv((current) => rgbToHsv(value, current.h));
    setAlpha(value[3]);
  }, [value]);

  // Junto al elemento, a su izquierda (el Inspector está a la derecha), sin salirse de la ventana.
  useLayoutEffect(() => {
    const popover = popoverRef.current;
    if (!popover) return;
    const rect = anchor.getBoundingClientRect();
    const toTheLeft = rect.left - POPOVER_WIDTH - GAP;
    const left = toTheLeft >= MARGIN ? toTheLeft : Math.min(window.innerWidth - POPOVER_WIDTH - MARGIN, rect.right + GAP);
    const top = Math.max(MARGIN, Math.min(rect.top - 40, window.innerHeight - popover.offsetHeight - MARGIN));
    setPosition({ left, top });
  }, [anchor]);

  // Cierra al pulsar fuera, con Esc o al cambiar el tamaño de la ventana.
  useEffect(() => {
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (pickingRef.current) return;
      const target = event.target as Node;
      if (!popoverRef.current?.contains(target) && !anchor.contains(target)) onClose();
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.code !== 'Escape' || pickingRef.current) return;
      event.preventDefault();
      onClose();
    };
    const onResize = () => !pickingRef.current && onClose();
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
    };
  }, [anchor, onClose]);

  // Un arrastre (cuadrado, tono o alpha) es una transacción: un solo paso de deshacer.
  const dragging = useRef(false);
  const endDrag = useRef<() => void>(() => {});
  endDrag.current = () => {
    if (!dragging.current) return;
    dragging.current = false;
    editorStore.endTransaction();
  };
  const beginDrag = () => {
    if (dragging.current) return;
    dragging.current = true;
    editorStore.beginTransaction();
    const finish = () => {
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      endDrag.current();
    };
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };
  useEffect(() => () => endDrag.current(), []);

  const rgb = hsvToRgb(hsv);
  const hsl = hsvToHsl(hsv);

  const emit = (nextHsv: Hsv, nextAlpha: number) => {
    const color: Rgba = [...hsvToRgb(nextHsv), nextAlpha];
    setHsv(nextHsv);
    setAlpha(nextAlpha);
    // Salir de un campo sin tocarlo no debe crear un paso de deshacer.
    if (rgbaEqual(color, lastEmitted.current)) return;
    lastEmitted.current = color;
    onChange(color, dragging.current);
  };

  const emitRgb = (next: [number, number, number], nextAlpha = alpha) => emit(rgbToHsv(next, hsv.h), nextAlpha);

  const eyeDropper = useEyeDropper([...rgb, alpha], (color) => emitRgb([color[0], color[1], color[2]], color[3]));
  const loupe = useColorLoupe(loadPixelSources, (color) => emitRgb(color), (reason) => editorStore.notify(`Cuentagotas: ${reason}`, 'error'));
  const anyPicking = loupe.picking || eyeDropper.picking;
  useEffect(() => {
    pickingRef.current = anyPicking;
  }, [anyPicking]);

  const pickSv = (event: PointerEvent<HTMLDivElement>) => {
    const rect = svRef.current!.getBoundingClientRect();
    emit({ h: hsv.h, s: clamp01((event.clientX - rect.left) / rect.width), v: 1 - clamp01((event.clientY - rect.top) / rect.height) }, alpha);
  };

  const onSvKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 0.1 : 0.01;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const move = delta[event.key];
    if (!move) return;
    event.preventDefault();
    emit({ h: hsv.h, s: clamp01(hsv.s + move[0]), v: clamp01(hsv.v + move[1]) }, alpha);
  };

  const commitHex = (text: string): boolean => {
    const parsed = parseHex(text, alpha);
    if (!parsed) return false;
    if (formatHex(parsed) === formatHex(rgb) && parsed[3] === alpha) return true;
    emitRgb([parsed[0], parsed[1], parsed[2]], parsed[3]);
    return true;
  };

  const channel = (index: 0 | 1 | 2) => (byteValue: number) => {
    if (byteValue === toByte(rgb[index])) return;
    const next: [number, number, number] = [rgb[0], rgb[1], rgb[2]];
    next[index] = byteValue / 255;
    emitRgb(next);
  };
  const hslField = (key: 'h' | 's' | 'l') => (fieldValue: number) => {
    if (fieldValue === Math.round(key === 'h' ? hsl.h : hsl[key] * 100)) return;
    const next = { ...hsl, [key]: key === 'h' ? fieldValue : fieldValue / 100 };
    emit(hslToHsv(next), alpha);
  };

  const hueColor = css(hsvToRgb({ h: hsv.h, s: 1, v: 1 }));
  const solid = css(rgb);

  return createPortal(
    <div
      ref={popoverRef}
      className="cp"
      role="dialog"
      aria-label="Color picker"
      style={{ left: position?.left ?? -9999, top: position?.top ?? -9999, width: POPOVER_WIDTH, visibility: position ? 'visible' : 'hidden' }}
    >
      <div
        ref={svRef}
        className="cp__sv"
        role="slider"
        tabIndex={0}
        aria-label="Saturation and brightness"
        aria-valuetext={`Saturation ${Math.round(hsv.s * 100)} %, brightness ${Math.round(hsv.v * 100)} %`}
        aria-valuenow={Math.round(hsv.s * 100)}
        style={{ backgroundColor: hueColor }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          beginDrag();
          pickSv(event);
        }}
        onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && pickSv(event)}
        onKeyDown={onSvKeyDown}
      >
        <div className="cp__sv-thumb" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, backgroundColor: solid }} />
      </div>

      <input
        className="cp__range cp__range--hue"
        type="range"
        min={0}
        max={360}
        step={1}
        aria-label="Hue"
        value={Math.round(hsv.h)}
        onPointerDown={beginDrag}
        onChange={(event) => emit({ ...hsv, h: Number(event.target.value) }, alpha)}
      />
      <div className="cp__alpha" style={{ ['--cp-solid' as string]: solid }}>
        <input
          className="cp__range cp__range--alpha"
          type="range"
          min={0}
          max={100}
          step={1}
          aria-label="Alpha"
          value={Math.round(alpha * 100)}
          onPointerDown={beginDrag}
          onChange={(event) => emit(hsv, Number(event.target.value) / 100)}
        />
      </div>

      <div className="cp__row">
        <div className="cp__compare" title="Anterior y nuevo. Clic en el anterior para volver a él">
          <button className="cp__old" aria-label="Previous color" onClick={() => emitRgb([original[0], original[1], original[2]], original[3])}>
            <span style={{ backgroundColor: css(original, original[3]) }} />
          </button>
          <div className="cp__new" aria-label="New color">
            <span style={{ backgroundColor: css(rgb, alpha) }} />
          </div>
        </div>
        <button
          className="cp__eyedropper"
          aria-label="Eyedropper"
          aria-pressed={loupe.picking}
          disabled={!pixelSourceAvailable()}
          title="Cuentagotas con lupa: coge el color de un punto de la ventana (clic coge, Esc cancela)"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const keyboard = event.detail === 0;
            void loupe.start({ x: keyboard ? rect.left + rect.width / 2 : event.clientX, y: keyboard ? rect.top + rect.height / 2 : event.clientY });
          }}
        >
          <Icon name="eyedropper" size={16} />
        </button>
        {!isDesktop() && eyeDropper.supported && (
          <button
            className="cp__eyedropper"
            aria-label="Screen eyedropper"
            aria-pressed={eyeDropper.picking}
            title="Cuentagotas del navegador: coge el color de cualquier punto de la pantalla, también fuera de la app (Esc cancela)"
            onClick={() => void eyeDropper.pick()}
          >
            <Icon name="screen" size={16} />
          </button>
        )}
        <HexField rgb={rgb} onCommit={commitHex} />
      </div>

      <Segmented<Mode>
        value={mode}
        options={[
          { id: 'rgb', label: 'RGB' },
          { id: 'hsl', label: 'HSL' },
        ]}
        onChange={setMode}
      />
      <div className="cp__fields">
        {mode === 'rgb' ? (
          <>
            <NumberField prefix="R" value={toByte(rgb[0])} decimals={0} min={0} max={255} onChange={channel(0)} />
            <NumberField prefix="G" value={toByte(rgb[1])} decimals={0} min={0} max={255} onChange={channel(1)} />
            <NumberField prefix="B" value={toByte(rgb[2])} decimals={0} min={0} max={255} onChange={channel(2)} />
          </>
        ) : (
          <>
            <NumberField prefix="H" value={Math.round(hsl.h)} decimals={0} min={0} max={360} onChange={hslField('h')} />
            <NumberField prefix="S" value={hsl.s * 100} decimals={0} min={0} max={100} onChange={hslField('s')} />
            <NumberField prefix="L" value={hsl.l * 100} decimals={0} min={0} max={100} onChange={hslField('l')} />
          </>
        )}
        <NumberField prefix="A" value={alpha * 100} decimals={0} min={0} max={100} onChange={(percent) => percent !== Math.round(alpha * 100) && emit(hsv, percent / 100)} />
      </div>
      {loupe.picking && <ColorLoupe lens={loupe.lens} x={loupe.point.x} y={loupe.point.y} />}
    </div>,
    document.body,
  );
}
