// Documentos de ejemplo construidos con la API del modelo y los presets.
// scripts/build-examples.ts los guarda en examples/ (.anim.json y Lottie).
import { EASING_PRESETS } from '../engine/easing';
import { importSvg } from '../importers/svgImport';
import { createAnimation, createArtboard, createGroup, createId, createShape, createText } from '../model/factory';
import { createStrokePaint, firstColorProperty, firstFill, setShapeTrim, trimProperties } from '../model/paints';
import { upsertKeyframe } from '../model/keyframes';
import { addTransition, createAnimationState, createInput, createStateMachine, defaultCondition, fixedState } from '../model/stateMachine';
import type { AnimatableProperty, AnimDocument, Animation, Interpolation, KeyframeValue, Rgba, ShapeNode, StateTransition, TextGeometry, TransitionCondition } from '../model/types';
import { layoutText } from '../text/layout';
import { applyPreset } from '../presets/animationPresets';
import { gatoOjosExample } from './gatoOjosExample';

const ease = (id: string): Interpolation => EASING_PRESETS.find((p) => p.id === id)!.interpolation;

function key(animation: Animation, nodeId: string, property: AnimatableProperty, frame: number, value: KeyframeValue, interpolation: Interpolation = { type: 'linear' }) {
  upsertKeyframe(animation, nodeId, property, { id: createId('key'), frame, value, interpolation });
}

/** Key de un canal del Trim Path de la forma en todas sus pinturas. */
function keyTrim(animation: Animation, shape: ShapeNode, channel: 'trimStart' | 'trimEnd' | 'trimOffset', frame: number, value: number, interpolation?: Interpolation) {
  for (const property of trimProperties(shape, channel)) key(animation, shape.id, property, frame, value, interpolation);
}

const HEART_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-40 -36 80 72">
  <path d="M0 28 C -30 8 -34 -14 -20 -24 C -10 -31 0 -24 0 -16 C 0 -24 10 -31 20 -24 C 34 -14 30 8 0 28 Z" fill="#9ca3af"/>
