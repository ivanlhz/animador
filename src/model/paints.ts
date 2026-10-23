// Pinturas de una forma (F85): la lista ordenada de Fills y Strokes, cada una con su lista de efectos (Trim Path y Dash).
//
// En el modelo el índice 0 se pinta primero (queda detrás), como el orden de archivo de Rive; la interfaz muestra la
// lista al revés. Las pistas de animación se nombran `paint:<pintura>:<canal>` y `paint:<pintura>:<efecto>:<canal>`,
// con el mismo patrón que los vértices (model/vertexTracks.ts). Las funciones que cambian algo mutan la forma (o las
// animaciones) que reciben, como el resto del modelo editable; quien las llama ya trabaja sobre una copia.
import { createId } from './ids';
import type {
  Animation,
  DashEffect,
  EffectChannel,
  FillPaint,
  KeyframeValue,
  PaintChannel,
  PaintEffect,
  PaintProperty,
  Rgba,
  SceneNode,
  ShapeNode,
  ShapePaint,
  StrokePaint,
  TrimEffect,
  TrimPath,
} from './types';

export const DEFAULT_FILL_COLOR: Rgba = [0.18, 0.47, 0.98, 1];
export const DEFAULT_STROKE_COLOR: Rgba = [0.07, 0.09, 0.15, 1];

/** Recorte que no recorta nada. */
export const IDENTITY_TRIM: TrimPath = { start: 0, end: 1, offset: 0, mode: 'synced' };

type WithPaints = Pick<ShapeNode, 'paints'>;

// ---- Crear ----

export function createFillPaint(color: Rgba = DEFAULT_FILL_COLOR, enabled = true, id: string = createId('paint')): FillPaint {
  return { id, kind: 'fill', name: 'Fill', enabled, paint: { kind: 'solid', color: [...color] }, effects: [] };
}

export function createStrokePaint(color: Rgba = DEFAULT_STROKE_COLOR, width = 4, enabled = true, id: string = createId('paint')): StrokePaint {
  return { id, kind: 'stroke', name: 'Stroke', enabled, paint: { kind: 'solid', color: [...color] }, effects: [], width, cap: 'round', join: 'round', transformAffectsStroke: true };
}

export function createTrimEffect(values: Partial<TrimPath> = {}, id: string = createId('effect')): TrimEffect {
  return { ...IDENTITY_TRIM, ...values, id, kind: 'trim' };
}

export function createDashEffect(id: string = createId('effect')): DashEffect {
  return { id, kind: 'dash', dashes: [{ length: 10, isPercentage: false }], offset: 0, offsetIsPercentage: false };
}

// ---- Consultar ----

export const isFill = (paint: ShapePaint): paint is FillPaint => paint.kind === 'fill';
export const isStroke = (paint: ShapePaint): paint is StrokePaint => paint.kind === 'stroke';

export const fillsOf = (shape: WithPaints): FillPaint[] => shape.paints.filter(isFill);
export const strokesOf = (shape: WithPaints): StrokePaint[] => shape.paints.filter(isStroke);
export const firstFill = (shape: WithPaints): FillPaint | undefined => shape.paints.find(isFill);
export const hasEnabledFill = (shape: WithPaints): boolean => shape.paints.some((paint) => paint.kind === 'fill' && paint.enabled);
export const firstStroke = (shape: WithPaints): StrokePaint | undefined => shape.paints.find(isStroke);

export const findPaint = (shape: WithPaints, paintId: string): ShapePaint | undefined => shape.paints.find((paint) => paint.id === paintId);
export const findEffect = (paint: ShapePaint, effectId: string): PaintEffect | undefined => paint.effects.find((effect) => effect.id === effectId);

/** El primer Trim Path de la pintura. */
export const trimEffectOf = (paint: ShapePaint): TrimEffect | undefined => paint.effects.find((effect): effect is TrimEffect => effect.kind === 'trim');

