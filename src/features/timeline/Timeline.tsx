import { useEffect, useRef, useState } from 'react';
import type { Animation, LoopMode } from '../../model/types';
import { editorStore, useActiveAnimation, useActiveArtboard, useEditor } from '../../store/useEditor';
import { paintPropertyLabel } from '../../model/paints';
import { vertexPropertyLabel } from '../../model/vertexTracks';
import { LABELS, PROPERTY_LABELS } from '../../ui/labels';
import { LAYOUT } from '../../ui/layout';
import { Icon } from '../common/icons';
import { NumberField, Segmented } from '../inspector/fields';
import { InterpolationPanel } from './InterpolationPanel';
import { useTimelineDrag } from './useTimelineDrag';
import { useTimelineMarquee } from './useTimelineMarquee';
import { useTimelineRows } from './useTimelineRows';

function TimelineControls({ animation }: { animation: Animation }) {
  const playing = useEditor((s) => s.playing);
  const frame = useEditor((s) => s.playheadFrame);
  const showOnlySelected = useEditor((s) => s.showOnlySelected);
  const update = (patch: Partial<Animation>) => editorStore.updateAnimation(animation.id, patch);

  return (
    <div className="timeline__controls">
      <strong style={{ fontSize: 14 }}>{animation.name}</strong>
      <div style={{ display: 'flex', gap: 2 }}>
        <button className="icon-btn" title={LABELS.toStart.hint} onClick={() => editorStore.setPlayhead(0)}>
          <Icon name="toStart" size={16} />
        </button>
        <button className="icon-btn icon-btn--active" title={LABELS.play.hint} aria-label={playing ? 'Pause' : 'Play'} onClick={editorStore.togglePlay}>
          <Icon name={playing ? 'pause' : 'play'} size={16} />
        </button>
        <button className="icon-btn" title={LABELS.toEnd.hint} onClick={() => editorStore.setPlayhead(animation.durationFrames)}>
          <Icon name="toEnd" size={16} />
        </button>
      </div>
      <label className="timeline__control" title={LABELS.current.hint}>
        {LABELS.current.text}
        <NumberField value={Math.round(frame)} decimals={0} min={0} max={animation.durationFrames} onChange={(v) => editorStore.setPlayhead(Math.round(v))} />
      </label>
      <label className="timeline__control" title={LABELS.duration.hint}>
        {LABELS.duration.text}
        <NumberField value={animation.durationFrames} decimals={0} min={1} onChange={(v) => update({ durationFrames: Math.max(1, Math.round(v)) })} />
        <span className="eyebrow">{(animation.durationFrames / animation.fps).toFixed(2)} s</span>
      </label>
      <label className="timeline__control" title={LABELS.fps.hint}>
        {LABELS.fps.text}
        <NumberField value={animation.fps} decimals={0} min={1} max={240} onChange={(v) => update({ fps: Math.max(1, Math.round(v)) })} />
      </label>
      <div className="timeline__control" title={LABELS.loop.hint}>
        <Segmented<LoopMode>
          value={animation.loop}
          options={[
            { id: 'oneShot', label: LABELS.oneShot.text, hint: LABELS.oneShot.hint },
            { id: 'loop', label: LABELS.loopMode.text, hint: LABELS.loopMode.hint },
            { id: 'pingPong', label: LABELS.pingPong.text, hint: LABELS.pingPong.hint },
          ]}
          onChange={(loop) => update({ loop })}
        />
      </div>
      <label className="timeline__control" title={LABELS.speed.hint}>
        Speed
        <NumberField value={animation.speed} decimals={2} step={0.1} onChange={(v) => update({ speed: v === 0 ? 1 : v })} />
      </label>
      <label className="checkbox" title={LABELS.workArea.hint}>
        <input type="checkbox" checked={animation.workArea.enabled} onChange={(e) => update({ workArea: { ...animation.workArea, enabled: e.target.checked, end: animation.workArea.end > 0 ? animation.workArea.end : animation.durationFrames } })} />
        {LABELS.workArea.text}
      </label>
      {animation.workArea.enabled && (
        <>
          <div style={{ width: 78 }}>
            <NumberField prefix="in" value={animation.workArea.start} decimals={0} min={0} onChange={(v) => update({ workArea: { ...animation.workArea, start: Math.round(v) } })} />
          </div>
          <div style={{ width: 78 }}>
            <NumberField prefix="out" value={animation.workArea.end} decimals={0} min={1} onChange={(v) => update({ workArea: { ...animation.workArea, end: Math.round(v) } })} />
          </div>
        </>
      )}
      <label className="checkbox" title={LABELS.showOnlySelected.hint}>
        <input type="checkbox" checked={showOnlySelected} onChange={() => editorStore.toggleShowOnlySelected()} />
        {LABELS.showOnlySelected.text}
      </label>
    </div>
  );
}

