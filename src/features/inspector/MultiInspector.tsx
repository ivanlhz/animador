import type { ReactNode } from 'react';
import { findNode } from '../../model/tree';
import { firstFill, firstStroke, paintProperty } from '../../model/paints';
import type { AnimatableProperty, Rgba, SceneNode, ShapeNode, ShapePaint } from '../../model/types';
import { editorStore, useDisplayedArtboard, useEditor } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { percentToScale, scaleToPercent } from '../../ui/units';
import { AlignSection } from './AlignSection';
import { SelectedColors } from './ArtboardColors';
import { ColorField } from './ColorField';
import { commonValue } from './commonValue';
import { FieldRow, NumberField } from './fields';
import { useBindCandidates } from './useSkinBinding';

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

/** Color sólido de la pintura de una forma (relleno o trazo), o null si no está activa o es un degradado. */
const solidColor = (paint: ShapePaint | undefined): Rgba | null => (paint?.enabled && paint.paint.kind === 'solid' ? paint.paint.color : null);

type TransformField = 'x' | 'y' | 'rotation' | 'scaleX' | 'scaleY' | 'opacity';

/** Bind: con un trazado y uno o varios huesos en la selección, enlaza el trazado a los huesos. */
function BindSection({ nodes }: { nodes: SceneNode[] }) {
  const { bones, shapes, paths, canBind } = useBindCandidates(nodes);
  if (!canBind) return null;
  return (
    <Section title={LABELS.skinSection.text} hint={LABELS.skinSection.hint}>
      <p className="empty">
        {paths.length} trazado{paths.length === 1 ? '' : 's'} y {bones.length} hueso{bones.length === 1 ? '' : 's'} en la selección.
        {paths.length < shapes.length && ` ${LABELS.bindOnlyPaths.hint}.`}
      </p>
      <button type="button" className="btn" title={LABELS.bind.hint} disabled={paths.length === 0} onClick={() => editorStore.bindSelection()}>
        {LABELS.bind.text}
      </button>
    </Section>
  );
}

/**
 * Inspector con varios elementos: solo lo común. Transform y opacidad valen para todo; si todos
 * son formas se suman el color del relleno y del trazo (cuando todos son sólidos) y el grosor.
 * Un campo con valores distintos queda vacío con «Mixto»; escribir un valor lo aplica a todos
 * (una entrada de deshacer; en Animate, una key en cada uno).
 */
export function MultiInspector() {
  const displayed = useDisplayedArtboard();
  const selection = useEditor((s) => s.selection);
  const keying = useEditor((s) => s.mode === 'animate' && s.activeAnimationId !== null && s.activeStateMachineId === null);
  const nodes = selection.map((id) => findNode(displayed, id)).filter((n): n is SceneNode => n !== null);
  if (nodes.length < 2) return null;
  const shapes = nodes.filter((n): n is ShapeNode => n.type === 'shape');
  const allShapes = shapes.length === nodes.length;

  const setAll = (property: AnimatableProperty, convert: (v: number) => number = (v) => v) => (value: number, transient: boolean) =>
    editorStore.editSelection((id) => editorStore.setProperty(id, property, convert(value), { transient }));
  const setScale = (axis: 'scaleX' | 'scaleY') => (value: number, transient: boolean) =>
    editorStore.editSelection((id) => editorStore.setScaleAxis(id, axis, percentToScale(value), { transient }));

  const field = (prefix: string, property: TransformField) => {
    const common = commonValue(nodes.map((n) => n.transform[property]));
    if (property === 'scaleX' || property === 'scaleY') {
      return <NumberField prefix={prefix} suffix="%" value={scaleToPercent(common.value)} mixed={common.mixed} decimals={2} onChange={setScale(property)} />;
    }
    if (property === 'opacity') {
      return <NumberField prefix="%" value={common.value * 100} mixed={common.mixed} decimals={0} min={0} max={100} onChange={setAll('opacity', (v) => v / 100)} />;
    }
    return <NumberField prefix={prefix} value={common.value} mixed={common.mixed} onChange={setAll(property)} />;
  };

  const fillColors = allShapes ? shapes.map((s) => solidColor(firstFill(s))) : [];
  const strokeColors = allShapes ? shapes.map((s) => solidColor(firstStroke(s))) : [];
  /** El color de la primera pintura del tipo de cada elemento: una key en Animate, el valor de diseño en Design. */
  const setFirstColor = (kind: 'fill' | 'stroke', color: Rgba, transient: boolean) =>
    editorStore.editSelection((id) => {
      const shape = findNode(displayed, id);
      const paint = shape?.type === 'shape' ? (kind === 'fill' ? firstFill(shape) : firstStroke(shape)) : undefined;
      if (paint) editorStore.setProperty(id, paintProperty(paint.id, 'color'), color, { transient });
    });
  const allSolid = (colors: (Rgba | null)[]): colors is Rgba[] => colors.length > 0 && colors.every((c) => c !== null);
  const widths = allShapes && shapes.every((s) => firstStroke(s)?.enabled) ? commonValue(shapes.map((s) => firstStroke(s)!.width)) : null;

  return (
    <aside className="inspector" aria-label={LABELS.inspector.text} data-multi={nodes.length}>
      <Section title="Selección" hint="Solo se muestran las propiedades comunes a todos los elementos">
        <p style={{ margin: 0, fontSize: 15 }}>{nodes.length} elementos seleccionados</p>
        <p className="eyebrow" style={{ marginTop: 8 }}>
          {keying ? 'Animate: cambiar un valor crea una key en cada uno' : allShapes ? 'Todo formas: transform, opacidad y pintura' : 'Grupos y formas: transform y opacidad'}
        </p>
      </Section>

      <BindSection nodes={nodes} />

      <AlignSection />

      <Section title={LABELS.transform.text} hint={LABELS.transform.hint}>
        <FieldRow label={LABELS.position}>
          <div className="field-pair">
            {field('X', 'x')}
            {field('Y', 'y')}
          </div>
        </FieldRow>
        <FieldRow label={LABELS.rotation}>{field('°', 'rotation')}</FieldRow>
        <FieldRow label={LABELS.scaleProp}>
          <div className="field-pair">
            {field('X', 'scaleX')}
            {field('Y', 'scaleY')}
          </div>
        </FieldRow>
        <FieldRow label={LABELS.opacity}>{field('%', 'opacity')}</FieldRow>
      </Section>

      <SelectedColors />

      {allSolid(fillColors) && (
        <Section title={LABELS.fill.text} hint={LABELS.fill.hint}>
          <FieldRow label="Color">
            <ColorField
              value={fillColors[0]}
              mixed={commonValue(fillColors).mixed}
              onChange={(color, transient) => setFirstColor('fill', color, transient)}
            />
          </FieldRow>
        </Section>
      )}

      {allSolid(strokeColors) && widths && (
        <Section title={LABELS.stroke.text} hint={LABELS.stroke.hint}>
          <FieldRow label="Color">
            <ColorField
              value={strokeColors[0]}
              mixed={commonValue(strokeColors).mixed}
              onChange={(color, transient) => setFirstColor('stroke', color, transient)}
            />
          </FieldRow>
          <FieldRow label={LABELS.thickness}>
            <NumberField
              value={widths.value}
              mixed={widths.mixed}
              min={0}
              onChange={(width, transient) =>
                editorStore.editSelection((id) =>
                  editorStore.updateNode(
                    id,
                    (node) => {
                      if (node.type === 'shape' && firstStroke(node)) firstStroke(node)!.width = width;
                    },
                    { transient },
                  ),
                )
              }
            />
          </FieldRow>
        </Section>
      )}
    </aside>
  );
}
