import type { ReactNode } from 'react';
import { firstFill, firstStroke, IDENTITY_TRIM, paintProperty, setFirstPaintEnabled, shapeTrim, trimProperties, type TrimChannel } from '../../model/paints';
import type { AnimatableProperty, Geometry, ImageNode, Rgba, SceneNode, ShapeNode, ShapePaint, StrokeCap, StrokeJoin, StrokePaint, TrimMode } from '../../model/types';
import { LABELS } from '../../ui/labels';
import { percentToScale, scaleToPercent } from '../../ui/units';
import { AlignSection } from './AlignSection';
import { SelectedColors } from './ArtboardColors';
import { ArtboardInspector } from './ArtboardInspector';
import { canBeClipped } from '../../model/clips';
import { ClippingSection } from './ClippingSection';
import { ConstraintsSection } from './ConstraintsSection';
import { editorStore, useEditor } from '../../store/useEditor';
import { StateMachineInspector } from '../stateMachine/StateMachineInspector';
import { AspectLock, FieldRow, NumberField, Segmented } from './fields';
import { KeyButton, type KeyState } from './KeyButton';
import { MultiInspector } from './MultiInspector';
import { PaintEditor } from './PaintEditor';
import { ConvertToPath } from './ConvertToPath';
import { PathCorners } from './PathCorners';
import { TextFields } from './TextFields';
import { useInspector } from './useInspector';
import { VertexSection } from './VertexSection';
import { useBoundBoneNames } from './useSkinBinding';

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="inspector__section">
      <h3 className="section-title" title={hint}>
        {title}
      </h3>
      {children}
    </section>
  );
}

function GeometryFields({ shape, update }: { shape: ShapeNode; update: (geometry: Geometry, transient: boolean) => void }) {
  const size = (axis: 'width' | 'height') => (value: number, transient: boolean) => editorStore.setShapeSize(shape.id, axis, value, { transient });
  const lock = <AspectLock locked={shape.lockAspect === true} onToggle={() => editorStore.setLockAspect(shape.id, shape.lockAspect !== true)} />;
  const g = shape.geometry;
  switch (g.kind) {
    case 'rectangle':
      return (
        <>
          <FieldRow label={LABELS.size}>
            <div className="field-pair field-pair--lock">
              <NumberField prefix="W" value={g.width} min={1} onChange={size('width')} />
              <NumberField prefix="H" value={g.height} min={1} onChange={size('height')} />
              {lock}
            </div>
          </FieldRow>
          <FieldRow label={LABELS.corner}>
            <NumberField prefix="R" value={g.cornerRadius} min={0} onChange={(cornerRadius, t) => update({ ...g, cornerRadius }, t)} />
          </FieldRow>
        </>
      );
    case 'ellipse':
      return (
        <FieldRow label={LABELS.size}>
          <div className="field-pair field-pair--lock">
            <NumberField prefix="W" value={g.width} min={1} onChange={size('width')} />
            <NumberField prefix="H" value={g.height} min={1} onChange={size('height')} />
            {lock}
          </div>
        </FieldRow>
      );
    case 'polygon':
      return (
        <>
          <FieldRow label={LABELS.points}>
            <NumberField value={g.points} decimals={0} min={3} max={40} onChange={(points, t) => update({ ...g, points: Math.round(points) }, t)} />
          </FieldRow>
          <FieldRow label={LABELS.radius}>
            <NumberField value={g.radius} min={1} onChange={(radius, t) => update({ ...g, radius }, t)} />
          </FieldRow>
          <FieldRow label={LABELS.corner}>
            <NumberField prefix="R" label="Corner radius" value={g.cornerRadius ?? 0} min={0} onChange={(cornerRadius, t) => update({ ...g, cornerRadius }, t)} />
          </FieldRow>
        </>
      );
    case 'star':
      return (
        <>
          <FieldRow label={LABELS.points}>
            <NumberField value={g.points} decimals={0} min={3} max={40} onChange={(points, t) => update({ ...g, points: Math.round(points) }, t)} />
          </FieldRow>
          <FieldRow label={LABELS.radius}>
            <NumberField value={g.outerRadius} min={1} onChange={(outerRadius, t) => update({ ...g, outerRadius }, t)} />
          </FieldRow>
          <FieldRow label={LABELS.innerRadius}>
            <NumberField value={g.innerRadius} min={0} onChange={(innerRadius, t) => update({ ...g, innerRadius }, t)} />
          </FieldRow>
          <FieldRow label={LABELS.corner}>
            <NumberField prefix="R" label="Corner radius" value={g.cornerRadius ?? 0} min={0} onChange={(cornerRadius, t) => update({ ...g, cornerRadius }, t)} />
          </FieldRow>
        </>
      );
    case 'path':
      return <PathCorners geometry={g} update={update} shape={shape} />;
    case 'text':
      return <TextFields nodeId={shape.id} geometry={g} />;
  }
}

