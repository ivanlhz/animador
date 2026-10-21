// Botón "Continuar" de Plimbi (el ChildButton primary del menú de app-detectives) como documento de
// animador, exportado a .riv, con el efecto del botón de "Rive 101" (examples/boton-rive101.anim.json):
// al entrar crece al 110 % y cambia de color en 500 ms (Ease In Out) y al pulsar rebota (escala
// 0,9 / 1,05 / 0,98 / 1,01 / 1 en 38 frames a 60 fps, Cubic Ease In Out). Mismas curvas y duraciones;
// el color es naranja de Plimbi. El botón (640x130, proporción del ChildButton en un móvil) va centrado
// en un artboard de 780x160: el margen deja sitio a 1,1 x 1,05 de escala sin que el artboard lo corte.
// Layer `hover`: `no hover` / `hover` con el Boolean `hover` del View Model (Pointer Enter / Exit).
// Layer `click`: `click` / `click 2` alternándose con el Trigger `trig`, que dispara Pointer Down (en
// táctil no hay hover y Click no llegaba). La app actúa al entrar en `click` o `click 2`.
// Los textos llevan el nombre de run `etiqueta` y `subtitulo`; la fuente es Nunito (SIL OFL), la de la app.
// Escribe el .riv si se da una ruta; examples/boton-plimbi.anim.json solo con UPDATE_EXAMPLES=1 (un check
// no puede reescribir un archivo versionado).
// Uso: pnpm exec vite-node scripts/build-boton-plimbi.ts [salida.riv] [Nunito_900Black.ttf] [Nunito_700Bold.ttf]
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import './register-fonts-node';
import { exportRiv } from '../src/export/riv/serialize';
import { createAnimation, createArtboard, createFill, createGroup, createId, createShape, createText, createViewModel } from '../src/model/factory';
import { upsertKeyframe } from '../src/model/keyframes';
import { addTransition, createAnimationState, createLayer, createStateMachine, fixedState } from '../src/model/stateMachine';
import { addProperty, createProperty } from '../src/model/viewModel';
import { serializeProject } from '../src/persistence/projectFile';
import { bytesToBase64, readFontFile, syncDocumentFonts } from '../src/text/fonts';
import type { AnimatableProperty, AnimDocument, Animation, FontAsset, Interpolation, KeyframeValue, ListenerAction, ListenerActionDraft, Rgba, ShapeNode, TextGeometry } from '../src/model/types';

const BUTTON = { width: 640, height: 130, face: 118, radius: 38 } as const;
const ARTBOARD = { width: 780, height: 160 } as const;
const CENTER = { x: ARTBOARD.width / 2, y: ARTBOARD.height / 2 } as const;
/** Coordenadas del botón (esquina superior izquierda en 0, 0) a las del artboard. */
const at = (x: number, y: number) => ({ x: x + (ARTBOARD.width - BUTTON.width) / 2, y: y + (ARTBOARD.height - BUTTON.height) / 2 });
const rgb = (hex: string, alpha = 1): Rgba => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255, alpha];
// Colores de src/ui/theme.ts de app-detectives: playOrange, playOrangeShadow y white.
const ORANGE = rgb('#FF7A1F');
const ORANGE_HOVER = rgb('#FFA23D');
const ORANGE_SHADOW = rgb('#C84A08');
const WHITE = rgb('#FFFFFF');

const linear: Interpolation = { type: 'linear' };
/** Ease In Out de Rive, como el botón del tutorial. */
const EASE_IN_OUT: Interpolation = { type: 'cubic', x1: 0.42, y1: 0, x2: 0.58, y2: 1 };
const key = (anim: Animation, nodeId: string, property: AnimatableProperty, frame: number, value: KeyframeValue, interpolation: Interpolation) =>
  upsertKeyframe(anim, nodeId, property, { id: createId('key'), frame, value, interpolation });

function fontAsset(file: string): FontAsset {
  const bytes = readFileSync(file);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const { family, weight, format } = readFontFile(buffer);
  return { id: createId('font'), name: path.basename(file), family, weight, format, data: bytesToBase64(buffer) };
}

const solid = (node: ShapeNode, color: Rgba): ShapeNode => {
  node.fill = createFill(color);
  return node;
};

function textNode(name: string, text: string, y: number, font: FontAsset, size: number, color: Rgba): ShapeNode {
  const node = createText(text, at(160, y), 420);
  node.name = name;
  node.geometry = { ...(node.geometry as TextGeometry), fontFamily: font.family, fontWeight: font.weight, fontSize: size, align: 'center' };
  node.fill = createFill(color);
  return node;
}