/**
 * El recorte con el que se dibuja la forma. Hasta que cada pintura tenga el suyo (render por pintura, fase C) vale uno
 * para toda la forma: el primer Trim Path que aparezca en las pinturas, en su orden. Las formas migradas de la v1 llevan
 * el mismo en el Fill y en el Stroke, así que da lo de siempre.
 */
export function shapeTrimSource(shape: WithPaints): { paint: ShapePaint; trim: TrimEffect } | null {
  for (const paint of shape.paints) {
    const trim = trimEffectOf(paint);
    if (trim) return { paint, trim };
  }
  return null;
}

export const shapeTrim = (shape: WithPaints): TrimPath | null => shapeTrimSource(shape)?.trim ?? null;

/** La propiedad de un canal del recorte de la forma (el de shapeTrimSource), o null si no tiene recorte. */
export function shapeTrimProperty(shape: WithPaints, channel: TrimChannel): PaintProperty | null {
  const source = shapeTrimSource(shape);
  return source ? paintProperty(source.paint.id, channel, source.trim.id) : null;
}

export type TrimChannel = Extract<EffectChannel, 'trimStart' | 'trimEnd' | 'trimOffset'>;

/**
 * Da a cada pintura un Trim Path (identidad si no tenía) y devuelve el de cada una. Es lo que hace el Trim del
 * Inspector hasta que cada pintura tenga el suyo (fase D): un solo recorte para toda la forma, copiado en todas.
 */
export function ensureTrimEffects(shape: WithPaints): { paint: ShapePaint; trim: TrimEffect }[] {
  return shape.paints.map((paint) => {
    let trim = trimEffectOf(paint);
    if (!trim) {
      trim = createTrimEffect();
      paint.effects.push(trim);
    }
    return { paint, trim };
  });
}

/** Cambia el Trim Path de la forma (el de todas sus pinturas, que reciben uno si no lo tenían). */
export function setShapeTrim(shape: WithPaints, values: Partial<TrimPath>): void {
  for (const { trim } of ensureTrimEffects(shape)) Object.assign(trim, values);
}

/** La propiedad de color de la primera pintura del tipo; falla si la forma no la tiene (pensado para construir documentos). */
export function firstColorProperty(shape: WithPaints, kind: ShapePaint['kind']): PaintProperty {
  const paint = shape.paints.find((candidate) => candidate.kind === kind);
  if (!paint) throw new Error(`La forma no tiene ${kind === 'fill' ? 'Fill' : 'Stroke'}`);
  return paintProperty(paint.id, 'color');
}

/** Las pistas de un canal del Trim de la forma: una por pintura que lo tiene, en el orden de las pinturas. */
export function trimProperties(shape: WithPaints, channel: TrimChannel): PaintProperty[] {
  return shape.paints.flatMap((paint) => {
    const trim = trimEffectOf(paint);
    return trim ? [paintProperty(paint.id, channel, trim.id)] : [];
  });
}

/** El grosor del Stroke más ancho que se pinta (0 si no hay ninguno). */
export function maxStrokeWidth(shape: WithPaints): number {
  return strokesOf(shape).reduce((widest, stroke) => (stroke.enabled ? Math.max(widest, stroke.width) : widest), 0);
}

/** El color de la pintura; de un degradado, el de su primera parada. */
export function paintColorOf(paint: ShapePaint): Rgba {
  return [...(paint.paint.kind === 'solid' ? paint.paint.color : paint.paint.stops[0].color)] as Rgba;
}

