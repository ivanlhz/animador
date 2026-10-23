import type { ReactNode } from 'react';
import type { AnimatableProperty, Geometry, ImageNode, SceneNode, ShapeNode } from '../../model/types';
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
import { AspectLock, FieldRow, NumberField } from './fields';
import { KeyButton } from './KeyButton';
import { MultiInspector } from './MultiInspector';
import { PaintsSection } from './PaintsSection';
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
      {node.type === 'shape' && <ShapeSections shape={node} updateDesign={updateDesign} />}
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
  updateDesign: ReturnType<typeof useInspector>['updateDesign'];
}

/** Skin, la geometría de la forma y la lista Fills and Strokes. */
function ShapeSections({ shape, updateDesign }: ShapeSectionsProps) {
  const updateShape = (recipe: (s: ShapeNode) => void, transient: boolean) =>
    updateDesign((n) => {
      if (n.type === 'shape') recipe(n);
    }, transient);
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
      <PaintsSection shape={shape} />
    </>
  );
}