function botonPlimbi(blackFont: string, boldFont: string): AnimDocument {
  const black = fontAsset(blackFont);
  const bold = fontAsset(boldFont);

  const artboard = createArtboard('Boton', ARTBOARD.width, ARTBOARD.height);
  artboard.background = [0, 0, 0, 0];

  const peana = solid(createShape({ kind: 'rectangle', width: BUTTON.width, height: BUTTON.height, cornerRadius: BUTTON.radius }, CENTER, 'peana'), ORANGE_SHADOW);
  const face = solid(createShape({ kind: 'rectangle', width: BUTTON.width, height: BUTTON.face, cornerRadius: BUTTON.radius }, at(BUTTON.width / 2, BUTTON.face / 2), 'cara'), ORANGE);
  const gloss = solid(createShape({ kind: 'rectangle', width: 592, height: 12, cornerRadius: 6 }, at(BUTTON.width / 2, 16), 'brillo'), rgb('#FFFFFF', 0.28));
  const triangle = (name: string, y: number, color: Rgba) => solid(createShape({ kind: 'polygon', points: 3, radius: 32, cornerRadius: 6 }, { ...at(108, y), rotation: 90 }, name), color);
  const iconShadow = triangle('icono sombra', 64, ORANGE_SHADOW);
  const icon = triangle('icono', 59, WHITE);
  const label = textNode('etiqueta', 'Continuar', 8, black, 46, WHITE);
  const caption = textNode('subtitulo', 'El caso de hoy', 68, bold, 24, rgb('#FFFFFF', 0.95));

  // hover > click > botón, como en el tutorial: cada grupo anima su propia escala y no se pisan.
  const pivot = { x: CENTER.x, y: CENTER.y, originX: CENTER.x, originY: CENTER.y };
  const click = createGroup([peana, face, gloss, iconShadow, icon, label, caption], pivot, 'click');
  const hoverGroup = createGroup([click], pivot, 'hover');
  artboard.children = [hoverGroup];

  const viewModel = createViewModel('BotonVM');
  const hoverProp = addProperty(viewModel, createProperty('boolean', 'hover'));
  const trigProp = addProperty(viewModel, createProperty('trigger', 'trig'));
  artboard.viewModelId = viewModel.id;
  artboard.viewModelInstanceId = viewModel.instances[0].id;

  const noHover = createAnimation('no hover');
  key(noHover, hoverGroup.id, 'scaleX', 0, 1, linear);
  key(noHover, hoverGroup.id, 'scaleY', 0, 1, linear);
  key(noHover, face.id, 'fillColor', 0, ORANGE, linear);
  const hover = createAnimation('hover');
  key(hover, hoverGroup.id, 'scaleX', 0, 1.1, linear);
  key(hover, hoverGroup.id, 'scaleY', 0, 1.1, linear);
  key(hover, face.id, 'fillColor', 0, ORANGE_HOVER, linear);
  const clickAnim = createAnimation('click', { loop: 'oneShot' });
  for (const [frame, scale] of [[0, 1], [6, 0.9], [14, 1.05], [22, 0.98], [30, 1.01], [38, 1]] as const) {
    key(clickAnim, click.id, 'scaleX', frame, scale, EASE_IN_OUT);
    key(clickAnim, click.id, 'scaleY', frame, scale, EASE_IN_OUT);
  }
  artboard.animations = [noHover, hover, clickAnim];

  const machine = createStateMachine('State Machine 1');
  const hoverLayer = machine.layers[0];
  hoverLayer.name = 'hover';
  const clickLayer = createLayer('click');
  machine.layers.push(clickLayer);

  const idleState = createAnimationState(noHover.id, 'no hover', [260, 60]);
  const hoverState = createAnimationState(hover.id, 'hover', [460, 130]);
  hoverLayer.states.push(idleState, hoverState);
  addTransition(hoverLayer, fixedState(hoverLayer, 'entry').id, idleState.id);
  for (const [from, to, value] of [[idleState, hoverState, true], [hoverState, idleState, false]] as const) {
    const transition = addTransition(hoverLayer, from.id, to.id)!;
    transition.conditions.push({ id: createId('cond'), propertyId: hoverProp.id, op: '==', value });
    transition.duration = { value: 500, unit: 'ms' };
    transition.interpolation = EASE_IN_OUT;
  }

  const first = createAnimationState(clickAnim.id, 'click', [260, 60]);
  const second = createAnimationState(clickAnim.id, 'click 2', [260, 200]);
  clickLayer.states.push(first, second);
  for (const [from, to] of [[fixedState(clickLayer, 'entry'), first], [first, second], [second, first]] as const) {
    addTransition(clickLayer, from.id, to.id)!.conditions.push({ id: createId('cond'), propertyId: trigProp.id });
  }

  const set = (propertyId: string, value: boolean): ListenerActionDraft => ({ propertyId, type: 'setProperty', value });
  const listen = (name: string, event: 'pointerEnter' | 'pointerExit' | 'pointerDown', ...actions: ListenerActionDraft[]) =>
    machine.listeners.push({ id: createId('listener'), name, targetId: peana.id, event, actions: actions.map((a) => ({ id: createId('action'), ...a }) as ListenerAction) });
  listen('enter', 'pointerEnter', set(hoverProp.id, true));
  listen('exit', 'pointerExit', set(hoverProp.id, false));
  listen('click trig', 'pointerDown', set(hoverProp.id, true), { propertyId: trigProp.id, type: 'fireProperty' });
  artboard.stateMachines = [machine];

  return { version: 1, fonts: [black, bold], viewModels: [viewModel], artboards: [artboard], defaultInterpolation: linear };
}

{
  const [out, black = 'Nunito_900Black.ttf', bold = 'Nunito_700Bold.ttf'] = process.argv.slice(2);
  const document = botonPlimbi(black, bold);
  syncDocumentFonts(document.fonts);
  if (process.env.UPDATE_EXAMPLES) writeFileSync(path.resolve('examples', 'boton-plimbi.anim.json'), serializeProject(document));
  const { bytes, warnings, notes } = exportRiv(document);
  if (out) writeFileSync(out, bytes);
  console.log(JSON.stringify({ bytes: bytes.length, warnings, notes }));
}