/** Enlace del trazado a huesos: estado, Unbind y por qué una forma no se puede enlazar. Los pesos por vértice están en Path. */
function SkinSection({ shape }: { shape: ShapeNode }) {
  const names = useBoundBoneNames(shape);
  if (shape.geometry.kind === 'text') return null;
  if (shape.geometry.kind !== 'path') {
    return (
      <Section title={LABELS.skinSection.text} hint={LABELS.skinSection.hint}>
        <p className="empty">{LABELS.bindOnlyPaths.hint}. Esta forma es {shape.geometry.kind}.</p>
      </Section>
    );
  }
  return (
    <Section title={LABELS.skinSection.text} hint={LABELS.skinSection.hint}>
      {shape.skin ? (
        <>
          <p className="empty">Enlazado a {names.join(', ')}.</p>
          <button type="button" className="btn" title={LABELS.unbind.hint} onClick={() => editorStore.unbindShape(shape.id)}>
            {LABELS.unbind.text}
          </button>
        </>
      ) : (
        <p className="empty">Sin enlazar. Selecciona este trazado y uno o varios huesos (Shift o Ctrl+clic en Hierarchy) y pulsa Bind en el Inspector. Si cambias el número de vértices, el enlace se quita.</p>
      )}
    </Section>
  );
}

function nodeTitle(node: SceneNode): string {
  if (node.type === 'group') return 'Group';
  if (node.type === 'image') return 'Image';
  if (node.type === 'bone') return 'Bone';
  return node.geometry.kind === 'text' ? 'Text' : 'Shape';
}

export function Inspector() {
  const { node, rootBone, keyState, setProperty, updateDesign, mode, keying } = useInspector();
  const multiple = useEditor((s) => s.selection.length > 1);
  const graphSelection = useEditor((s) => (s.activeStateMachineId ? s.graphSelection : null));
  if (graphSelection) return <StateMachineInspector />;
  if (multiple) return <MultiInspector />;
  if (!node) return <ArtboardInspector />;

  const t = node.transform;
  const key = (property: AnimatableProperty) => <KeyButton nodeId={node.id} property={property} state={keyState(property)} />;
  const keyed = (property: AnimatableProperty) => keyState(property) !== 'none';
  const num = (property: AnimatableProperty, scale = 1) => (value: number, transient: boolean) => setProperty(property, value / scale, transient);
  const isBone = node.type === 'bone';

  return (
    <aside className="inspector" aria-label={LABELS.inspector.text}>
      <Section title={nodeTitle(node)} hint={node.name}>
        <p style={{ margin: 0, fontSize: 15 }}>{node.name}</p>
        {keying && <p className="eyebrow" style={{ marginTop: 8 }}>Animate: cambiar un valor crea una key</p>}
      </Section>

      {node.type === 'shape' && node.geometry.kind === 'path' && <VertexSection shape={node} />}

      {!isBone && <AlignSection />}

      <Section title={LABELS.transform.text} hint={LABELS.transform.hint}>
        {(!isBone || rootBone) && (
          <FieldRow label={LABELS.position}>
            <div className="field-pair">
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {key('x')}
                <NumberField prefix="X" value={t.x} keyed={keyed('x')} onChange={num('x')} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {key('y')}
                <NumberField prefix="Y" value={t.y} keyed={keyed('y')} onChange={num('y')} />
              </div>
            </div>
          </FieldRow>
        )}
        <FieldRow label={LABELS.rotation} keyButton={key('rotation')}>
          <NumberField prefix="°" value={t.rotation} keyed={keyed('rotation')} onChange={num('rotation')} />
        </FieldRow>
        {node.type === 'bone' && (
          <FieldRow label={LABELS.boneLength} keyButton={key('length')}>
            <NumberField prefix="px" value={node.length} min={0} keyed={keyed('length')} onChange={num('length')} />
          </FieldRow>
        )}
        {!isBone && (
          <>
            <FieldRow label={LABELS.scaleProp}>
              <div className="field-pair field-pair--lock">
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  {key('scaleX')}
                  <NumberField prefix="X" suffix="%" value={scaleToPercent(t.scaleX)} decimals={2} keyed={keyed('scaleX')} onChange={(v, tr) => editorStore.setScaleAxis(node.id, 'scaleX', percentToScale(v), { transient: tr })} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  {key('scaleY')}
                  <NumberField prefix="Y" suffix="%" value={scaleToPercent(t.scaleY)} decimals={2} keyed={keyed('scaleY')} onChange={(v, tr) => editorStore.setScaleAxis(node.id, 'scaleY', percentToScale(v), { transient: tr })} />
                </div>
                <AspectLock locked={node.lockScale === true} onToggle={() => editorStore.setLockAspect(node.id, node.lockScale !== true, 'lockScale')} />
              </div>
            </FieldRow>
            <FieldRow label={LABELS.opacity} keyButton={key('opacity')}>
              <NumberField prefix="%" value={t.opacity * 100} decimals={0} min={0} max={100} keyed={keyed('opacity')} onChange={num('opacity', 100)} />
            </FieldRow>
            <FieldRow label={LABELS.origin}>
              <div className="field-pair" title={mode === 'animate' ? 'El origen se edita en Design' : LABELS.origin.hint}>
                <NumberField prefix="X" value={t.originX} onChange={(originX, transient) => editorStore.setOrigin(node.id, [originX, t.originY], { transient })} />
                <NumberField prefix="Y" value={t.originY} onChange={(originY, transient) => editorStore.setOrigin(node.id, [t.originX, originY], { transient })} />
              </div>
            </FieldRow>
          </>
        )}
      </Section>

      <SelectedColors />

      {!isBone && <ConstraintsSection node={node} />}
      {canBeClipped(node) && <ClippingSection node={node} />}

      {node.type === 'image' && <ImageSection node={node} />}
      {node.type === 'shape' && <ShapeSections shape={node} keyState={keyState} setProperty={setProperty} updateDesign={updateDesign} />}
    </aside>
  );
}