</svg>`;

/** Botón de "me gusta" para un icono de 512×512: latido, cambio a rojo y aro que se dibuja. */
export function likeButtonExample(): AnimDocument {
  const artboard = createArtboard('Me gusta', 512, 512);
  const ring = createShape({ kind: 'ellipse', width: 300, height: 300 }, { x: 256, y: 256 }, 'Aro');
  ring.paints = [createStrokePaint([1, 0.23, 0.36, 1], 10)];
  setShapeTrim(ring, { end: 0 });
  const { group: heart } = importSvg(HEART_SVG, 'Corazón');
  heart.transform = { ...heart.transform, x: 256, y: 262, scaleX: 3, scaleY: 3 };
  artboard.children.push(ring, heart);
  const document: AnimDocument = { version: 2, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
  const heartShape = heart.children[0];
  const { animationId } = applyPreset(document, { artboardId: artboard.id, nodeId: heartShape.id, presetId: 'like', target: 'new', playheadFrame: 0 });
  const animation = artboard.animations.find((a) => a.id === animationId)!;
  animation.name = 'Like';
  keyTrim(animation, ring, 'trimEnd', 4, 0, ease('easeOut'));
  keyTrim(animation, ring, 'trimEnd', 24, 1);
  key(animation, ring.id, 'opacity', 0, 1, { type: 'hold' });
  key(animation, ring.id, 'opacity', 26, 1, ease('easeIn'));
  key(animation, ring.id, 'opacity', 40, 0);
  key(animation, ring.id, 'rotation', 4, -90, ease('easeOut'));
  key(animation, ring.id, 'rotation', 24, 0);
  return document;
}

/** Indicador de carga: arco que gira en bucle y tres puntos que laten en Ping-Pong. */
export function loaderExample(): AnimDocument {
  const artboard = createArtboard('Cargando', 360, 800);
  artboard.background = [0.07, 0.09, 0.15, 1];
  const arc = createShape({ kind: 'ellipse', width: 120, height: 120 }, { x: 180, y: 360 }, 'Arco');
  arc.paints = [createStrokePaint([0.38, 0.65, 0.98, 1], 12)];
  setShapeTrim(arc, { end: 0.3 });
  const hexagon = createShape({ kind: 'polygon', points: 6, radius: 22 }, { x: 180, y: 360 }, 'Hexágono');
  firstFill(hexagon)!.paint = { kind: 'linear', start: [-22, -22], end: [22, 22], stops: [{ offset: 0, color: [0.38, 0.65, 0.98, 1] }, { offset: 1, color: [0.55, 0.36, 0.96, 1] }] };
  artboard.children.push(arc, hexagon);

  const spin = createAnimation('Spin', { fps: 60, durationFrames: 72, loop: 'loop' });
  key(spin, arc.id, 'rotation', 0, 0);
  key(spin, arc.id, 'rotation', 72, 360);
  keyTrim(spin, arc, 'trimEnd', 0, 0.15, ease('easeInOut'));
  keyTrim(spin, arc, 'trimEnd', 36, 0.75, ease('easeInOut'));
  keyTrim(spin, arc, 'trimEnd', 72, 0.15);
  key(spin, hexagon.id, 'rotation', 0, 0, ease('easeInOut'));
  key(spin, hexagon.id, 'rotation', 72, -120);
  artboard.animations.push(spin);

  const dots = createAnimation('Dots', { fps: 60, durationFrames: 30, loop: 'pingPong' });
  [-40, 0, 40].forEach((dx, index) => {
    const dot = createShape({ kind: 'ellipse', width: 18, height: 18 }, { x: 180 + dx, y: 470 }, `Punto ${index + 1}`);
    firstFill(dot)!.paint = { kind: 'solid', color: [0.9, 0.93, 0.98, 1] };
    artboard.children.push(dot);
    key(dots, dot.id, 'y', index * 6, 470, ease('easeOut'));
    key(dots, dot.id, 'y', index * 6 + 18, 450);
    key(dots, dot.id, 'opacity', index * 6, 0.35, { type: 'hold' });
    key(dots, dot.id, 'opacity', index * 6 + 10, 1);
  });
  artboard.animations.push(dots);
  return { version: 2, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
}

/** Pantalla de éxito para móvil: círculo con degradado, check dibujado, estrella y texto que entra. */
export function successExample(): AnimDocument {
  const artboard = createArtboard('Éxito', 390, 844);
  const circle = createShape({ kind: 'ellipse', width: 160, height: 160 }, { x: 195, y: 360 }, 'Círculo');
  firstFill(circle)!.paint = { kind: 'radial', center: [0, -20], radius: 100, stops: [{ offset: 0, color: [0.3, 0.87, 0.5, 1] }, { offset: 1, color: [0.09, 0.64, 0.29, 1] }] };
  const check = createShape(
    { kind: 'path', paths: [{ vertices: [[-34, 2], [-10, 26], [36, -22]], inTangents: [[0, 0], [0, 0], [0, 0]], outTangents: [[0, 0], [0, 0], [0, 0]], closed: false }] },
    { x: 195, y: 360 },
    'Check',
  );
  check.paints = [createStrokePaint([1, 1, 1, 1], 12)];
  setShapeTrim(check, { end: 0 });
  const star = createShape({ kind: 'star', points: 4, outerRadius: 18, innerRadius: 6 }, { x: 290, y: 270 }, 'Destello');
  firstFill(star)!.paint = { kind: 'solid', color: [0.98, 0.8, 0.2, 1] };
  const label = createShape({ kind: 'rectangle', width: 220, height: 52, cornerRadius: 26 }, { x: 195, y: 520 }, 'Etiqueta');
  firstFill(label)!.paint = { kind: 'linear', start: [-110, 0], end: [110, 0], stops: [{ offset: 0, color: [0.07, 0.09, 0.15, 1] }, { offset: 1, color: [0.22, 0.25, 0.32, 1] }] };
  artboard.children.push(circle, check, star, label);
  const document: AnimDocument = { version: 2, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };

  const { animationId } = applyPreset(document, { artboardId: artboard.id, nodeId: circle.id, presetId: 'pop', target: 'new', playheadFrame: 0 });
  const animation = artboard.animations.find((a) => a.id === animationId)!;
  animation.name = 'Success';
  animation.durationFrames = 90;
  keyTrim(animation, check, 'trimEnd', 18, 0, ease('easeOut'));
  keyTrim(animation, check, 'trimEnd', 46, 1);
  key(animation, star.id, 'scaleX', 30, 0, ease('backOut'));
  key(animation, star.id, 'scaleX', 48, 1);
  key(animation, star.id, 'scaleY', 30, 0, ease('backOut'));
  key(animation, star.id, 'scaleY', 48, 1);
  key(animation, star.id, 'rotation', 30, -45, ease('easeOut'));
  key(animation, star.id, 'rotation', 60, 45);
  key(animation, star.id, firstColorProperty(star, 'fill'), 48, [0.98, 0.8, 0.2, 1], { type: 'hold' });
  key(animation, star.id, firstColorProperty(star, 'fill'), 60, [1, 1, 1, 1]);
  applyPreset(document, { artboardId: artboard.id, nodeId: label.id, presetId: 'fadeSlideIn', target: 'current', animationId, playheadFrame: 40 });
  return document;
}

const BLUE: Rgba = [0.15, 0.39, 0.92, 1];
const BLUE_HOVER: Rgba = [0.24, 0.52, 0.98, 1];
const BLUE_PRESS: Rgba = [0.1, 0.27, 0.7, 1];

/**
 * Botón interactivo (tutoriales "Interactive Animated Button" y "Interactive Menu"
 * de Rive): Idle, Hover y Press, inputs hover (Boolean) y press (Trigger) y
 * listeners Pointer Enter, Exit y Down sobre el botón.
 */
export function interactiveButtonExample(): AnimDocument {
  const artboard = createArtboard('Botón', 360, 240);
  artboard.background = [0.96, 0.97, 0.98, 1];
  const background = createShape({ kind: 'rectangle', width: 200, height: 64, cornerRadius: 32 }, {}, 'Fondo');
  firstFill(background)!.paint = { kind: 'solid', color: BLUE };
  const arrow = createShape(
    { kind: 'path', paths: [{ vertices: [[-7, -11], [5, 0], [-7, 11]], inTangents: [[0, 0], [0, 0], [0, 0]], outTangents: [[0, 0], [0, 0], [0, 0]], closed: false }] },
    { x: 2 },
    'Flecha',
  );
  arrow.paints = [createStrokePaint([1, 1, 1, 1], 5)];
  const button = createGroup([background, arrow], { x: 180, y: 120 }, 'Botón');
  artboard.children.push(button);

  const scale = (animation: Animation, frame: number, value: number, interpolation?: Interpolation) => {
    key(animation, button.id, 'scaleX', frame, value, interpolation);
    key(animation, button.id, 'scaleY', frame, value, interpolation);
  };
  const idle = createAnimation('Idle', { durationFrames: 120, loop: 'loop' });
  scale(idle, 0, 1, ease('easeInOut'));
  scale(idle, 60, 1.02, ease('easeInOut'));
  scale(idle, 120, 1);
  key(idle, background.id, firstColorProperty(background, 'fill'), 0, BLUE);
  const hover = createAnimation('Hover', { durationFrames: 18, loop: 'oneShot' });
  scale(hover, 0, 1, ease('easeOut'));
  scale(hover, 18, 1.08);
  key(hover, background.id, firstColorProperty(background, 'fill'), 0, BLUE, ease('easeOut'));
  key(hover, background.id, firstColorProperty(background, 'fill'), 18, BLUE_HOVER);
  const press = createAnimation('Press', { durationFrames: 24, loop: 'oneShot' });
  scale(press, 0, 1.08, ease('easeOut'));
  scale(press, 6, 0.92, ease('backOut'));
  scale(press, 24, 1.08);
  key(press, background.id, firstColorProperty(background, 'fill'), 0, BLUE_HOVER, ease('easeOut'));
  key(press, background.id, firstColorProperty(background, 'fill'), 6, BLUE_PRESS, ease('easeInOut'));
  key(press, background.id, firstColorProperty(background, 'fill'), 24, BLUE_HOVER);
  artboard.animations.push(idle, hover, press);

  const machine = createStateMachine('Botón');
  const layer = machine.layers[0];
  const hoverInput = createInput('boolean', 'hover');
  const pressInput = createInput('trigger', 'press');
  machine.inputs.push(hoverInput, pressInput);
  const idleState = createAnimationState(idle.id, 'Idle', [240, 60]);
  const hoverState = createAnimationState(hover.id, 'Hover', [480, 60]);
  const pressState = createAnimationState(press.id, 'Press', [360, 200]);
  layer.states.push(idleState, hoverState, pressState);
  const isHover = (value: boolean): TransitionCondition => ({ ...defaultCondition(hoverInput), value });
  const connect = (fromId: string, toId: string, patch: Partial<StateTransition>) => Object.assign(addTransition(layer, fromId, toId)!, patch);
  connect(fixedState(layer, 'entry').id, idleState.id, {});
  connect(idleState.id, hoverState.id, { conditions: [isHover(true)], duration: { value: 150, unit: 'ms' }, allowExitDuringTransition: true });
  connect(hoverState.id, idleState.id, { conditions: [isHover(false)], duration: { value: 200, unit: 'ms' }, allowExitDuringTransition: true });
  connect(fixedState(layer, 'anyState').id, pressState.id, { conditions: [defaultCondition(pressInput)] });
  connect(pressState.id, hoverState.id, { conditions: [isHover(true)], exitTime: { value: 100, unit: 'percent' } });
  connect(pressState.id, idleState.id, { conditions: [isHover(false)], exitTime: { value: 100, unit: 'percent' }, duration: { value: 200, unit: 'ms' }, allowExitDuringTransition: true });
  machine.listeners.push(
    { id: createId('listener'), name: 'Hover in', targetId: button.id, event: 'pointerEnter', actions: [{ id: createId('action'), inputId: hoverInput.id, type: 'setBoolean', value: true }] },
    { id: createId('listener'), name: 'Hover out', targetId: button.id, event: 'pointerExit', actions: [{ id: createId('action'), inputId: hoverInput.id, type: 'setBoolean', value: false }] },
    { id: createId('listener'), name: 'Press', targetId: button.id, event: 'pointerDown', actions: [{ id: createId('action'), inputId: pressInput.id, type: 'fireTrigger' }] },
  );
  artboard.stateMachines.push(machine);
  return { version: 2, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
}

const INK: Rgba = [0.07, 0.09, 0.15, 1];

/** Texto con el origen en el centro de su caja, colocado con ese centro en (x, y): así escala en su sitio. */
function centeredText(text: string, style: Partial<TextGeometry>, x: number, y: number, name: string): ShapeNode {
  const node = createText(text, {}, style.width ?? null);
  Object.assign(node.geometry, style);
  const { width, height } = layoutText(node.geometry as TextGeometry);
  node.transform = { ...node.transform, x, y, originX: width / 2, originY: height / 2 };
  node.name = name;
  return node;
}

/** Titular de bienvenida: el título entra con rebote y destello de color, la barra se estira y el subtítulo sube. */
export function animatedTextExample(): AnimDocument {
  const artboard = createArtboard('Bienvenida', 390, 320);
  artboard.background = [0.98, 0.98, 0.99, 1];
  const title = centeredText('¡Bienvenida!', { fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 44, align: 'center', width: 330 }, 195, 110, 'Título');
  firstFill(title)!.paint = { kind: 'solid', color: INK };
  const bar = createShape({ kind: 'rectangle', width: 64, height: 6, cornerRadius: 3 }, { x: 195, y: 158 }, 'Barra');
  firstFill(bar)!.paint = { kind: 'solid', color: BLUE };
  const subtitle = centeredText(
    'Tu progreso se guarda solo.\nSigue donde lo dejaste.',
    { fontSize: 18, lineHeight: 26, align: 'center', width: 300 },
    195,
    214,
    'Subtítulo',
  );
  firstFill(subtitle)!.paint = { kind: 'linear', start: [0, 0], end: [300, 0], stops: [{ offset: 0, color: [0.28, 0.32, 0.4, 1] }, { offset: 1, color: BLUE }] };
  artboard.children.push(title, bar, subtitle);

  const animation = createAnimation('Entrada', { durationFrames: 60, loop: 'oneShot' });
  animation.workArea.end = 60;
  key(animation, title.id, 'opacity', 0, 0, ease('easeOut'));
  key(animation, title.id, 'opacity', 18, 1);
  key(animation, title.id, 'y', 0, 134, ease('backOut'));
  key(animation, title.id, 'y', 24, 110);
  for (const axis of ['scaleX', 'scaleY'] as const) {
    key(animation, title.id, axis, 0, 0.9, ease('backOut'));
    key(animation, title.id, axis, 24, 1);
  }
  key(animation, title.id, firstColorProperty(title, 'fill'), 24, INK, ease('easeOut'));
  key(animation, title.id, firstColorProperty(title, 'fill'), 36, BLUE, ease('easeInOut'));
  key(animation, title.id, firstColorProperty(title, 'fill'), 56, INK);
  key(animation, bar.id, 'scaleX', 20, 0, ease('backOut'));
  key(animation, bar.id, 'scaleX', 40, 1);
  key(animation, subtitle.id, 'opacity', 14, 0, ease('easeOut'));
  key(animation, subtitle.id, 'opacity', 34, 1);
  key(animation, subtitle.id, 'y', 14, 230, ease('easeOut'));
  key(animation, subtitle.id, 'y', 34, 214);
  artboard.animations.push(animation);
  return { version: 2, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
}

export const EXAMPLES = [
  { file: 'me-gusta', build: likeButtonExample },
  { file: 'cargando', build: loaderExample },
  { file: 'exito', build: successExample },
  { file: 'boton', build: interactiveButtonExample },
  { file: 'texto-animado', build: animatedTextExample },
  { file: 'gato-ojos', build: gatoOjosExample },
] as const;