/** Nombre para una pintura nueva: «Fill», «Fill 2», «Fill 3»... el primero que no esté cogido. */
export function defaultPaintName(shape: WithPaints, kind: ShapePaint['kind']): string {
  const base = kind === 'fill' ? 'Fill' : 'Stroke';
  const taken = new Set(shape.paints.map((paint) => paint.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
}

// ---- Editar la lista ----

/** Añade una pintura en la posición del modelo (por defecto al final: queda delante de las demás). */
export function addPaint(shape: WithPaints, paint: ShapePaint, index = shape.paints.length): void {
  shape.paints.splice(Math.min(Math.max(index, 0), shape.paints.length), 0, paint);
}

/** Quita una pintura y sus pistas en todas las animaciones. */
export function removePaint(shape: ShapeNode, paintId: string, animations: readonly Animation[]): void {
  shape.paints = shape.paints.filter((paint) => paint.id !== paintId);
  dropPaintTracks(animations, shape.id, paintId);
}

/** Cambia una pintura de sitio dentro de la lista del modelo. */
export function movePaint(shape: WithPaints, paintId: string, index: number): void {
  const from = shape.paints.findIndex((paint) => paint.id === paintId);
  if (from < 0) return;
  const [paint] = shape.paints.splice(from, 1);
  shape.paints.splice(Math.min(Math.max(index, 0), shape.paints.length), 0, paint);
}

export function addEffect(paint: ShapePaint, effect: PaintEffect, index = paint.effects.length): void {
  paint.effects.splice(Math.min(Math.max(index, 0), paint.effects.length), 0, effect);
}

/** Quita un efecto y sus pistas en todas las animaciones. */
export function removeEffect(shape: ShapeNode, paintId: string, effectId: string, animations: readonly Animation[]): void {
  const paint = findPaint(shape, paintId);
  if (!paint) return;
  paint.effects = paint.effects.filter((effect) => effect.id !== effectId);
  dropPaintTracks(animations, shape.id, paintId, effectId);
}

export function moveEffect(paint: ShapePaint, effectId: string, index: number): void {
  const from = paint.effects.findIndex((effect) => effect.id === effectId);
  if (from < 0) return;
  const [effect] = paint.effects.splice(from, 1);
  paint.effects.splice(Math.min(Math.max(index, 0), paint.effects.length), 0, effect);
}

/** Cambia el offset del Dash de px a % del trazado o al revés; el número no se convierte (no se sabe lo que mide el trazado) y vuelve a 0. */
export function toggleDashOffsetUnit(effect: DashEffect): void {
  effect.offsetIsPercentage = !effect.offsetIsPercentage;
  effect.offset = 0;
}

/** Copia las pinturas (la animación cambia colores, grosores y efectos; el resto se comparte). */
export function clonePaints(paints: readonly ShapePaint[]): ShapePaint[] {
  return paints.map((paint) => ({ ...paint, paint: { ...paint.paint }, effects: paint.effects.map((effect) => (effect.kind === 'dash' ? { ...effect, dashes: effect.dashes.map((dash) => ({ ...dash })) } : { ...effect })) }));
}

// ---- Pistas ----

export const PAINT_CHANNELS: readonly PaintChannel[] = ['color', 'width'];
export const EFFECT_CHANNELS: readonly EffectChannel[] = ['trimStart', 'trimEnd', 'trimOffset', 'dashOffset'];

export interface ParsedPaintProperty {
  paintId: string;
  /** null = propiedad de la pintura; si no, del efecto con ese id. */
  effectId: string | null;
  channel: PaintChannel | EffectChannel;
}

/** `paint:<pintura>:<canal>` o `paint:<pintura>:<efecto>:<canal>`. */
export function paintProperty(paintId: string, channel: PaintChannel): PaintProperty;
export function paintProperty(paintId: string, channel: EffectChannel, effectId: string): PaintProperty;
export function paintProperty(paintId: string, channel: PaintChannel | EffectChannel, effectId?: string): PaintProperty {
  return (effectId === undefined ? `paint:${paintId}:${channel}` : `paint:${paintId}:${effectId}:${channel}`) as PaintProperty;
}

export function parsePaintProperty(property: string): ParsedPaintProperty | null {
  const own = /^paint:([^:]+):(color|width)$/.exec(property);
  if (own) return { paintId: own[1], effectId: null, channel: own[2] as PaintChannel };
  const effect = /^paint:([^:]+):([^:]+):(trimStart|trimEnd|trimOffset|dashOffset)$/.exec(property);
  return effect ? { paintId: effect[1], effectId: effect[2], channel: effect[3] as EffectChannel } : null;
}

export const isPaintProperty = (property: string): property is PaintProperty => parsePaintProperty(property) !== null;

/** ¿Existe la pintura (o el efecto) y tiene este canal? El texto no admite efectos. */
export function supportsPaintProperty(node: SceneNode, property: string): boolean {
  const parsed = parsePaintProperty(property);
  if (!parsed || node.type !== 'shape') return false;
  const paint = findPaint(node, parsed.paintId);
  if (!paint) return false;
  if (parsed.effectId === null) return parsed.channel === 'color' || (parsed.channel === 'width' && paint.kind === 'stroke');
  if (node.geometry.kind === 'text') return false;
  const effect = findEffect(paint, parsed.effectId);
  return effect !== undefined && (effect.kind === 'trim' ? parsed.channel.startsWith('trim') : parsed.channel === 'dashOffset');
}

/** Valor de diseño de una propiedad de pintura (0 si no existe). */
export function readPaintProperty(node: SceneNode, property: string): KeyframeValue {
  const parsed = parsePaintProperty(property);
  const paint = parsed && node.type === 'shape' ? findPaint(node, parsed.paintId) : undefined;
  if (!parsed || !paint) return 0;
  if (parsed.effectId === null) {
    if (parsed.channel === 'color') return paintColorOf(paint);
    return paint.kind === 'stroke' ? paint.width : 0;
  }
  const effect = findEffect(paint, parsed.effectId);
  if (effect?.kind === 'trim') return parsed.channel === 'trimStart' ? effect.start : parsed.channel === 'trimEnd' ? effect.end : effect.offset;
  return effect?.kind === 'dash' ? effect.offset : 0;
}

/** Pone el valor en la pintura o el efecto (muta). El color solo se aplica a pinturas sólidas. */
export function writePaintProperty(node: SceneNode, property: string, value: KeyframeValue): void {
  const parsed = parsePaintProperty(property);
  if (!parsed || node.type !== 'shape' || !supportsPaintProperty(node, property)) return;
  const paint = findPaint(node, parsed.paintId)!;
  if (parsed.effectId === null) {
    if (parsed.channel === 'color' && typeof value !== 'number' && paint.paint.kind === 'solid') paint.paint.color = [...value] as Rgba;
    else if (parsed.channel === 'width' && paint.kind === 'stroke' && typeof value === 'number') paint.width = Math.max(0, value);
    return;
  }
  const effect = findEffect(paint, parsed.effectId)!;
  if (typeof value !== 'number') return;
  if (effect.kind === 'trim') {
    if (parsed.channel === 'trimStart') effect.start = value;
    else if (parsed.channel === 'trimEnd') effect.end = value;
    else effect.offset = value;
  } else {
    effect.offset = value;
  }
}

/** Quita las pistas de una pintura (o de uno de sus efectos) en todas las animaciones. */
export function dropPaintTracks(animations: readonly Animation[], nodeId: string, paintId: string, effectId?: string): void {
  for (const animation of animations) {
    animation.tracks = animation.tracks.filter((track) => {
      const parsed = track.nodeId === nodeId ? parsePaintProperty(track.property) : null;
      return !(parsed && parsed.paintId === paintId && (effectId === undefined || parsed.effectId === effectId));
    });
  }
}

/** Quita las pistas de pintura que ya no corresponden a ninguna pintura o efecto de su forma. Devuelve cuántas quitó. */
export function dropOrphanPaintTracks(animations: readonly Animation[], nodes: ReadonlyMap<string, SceneNode>): number {
  let dropped = 0;
  for (const animation of animations) {
    const before = animation.tracks.length;
    animation.tracks = animation.tracks.filter((track) => {
      if (!isPaintProperty(track.property)) return true;
      const node = nodes.get(track.nodeId);
      return node !== undefined && supportsPaintProperty(node, track.property);
    });
    dropped += before - animation.tracks.length;
  }
  return dropped;
}

/**
 * La propiedad equivalente en otra forma: la misma (tipo, ordinal) de pintura y, en un efecto, el mismo (tipo, ordinal)
 * de efecto dentro de esa pintura. null si la forma de destino no tiene esa pintura o ese efecto. Sirve para pegar keys
 * en otra capa, donde los ids de las pinturas son otros.
 */
export function remapPaintProperty(from: SceneNode, to: SceneNode, property: string): PaintProperty | null {
  const parsed = parsePaintProperty(property);
  if (!parsed || from.type !== 'shape' || to.type !== 'shape') return null;
  const source = findPaint(from, parsed.paintId);
  if (!source) return null;
  const ordinal = from.paints.filter((paint) => paint.kind === source.kind).indexOf(source);
  const target = to.paints.filter((paint) => paint.kind === source.kind)[ordinal];
  if (!target) return null;
  if (parsed.effectId === null) return paintProperty(target.id, parsed.channel as PaintChannel);
  const effect = findEffect(source, parsed.effectId);
  if (!effect) return null;
  const effectOrdinal = source.effects.filter((other) => other.kind === effect.kind).indexOf(effect);
  const targetEffect = target.effects.filter((other) => other.kind === effect.kind)[effectOrdinal];
  return targetEffect ? paintProperty(target.id, parsed.channel as EffectChannel, targetEffect.id) : null;
}

// ---- Etiquetas y orden ----

const CHANNEL_LABELS: Record<PaintChannel | EffectChannel, string> = { color: 'Color', width: 'Width', trimStart: 'Trim Start', trimEnd: 'Trim End', trimOffset: 'Trim Offset', dashOffset: 'Dash Offset' };

/**
 * Nombre de la pista en el Timeline: «Stroke 2 · Trim End». Si la pintura tiene varios efectos del mismo tipo, el
 * número de orden entre ellos distingue las pistas: «Stroke 2 · Trim 2 End». null si no es una propiedad de pintura de esta forma.
 */
export function paintPropertyLabel(node: SceneNode, property: string): string | null {
  const parsed = parsePaintProperty(property);
  const paint = parsed && node.type === 'shape' ? findPaint(node, parsed.paintId) : undefined;
  if (!parsed || !paint) return null;
  let label = CHANNEL_LABELS[parsed.channel];
  const effect = parsed.effectId === null ? undefined : findEffect(paint, parsed.effectId);
  if (effect) {
    const sameKind = paint.effects.filter((other) => other.kind === effect.kind);
    if (sameKind.length > 1) {
      const [kindWord, ...rest] = label.split(' ');
      label = [kindWord, sameKind.indexOf(effect) + 1, ...rest].join(' ');
    }
  }
  return `${paint.name} · ${label}`;
}

/**
 * Posición de una propiedad de pintura en la lista del Timeline: entre las de la capa y las de los vértices, por
 * pintura y efecto. null si no es una propiedad de pintura.
 */
export function paintPropertyOrder(node: SceneNode, property: string, baseCount: number): number | null {
  const parsed = parsePaintProperty(property);
  if (!parsed) return null;
  const paints = node.type === 'shape' ? node.paints : [];
  const paintIndex = paints.findIndex((paint) => paint.id === parsed.paintId);
  const effectIndex = parsed.effectId === null ? -1 : (paints[paintIndex]?.effects.findIndex((effect) => effect.id === parsed.effectId) ?? -1);
  const channelIndex = [...PAINT_CHANNELS, ...EFFECT_CHANNELS].indexOf(parsed.channel);
  return baseCount - 1 + (Math.max(paintIndex, 0) * 1e3 + (effectIndex + 1) * 10 + channelIndex + 1) / 1e5;
}

// ---- Qué admite cada pintura ----

/** Los efectos que admite una pintura de esta forma: el texto ninguno, y el Dash solo en un Stroke (en un Fill el runtime lo ignora). */
export function effectKindsFor(shape: Pick<ShapeNode, 'geometry'>, paint: ShapePaint): PaintEffect['kind'][] {
  if (shape.geometry.kind === 'text') return [];
  return paint.kind === 'stroke' ? ['trim', 'dash'] : ['trim'];
}

export const paintAcceptsEffect = (shape: Pick<ShapeNode, 'geometry'>, paint: ShapePaint, kind: PaintEffect['kind']): boolean => effectKindsFor(shape, paint).includes(kind);