/** Datos del bitmap: su tamaño original (el que Rive usa como tamaño de la imagen) y el asset del que sale. */
function ImageSection({ node }: { node: ImageNode }) {
  const asset = useEditor((s) => s.history.present.images?.find((image) => image.id === node.assetId));
  const shown = (size: number) => Math.round(size * 100) / 100;
  return (
    <Section title={LABELS.imageSection.text} hint={LABELS.imageSection.hint}>
      <FieldRow label={LABELS.originalSize}>
        <p className="inspector__readout" aria-label="Tamaño original">
          {node.width} × {node.height} px
        </p>
      </FieldRow>
      <FieldRow label={LABELS.renderedSize}>
        <p className="inspector__readout" aria-label="Tamaño en el artboard">
          {shown(node.width * Math.abs(node.transform.scaleX))} × {shown(node.height * Math.abs(node.transform.scaleY))} px
        </p>
      </FieldRow>
      <FieldRow label={LABELS.imageAsset}>
        <p className="inspector__readout" title={asset?.name}>
          {asset ? `${asset.name} (${Math.round((asset.data.length * 3) / 4 / 1024)} KB)` : 'Sin asset'}
        </p>
      </FieldRow>
    </Section>
  );
}

interface ShapeSectionsProps {
  shape: ShapeNode;
  keyState: (property: AnimatableProperty) => KeyState;
  setProperty: ReturnType<typeof useInspector>['setProperty'];
  updateDesign: ReturnType<typeof useInspector>['updateDesign'];
}

