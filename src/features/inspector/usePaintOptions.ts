// Lógica del popover de opciones de una pintura (F85): nombre, remate, unión, Apply transform y la lista de efectos.
// Start, End, Offset del Trim y Offset del Dash son animables (setProperty); lo demás es diseño. Un paso de deshacer cada uno.
import { effectKindsFor, paintProperty } from '../../model/paints';
import type { DashEffect, EffectChannel, PaintEffect, PaintProperty, ShapeNode, ShapePaint, StrokeCap, StrokeJoin, TrimMode } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import type { KeyState } from './KeyButton';
import { addDashPair, dashLengthFromShown, dashOffsetFromShown, removeDashPair, setDashPartLength, toggleDashPartUnit } from './paintList';
import { useKeyStates } from './useInspector';

export function usePaintOptions(shape: ShapeNode, paint: ShapePaint) {
  const keyState = useKeyStates(shape.id);
  const updatePaint = (recipe: (target: ShapePaint) => void) => editorStore.updateShapePaint(shape.id, paint.id, recipe);
  const updateDash = (effectId: string, recipe: (dash: DashEffect) => void) =>
    editorStore.updatePaintEffect(shape.id, paint.id, effectId, (effect) => effect.kind === 'dash' && recipe(effect));
  const effectProperty = (effectId: string, channel: EffectChannel): PaintProperty => paintProperty(paint.id, channel, effectId);

  return {
    /** Los efectos que se pueden añadir a esta pintura. */
    effectKinds: effectKindsFor(shape, paint),
    rename: (name: string) => {
      const trimmed = name.trim();
      if (trimmed && trimmed !== paint.name) updatePaint((target) => (target.name = trimmed));
    },
    setCap: (cap: StrokeCap) => updatePaint((target) => target.kind === 'stroke' && (target.cap = cap)),
    setJoin: (join: StrokeJoin) => updatePaint((target) => target.kind === 'stroke' && (target.join = join)),
    setApplyTransform: (applies: boolean) => updatePaint((target) => target.kind === 'stroke' && (target.transformAffectsStroke = applies)),

    addEffect: (kind: PaintEffect['kind']) => editorStore.addPaintEffect(shape.id, paint.id, kind),
    removeEffect: (effectId: string) => editorStore.removePaintEffect(shape.id, paint.id, effectId),
    moveEffect: (effectId: string, direction: 'up' | 'down') => {
      const index = paint.effects.findIndex((effect) => effect.id === effectId);
      const target = direction === 'up' ? index - 1 : index + 1;
      if (index >= 0 && target >= 0 && target < paint.effects.length) editorStore.movePaintEffect(shape.id, paint.id, effectId, target);
    },

    property: effectProperty,
    keyState: (effectId: string, channel: EffectChannel): KeyState => keyState(effectProperty(effectId, channel)),
    /** Start, End y Offset del Trim en fracción 0..1, o el Offset del Dash en su unidad ya pasada a modelo. */
    setChannel: (effectId: string, channel: EffectChannel, value: number, transient = false) => editorStore.setProperty(shape.id, effectProperty(effectId, channel), value, { transient }),
    toggleKey: (effectId: string, channel: EffectChannel) => editorStore.toggleKey(shape.id, effectProperty(effectId, channel)),

    setTrimMode: (effectId: string, mode: TrimMode) => editorStore.updatePaintEffect(shape.id, paint.id, effectId, (effect) => effect.kind === 'trim' && (effect.mode = mode)),

    setDashLength: (effectId: string, pairIndex: number, part: 'dash' | 'gap', shown: number, isPercentage: boolean, transient = false) =>
      editorStore.updatePaintEffect(shape.id, paint.id, effectId, (effect) => effect.kind === 'dash' && setDashPartLength(effect, pairIndex, part, dashLengthFromShown(shown, isPercentage)), { transient }),
    toggleDashLengthUnit: (effectId: string, pairIndex: number, part: 'dash' | 'gap') => updateDash(effectId, (dash) => toggleDashPartUnit(dash, pairIndex, part)),
    addDashPair: (effectId: string) => updateDash(effectId, addDashPair),
    removeDashPair: (effectId: string, pairIndex: number) => updateDash(effectId, (dash) => removeDashPair(dash, pairIndex)),
    toggleDashOffsetUnit: (effectId: string) => editorStore.toggleDashOffsetUnit(shape.id, paint.id, effectId),
    /** El offset del Dash escrito en la unidad que se ve. */
    setDashOffset: (effect: DashEffect, shown: number, transient = false) =>
      editorStore.setProperty(shape.id, effectProperty(effect.id, 'dashOffset'), dashOffsetFromShown(shown, effect.offsetIsPercentage), { transient }),
  };
}