function tickStep(pixelsPerFrame: number, fps: number): number {
  const candidates = [1, 2, 5, 10, 15, 30, 60, 120, 300];
  return candidates.find((step) => step * pixelsPerFrame >= 48) ?? Math.max(fps, 300);
}

function TimelineMarquee({ marquee }: { marquee: { from: [number, number]; to: [number, number] } }) {
  const left = Math.min(marquee.from[0], marquee.to[0]);
  const top = Math.min(marquee.from[1], marquee.to[1]);
  return <div className="timeline__marquee" style={{ left, top, width: Math.abs(marquee.to[0] - marquee.from[0]), height: Math.abs(marquee.to[1] - marquee.from[1]) }} />;
}

function TimelineTracks({ animation, onSelectingChange }: { animation: Animation; onSelectingChange: (selecting: boolean) => void }) {
  const artboard = useActiveArtboard();
  const selection = useEditor((s) => s.selection);
  const selectedKeyIds = useEditor((s) => s.selectedKeyIds);
  const showOnlySelected = useEditor((s) => s.showOnlySelected);
  const frame = useEditor((s) => s.playheadFrame);
  const rows = useTimelineRows(artboard, animation, selection, showOnlySelected);
  const bodyRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(body);
    return () => observer.disconnect();
  }, []);

  const labelWidth = LAYOUT.timelineLabelWidth;
  const fittedPixelsPerFrame = Math.max(3, (width - labelWidth - 40) / Math.max(animation.durationFrames, 1));
  // Al arrastrar keys la duración puede crecer en vivo: se congela la escala para que el rombo siga al cursor.
  const [frozenScale, setFrozenScale] = useState<number | null>(null);
  const pixelsPerFrame = frozenScale ?? fittedPixelsPerFrame;
  const trackWidth = animation.durationFrames * pixelsPerFrame + 24;
  const freezeScale = (active: boolean) => setFrozenScale(active ? fittedPixelsPerFrame : null);
  const { onRulerPointerDown, onKeyPointerDown } = useTimelineDrag(pixelsPerFrame, freezeScale);
  const { marquee, onBodyPointerDown } = useTimelineMarquee(gridRef, onSelectingChange);
  const step = tickStep(pixelsPerFrame, animation.fps);
  const ticks = Array.from({ length: Math.floor(animation.durationFrames / step) + 1 }, (_, i) => i * step);
  const selectedSet = new Set(selectedKeyIds);
  const x = (f: number) => f * pixelsPerFrame + 8;

  const background = (
    <>
      {animation.workArea.enabled && (
        <div className="timeline__work-area" style={{ left: x(animation.workArea.start), width: (animation.workArea.end - animation.workArea.start) * pixelsPerFrame }} />
      )}
    </>
  );

  return (
    <div className="timeline__body" ref={bodyRef} onPointerDown={onBodyPointerDown}>
      <div className="timeline__grid" ref={gridRef} style={{ width: labelWidth + trackWidth }}>
        {marquee && <TimelineMarquee marquee={marquee} />}
        <div className="timeline__ruler">
          <div className="timeline__ruler-label" style={{ width: labelWidth }} />
          <div className="timeline__ruler-track" style={{ width: trackWidth }} onPointerDown={(e) => { e.stopPropagation(); onRulerPointerDown(e); }} title="Arrastra para mover el playhead (scrub)">
            {ticks.map((t) => (
              <div key={t} className="timeline__tick" style={{ left: x(t) }}>
                {t}
              </div>
            ))}
            <div className="timeline__playhead" style={{ left: x(frame) }} />
          </div>
        </div>

        {rows.length === 0 && <p className="empty" style={{ padding: '16px 20px' }}>Selecciona una capa y cambia una propiedad (o pulsa su rombo en el Inspector) para crear la primera key.</p>}

        {rows.map((row) => {
          const isCollapsed = collapsed.has(row.node.id);
          return (
            <div key={row.node.id}>
              <div className="timeline__row" style={{ height: LAYOUT.timelineRowHeight }}>
                <div
                  className="timeline__row-label timeline__row-label--node"
                  style={{ width: labelWidth, paddingLeft: 12 + row.depth * 12 }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    editorStore.select([row.node.id]);
                  }}
                >
                  {row.tracks.length > 0 && (
                    <button
                      className="tree__toggle"
                      onClick={() =>
                        setCollapsed((c) => {
                          const next = new Set(c);
                          if (next.has(row.node.id)) next.delete(row.node.id);
                          else next.add(row.node.id);
                          return next;
                        })
                      }
                    >
                      <Icon name={isCollapsed ? 'chevronRight' : 'chevronDown'} size={13} />
                    </button>
                  )}
                  {row.node.name}
                </div>
                <div className="timeline__row-track" style={{ width: trackWidth }}>
                  {background}
                  {row.summaryFrames.map((f) => {
                    const ids = row.keysByFrame.get(f)!.map((k) => k.id);
                    const selected = ids.every((id) => selectedSet.has(id));
                    return (
                      <div
                        key={f}
                        className={`keyframe keyframe--summary ${selected ? 'keyframe--selected' : ''}`}
                        style={{ left: x(f) }}
                        title={`Frame ${f}: todas las keys de ${row.node.name}`}
                        data-key-ids={ids.join(',')}
                        onPointerDown={(e) => onKeyPointerDown(e, ids, 'summary')}
                      />
                    );
                  })}
                  <div className="timeline__playhead" style={{ left: x(frame) }} />
                </div>
              </div>
              {!isCollapsed &&
                row.tracks.map((track) => (
                  <div key={track.property} className="timeline__row" style={{ height: LAYOUT.timelineRowHeight }}>
                    <div className="timeline__row-label timeline__row-label--property" style={{ width: labelWidth, paddingLeft: 28 + row.depth * 12 }}>
                      {PROPERTY_LABELS[track.property] ?? paintPropertyLabel(row.node, track.property) ?? vertexPropertyLabel(track.property)}
                    </div>
                    <div className="timeline__row-track" style={{ width: trackWidth }}>
                      {background}
                      {track.keyframes.slice(0, -1).map((key, i) => (
                        <div key={`s${key.id}`} className="timeline__segment" style={{ left: x(key.frame), width: (track.keyframes[i + 1].frame - key.frame) * pixelsPerFrame, opacity: key.interpolation.type === 'hold' ? 0.3 : 1 }} />
                      ))}
                      {track.keyframes.map((key) => (
                        <div
                          key={key.id}
                          className={`keyframe ${key.interpolation.type === 'hold' ? 'keyframe--hold' : ''} ${selectedSet.has(key.id) ? 'keyframe--selected' : ''}`}
                          style={{ left: x(key.frame) }}
                          title={`Frame ${key.frame} · ${key.interpolation.type === 'cubic' ? 'Cubic' : key.interpolation.type === 'elastic' ? 'Elastic' : key.interpolation.type === 'hold' ? 'Hold' : 'Linear'}`}
                          data-keyframe={key.id}
                          data-key-ids={key.id}
                          onPointerDown={(e) => onKeyPointerDown(e, [key.id], 'key')}
                        />
                      ))}
                      <div className="timeline__playhead" style={{ left: x(frame) }} />
                    </div>
                  </div>
                ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Timeline() {
  const animation = useActiveAnimation();
  const selectedKeyIds = useEditor((s) => s.selectedKeyIds);
  // El panel de interpolación estrecha el Timeline: durante el rectángulo se congela (ni se abre ni se cierra hasta soltar), para que las filas no se muevan bajo el cursor.
  const [frozenPanel, setFrozenPanel] = useState<boolean | null>(null);
  const setSelecting = (selecting: boolean) => setFrozenPanel(selecting ? selectedKeyIds.length > 0 : null);
  if (!animation) {
    return (
      <section className="timeline" aria-label={LABELS.timeline.text}>
        <div className="empty" style={{ padding: 24 }}>
          No hay ninguna animación seleccionada.{' '}
          <button className="btn" onClick={() => editorStore.addAnimation()}>
            {LABELS.addAnimation.text}
          </button>
        </div>
      </section>
    );
  }
  return (
    <section className="timeline" aria-label={LABELS.timeline.text}>
      <div className="timeline__main">
        <TimelineControls animation={animation} />
        <TimelineTracks animation={animation} onSelectingChange={setSelecting} />
      </div>
      {(frozenPanel ?? selectedKeyIds.length > 0) && <InterpolationPanel animation={animation} />}
    </section>
  );
}