/** Fill, Stroke y Trim Path de siempre, sobre la primera pintura de cada tipo (la lista completa llega en la fase D). */
function ShapeSections({ shape, keyState, setProperty, updateDesign }: ShapeSectionsProps) {
  const updateShape = (recipe: (s: ShapeNode) => void, transient: boolean) =>
    updateDesign((n) => {
      if (n.type === 'shape') recipe(n);
    }, transient);
  const updateStroke = (recipe: (stroke: StrokePaint) => void, transient: boolean) =>
    updateShape((s) => {
      const stroke = firstStroke(s);
      if (stroke) recipe(stroke);
    }, transient);
  const fill = firstFill(shape);
  const stroke = firstStroke(shape);
  const trim = shapeTrim(shape) ?? IDENTITY_TRIM;
  const keyed = (property: AnimatableProperty) => keyState(property) !== 'none';
  const colorKey = (paint: ShapePaint, label: string) => {
    const property = paintProperty(paint.id, 'color');
    return { property, button: <KeyButton nodeId={shape.id} property={property} state={keyState(property)} label={label} />, keyed: keyed(property) };
  };
  // El Trim es uno para toda la forma y vive en todas sus pinturas: el estado de la key es el de la primera.
  const trimKey = (channel: TrimChannel) => {
    const [first] = trimProperties(shape, channel);
    return {
      keyed: first !== undefined && keyed(first),
      button: <KeyButton nodeId={shape.id} property={first ?? channel} state={first ? keyState(first) : 'none'} label={channel} onToggle={() => editorStore.toggleTrimKey(shape.id, channel)} />,
    };
  };
  const fillColor = fill && colorKey(fill, 'fillColor');
  const strokeColor = stroke && colorKey(stroke, 'strokeColor');
  return (
    <>
      <SkinSection shape={shape} />
      <Section
        title={shape.geometry.kind === 'path' ? 'Path' : shape.geometry.kind[0].toUpperCase() + shape.geometry.kind.slice(1)}
        hint={shape.geometry.kind === 'text' ? LABELS.text.hint : undefined}
      >
        <GeometryFields shape={shape} update={(geometry, transient) => updateShape((s) => (s.geometry = geometry), transient)} />
        <ConvertToPath shape={shape} />
      </Section>

      <Section title={LABELS.fill.text} hint={LABELS.fill.hint}>
        <label className="checkbox" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={fill?.enabled === true} onChange={(e) => updateShape((s) => setFirstPaintEnabled(s, 'fill', e.target.checked), false)} />
          Visible
        </label>
        {fill?.enabled && fillColor && (
          <PaintEditor
            shape={shape}
            paint={fill.paint}
            keyButton={fillColor.button}
            keyed={fillColor.keyed}
            onSolidColor={(color: Rgba, transient) => setProperty(fillColor.property, color, transient)}
            onPaint={(paint, transient) =>
              updateShape((s) => {
                const target = firstFill(s);
                if (target) target.paint = paint;
              }, transient)
            }
          />
        )}
      </Section>

      <Section title={LABELS.stroke.text} hint={LABELS.stroke.hint}>
        <label className="checkbox" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={stroke?.enabled === true} onChange={(e) => updateShape((s) => setFirstPaintEnabled(s, 'stroke', e.target.checked), false)} />
          Visible
        </label>
        {stroke?.enabled && strokeColor && (
          <>
              <PaintEditor
                shape={shape}
                paint={stroke.paint}
                keyButton={strokeColor.button}
                keyed={strokeColor.keyed}
                onSolidColor={(color: Rgba, transient) => setProperty(strokeColor.property, color, transient)}
                onPaint={(paint, transient) => updateStroke((target) => (target.paint = paint), transient)}
              />
              <FieldRow label={LABELS.thickness}>
                <NumberField value={stroke.width} min={0} onChange={(width, transient) => updateStroke((target) => (target.width = width), transient)} />
              </FieldRow>
              <FieldRow label={LABELS.cap}>
                <Segmented<StrokeCap>
                  value={stroke.cap}
                  options={[
                    { id: 'butt', label: 'Butt' },
                    { id: 'round', label: 'Round' },
                    { id: 'square', label: 'Square' },
                  ]}
                  onChange={(cap) => updateStroke((target) => (target.cap = cap), false)}
                />
              </FieldRow>
              <FieldRow label={LABELS.join}>
                <Segmented<StrokeJoin>
                  value={stroke.join}
                  options={[
                    { id: 'round', label: 'Round' },
                    { id: 'bevel', label: 'Bevel' },
                    { id: 'miter', label: 'Miter' },
                  ]}
                  onChange={(join) => updateStroke((target) => (target.join = join), false)}
                />
              </FieldRow>
          </>
        )}
      </Section>

      {/* Como en Rive, el texto no tiene Trim Path. */}
      {shape.geometry.kind !== 'text' && (
        <Section title={LABELS.trimPath.text} hint={LABELS.trimPath.hint}>
          <FieldRow label={LABELS.trimStart} keyButton={trimKey('trimStart').button}>
            <NumberField prefix="%" value={trim.start * 100} decimals={1} min={0} max={100} keyed={trimKey('trimStart').keyed} onChange={(v, t) => editorStore.setTrim(shape.id, 'trimStart', v / 100, { transient: t })} />
          </FieldRow>
          <FieldRow label={LABELS.trimEnd} keyButton={trimKey('trimEnd').button}>
            <NumberField prefix="%" value={trim.end * 100} decimals={1} min={0} max={100} keyed={trimKey('trimEnd').keyed} onChange={(v, t) => editorStore.setTrim(shape.id, 'trimEnd', v / 100, { transient: t })} />
          </FieldRow>
          <FieldRow label={LABELS.trimOffset} keyButton={trimKey('trimOffset').button}>
            <NumberField prefix="%" value={trim.offset * 100} decimals={1} keyed={trimKey('trimOffset').keyed} onChange={(v, t) => editorStore.setTrim(shape.id, 'trimOffset', v / 100, { transient: t })} />
          </FieldRow>
          <FieldRow label={LABELS.trimMode}>
            <Segmented<TrimMode>
              value={trim.mode}
              options={[
                { id: 'sequential', label: 'Sequential' },
                { id: 'synced', label: 'Synced' },
              ]}
              onChange={(trimMode) => editorStore.setTrimMode(shape.id, trimMode)}
            />
          </FieldRow>
        </Section>
      )}
    </>
  );
}
