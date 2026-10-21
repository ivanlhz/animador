// Botón "Continuar" de Plimbi (el ChildButton primary del menú de app-detectives) como documento de
// animador, exportado a .riv. El artboard mide 640x130 (proporción 4,92:1, la del botón en un móvil de
// 412 dp: ~372x76 dp). Estados: layer `hover` (idle / hover) y layer `press` (release / press), movidas
// por las propiedades Boolean `hover` y `pressed` del View Model. La acción de la app es entrar en
// `press`, que dispara el listener Pointer Down (en táctil no hay hover y Click no llegaba).
// Los textos llevan el nombre de run `etiqueta` y `subtitulo`; la fuente es Nunito (SIL OFL), la de la app.
// Escribe examples/boton-plimbi.anim.json y, si se da una ruta, el .riv.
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
import type { AnimatableProperty, AnimDocument, Animation, FontAsset, Interpolation, KeyframeValue, Rgba, ShapeNode, TextGeometry } from '../src/model/types';

const BOTON = { width: 640, height: 130, face: 118, radius: 38 } as const;
const rgb = (hex: string, alpha = 1): Rgba => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255, alpha];
// Colores de src/ui/theme.ts de app-detectives: playOrange, playOrangeShadow y white.
const ORANGE = rgb('#FF7A1F');
const ORANGE_HOVER = rgb('#FF9440');
const ORANGE_SHADOW = rgb('#C84A08');
const WHITE = rgb('#FFFFFF');

const linear: Interpolation = { type: 'linear' };
const pose = (name: string, nodeId: string, property: AnimatableProperty, value: KeyframeValue): Animation => {
  const anim = createAnimation(name, { durationFrames: 10 });
  upsertKeyframe(anim, nodeId, property, { id: createId('key'), frame: 0, value, interpolation: linear });
  return anim;
};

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
  const node = createText(text, { x: 160, y }, 420);
  node.name = name;
  node.geometry = { ...(node.geometry as TextGeometry), fontFamily: font.family, fontWeight: font.weight, fontSize: size, align: 'center' };
  node.fill = createFill(color);
  return node;
}

function botonPlimbi(blackFont: string, boldFont: string): AnimDocument {
  const black = fontAsset(blackFont);
  const bold = fontAsset(boldFont);

  const artboard = createArtboard('Boton', BOTON.width, BOTON.height);
  artboard.background = [0, 0, 0, 0];

  const middle = BOTON.width / 2;
  const peana = solid(createShape({ kind: 'rectangle', width: BOTON.width, height: BOTON.height, cornerRadius: BOTON.radius }, { x: middle, y: BOTON.height / 2 }, 'peana'), ORANGE_SHADOW);
  const face = solid(createShape({ kind: 'rectangle', width: BOTON.width, height: BOTON.face, cornerRadius: BOTON.radius }, { x: middle, y: BOTON.face / 2 }, 'cara'), ORANGE);
  const gloss = solid(createShape({ kind: 'rectangle', width: 592, height: 12, cornerRadius: 6 }, { x: middle, y: 16 }, 'brillo'), rgb('#FFFFFF', 0.28));
  const triangle = (name: string, y: number, color: Rgba) => solid(createShape({ kind: 'polygon', points: 3, radius: 32, cornerRadius: 6 }, { x: 108, y, rotation: 90 }, name), color);
  const iconShadow = triangle('icono sombra', 64, ORANGE_SHADOW);
  const icon = triangle('icono', 59, WHITE);
  const label = textNode('etiqueta', 'Continuar', 8, black, 46, WHITE);
  const caption = textNode('subtitulo', 'El caso de hoy', 68, bold, 24, rgb('#FFFFFF', 0.95));

  const cara = createGroup([face, gloss, iconShadow, icon, label, caption], {}, 'cara grupo');
  artboard.children = [peana, cara];

  const viewModel = createViewModel('BotonVM');
  const hoverProp = addProperty(viewModel, createProperty('boolean', 'hover'));
  const pressedProp = addProperty(viewModel, createProperty('boolean', 'pressed'));
  artboard.viewModelId = viewModel.id;
  artboard.viewModelInstanceId = viewModel.instances[0].id;

  const idle = pose('idle', face.id, 'fillColor', ORANGE);
  const hover = pose('hover', face.id, 'fillColor', ORANGE_HOVER);
  // Al pulsar, la cara baja 10 px y se come la peana, como el ChildButton de la app.
  const release = pose('release', cara.id, 'y', 0);
  const press = pose('press', cara.id, 'y', 10);
  artboard.animations = [idle, hover, release, press];

  const machine = createStateMachine('State Machine 1');
  const hoverLayer = machine.layers[0];
  hoverLayer.name = 'hover';
  const pressLayer = createLayer('press');
  machine.layers.push(pressLayer);
  const easeOut: Interpolation = { type: 'cubic', x1: 0, y1: 0, x2: 0.58, y2: 1 };

  const wire = (layer: typeof hoverLayer, first: Animation, second: Animation, propertyId: string, forwardMs: number, backMs: number) => {
    const a = createAnimationState(first.id, first.name, [260, 60]);
    const b = createAnimationState(second.id, second.name, [460, 130]);
    layer.states.push(a, b);
    addTransition(layer, fixedState(layer, 'entry').id, a.id);
    const go = addTransition(layer, a.id, b.id)!;
    go.conditions.push({ id: createId('cond'), propertyId, op: '==', value: true });
    go.duration = { value: forwardMs, unit: 'ms' };
    const out = addTransition(layer, b.id, a.id)!;
    out.conditions.push({ id: createId('cond'), propertyId, op: '==', value: false });
    out.duration = { value: backMs, unit: 'ms' };
    out.interpolation = easeOut;
  };
  wire(hoverLayer, idle, hover, hoverProp.id, 100, 150);
  wire(pressLayer, release, press, pressedProp.id, 40, 120);

  const set = (propertyId: string, value: boolean) => ({ id: createId('action'), propertyId, type: 'setProperty' as const, value });
  const listen = (name: string, event: 'pointerEnter' | 'pointerExit' | 'pointerDown' | 'pointerUp', ...actions: ReturnType<typeof set>[]) =>
    machine.listeners.push({ id: createId('listener'), name, targetId: peana.id, event, actions });
  listen('enter', 'pointerEnter', set(hoverProp.id, true));
  listen('exit', 'pointerExit', set(hoverProp.id, false), set(pressedProp.id, false));
  listen('down', 'pointerDown', set(hoverProp.id, true), set(pressedProp.id, true));
  listen('up', 'pointerUp', set(pressedProp.id, false));
  artboard.stateMachines = [machine];

  return { version: 1, fonts: [black, bold], viewModels: [viewModel], artboards: [artboard], defaultInterpolation: linear };
}

{
  const [out, black = 'Nunito_900Black.ttf', bold = 'Nunito_700Bold.ttf'] = process.argv.slice(2);
  const document = botonPlimbi(black, bold);
  syncDocumentFonts(document.fonts);
  writeFileSync(path.resolve('examples', 'boton-plimbi.anim.json'), serializeProject(document));
  const { bytes, warnings, notes } = exportRiv(document);
  if (out) writeFileSync(out, bytes);
  console.log(JSON.stringify({ bytes: bytes.length, warnings, notes }));
}
