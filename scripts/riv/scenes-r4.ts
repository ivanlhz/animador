// Escenas de la fase R4: texto.
import { createStrokePaint, firstFill } from '../../src/model/paints';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { toSfnt } from '../../src/export/riv/font';
import { createGroup, createText } from '../../src/model/factory';
import { createStateMachine } from '../../src/model/stateMachine';
import { bytesToBase64 } from '../../src/text/fonts';
import type { ShapeNode, TextGeometry } from '../../src/model/types';
import { addInput, withLegacyIds, advance, animation, board, documentOf, dot, EASE_IN_OUT, key, layerOf, link, listen, move, pose, solid, stateOf, type Scene, type Step } from './scene';

function text(name: string, content: string, transform: Partial<ShapeNode['transform']>, changes: Partial<TextGeometry> = {}, width: number | null = null): ShapeNode {
  const node = withLegacyIds(createText(content, transform, width));
  node.name = name;
  if (node.geometry.kind === 'text') Object.assign(node.geometry, changes);
  return node;
}

function texto(): Scene {
  const artboard = board('Texto', 400, 420);
  const plain = text('Simple', 'Hola mundo', { x: 20, y: 15 }, { fontSize: 24 });
  const centered = text('Centrado', 'Texto centrado que se parte en varias líneas', { x: 20, y: 60 }, { fontSize: 18, align: 'center' }, 200);
  const right = text('Derecha', 'Alineado\na la derecha', { x: 220, y: 60 }, { fontSize: 18, align: 'right' }, 160);
  const grotesk = text('Grotesk', 'Space Grotesk', { x: 20, y: 150 }, { fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 28, letterSpacing: 3, lineHeight: 40 });
  const stroked = text('Contorno', 'Contorno', { x: 20, y: 210 }, { fontSize: 40, fontWeight: 700 });
  firstFill(stroked)!.enabled = false;
  stroked.paints.push({ ...createStrokePaint(), paint: solid(0.8, 0.1, 0.3), width: 1.5 });
  const gradient = text('Degradado', 'Degradado', { x: 20, y: 270 }, { fontSize: 40, fontWeight: 700 });
  firstFill(gradient)!.paint = { kind: 'linear', start: [0, 0], end: [180, 0], stops: [{ offset: 0, color: [1, 0.2, 0.2, 1] }, { offset: 1, color: [0.2, 0.3, 1, 1] }] };
  const turned = text('Girado', 'Girado', { x: 300, y: 330, originX: 40, originY: 14, rotation: -20, scaleX: 1.3, opacity: 0.8 }, { fontSize: 28, fontWeight: 500 });
  firstFill(turned)!.paint = solid(0.1, 0.5, 0.3);
  const small = text('Pequeño', 'Texto pequeño en Inter 600', { x: 20, y: 340 }, { fontSize: 12, fontWeight: 600 });
  artboard.children.push(plain, centered, right, grotesk, stroked, gradient, turned, small);
  const play = animation('Color', { durationFrames: 60, loop: 'loop' });
  key(play, plain.id, 'fillColor', 0, [0.1, 0.1, 0.1, 1], EASE_IN_OUT);
  key(play, plain.id, 'fillColor', 60, [0.9, 0.4, 0.1, 1]);
  key(play, plain.id, 'x', 0, 20);
  key(play, plain.id, 'x', 60, 120);
  key(play, centered.id, 'opacity', 0, 1);
  key(play, centered.id, 'opacity', 60, 0.3);
  key(play, turned.id, 'rotation', 0, -20);
  key(play, turned.id, 'rotation', 60, 40);
  artboard.animations.push(play);
  return {
    name: 'texto',
    description: 'Texto de Rive: Inter y Space Grotesk, tamaño, interlineado y espaciado, alineación izquierda / centro / derecha con ancho fijo y párrafos, relleno, contorno y degradado, origen con giro y escala, y pistas de color, posición, opacidad y giro',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Color', seconds: [0, 0.5, 1] }],
  };
}

function casos(): Scene {
  const artboard = board('TextoCasos', 400, 660);
  const items: ShapeNode[] = [
    text('Kerning', 'AVATAR To Wa Ty AV', { x: 20, y: 10 }, { fontSize: 26 }),
    text('Ligaduras', 'office fi fl ffi affirm', { x: 20, y: 50 }, { fontSize: 26 }),
    text('Acentos', '¿Cómo está? ñ ü Ñ ç áéíóú', { x: 20, y: 90 }, { fontSize: 22 }),
    text('Numeros', '0123456789 1/2 3:45 $9,99 50%', { x: 20, y: 125 }, { fontSize: 22, fontWeight: 600 }),
    text('Parrafo', 'Un párrafo largo que se parte en varias líneas según el ancho de la caja, con palabras largas como electroencefalografista y otras cortas.', { x: 20, y: 165 }, { fontSize: 15 }, 220),
    text('Espacios', '  espacios  al principio y  dobles  ', { x: 20, y: 270 }, { fontSize: 18 }),
    text('Vacias', 'Primera\n\nTercera tras una vacía', { x: 20, y: 300 }, { fontSize: 18 }),
    text('Centro', 'Centro con espacios   \nlínea dos', { x: 20, y: 380 }, { fontSize: 18, align: 'center' }, 260),
    text('Inter', 'Inter 500 con 2 px de espaciado', { x: 20, y: 440 }, { fontSize: 16, fontWeight: 500, letterSpacing: 2 }),
    text('Interlineado', 'Interlineado\npropio de 30', { x: 280, y: 380 }, { fontSize: 16, lineHeight: 30 }),
    text('Interlineado2', 'Menor que\nel natural', { x: 280, y: 478 }, { fontSize: 16, lineHeight: 14 }),
    text('CentroParrafo', 'Un párrafo centrado que se parte en varias líneas con espacios entre palabras', { x: 20, y: 560 }, { fontSize: 15, align: 'center' }, 200),
    text('DerechaParrafo', 'Un párrafo a la derecha que se parte en varias líneas con espacios entre palabras', { x: 230, y: 560 }, { fontSize: 15, align: 'right' }, 150),
  ];
  artboard.children.push(...items);
  const hold = animation('Quieto', { durationFrames: 10, loop: 'loop' });
  key(hold, items[0].id, 'opacity', 0, 1);
  artboard.animations.push(hold);
  return {
    name: 'texto-casos',
    description: 'Casos de texto con otra tipografía: kerning, ligaduras, acentos, números, párrafo largo con palabras largas, espacios iniciales y dobles, líneas vacías, alineado al centro con espacios finales, espaciado e interlineado propios',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Quieto', seconds: [0] }],
    // El kerning y las alternativas contextuales de HarfBuzz difieren en algún glifo suelto de nuestro layout (sin shaping).
    pixelFraction: 0.0005,
  };
}

function cambioDeRun(): Scene {
  const artboard = board('TextoRun', 400, 240);
  const title = text('Titulo', 'Título', { x: 20, y: 20 }, { fontSize: 30, fontWeight: 700, align: 'center' }, 360);
  const subtitle = text('Subtitulo', 'Subtítulo corto', { x: 20, y: 80 }, { fontSize: 18 });
  const label = text('Etiqueta', 'Aceptar', { x: 20, y: 130 }, { fontSize: 24, fontWeight: 600 });
  firstFill(label)!.paint = solid(0.1, 0.4, 0.8);
  artboard.children.push(title, subtitle, label);
  const hold = animation('Quieto', { durationFrames: 10, loop: 'loop' });
  key(hold, title.id, 'opacity', 0, 1);
  artboard.animations.push(hold);
  return {
    name: 'texto-run',
    description: 'El texto se cambia desde la app por el nombre de su run (artboard.textRun(nombre).text en el runtime web, setTextRunValue en rive-react-native): más largo y con párrafos, vacío y con acentos',
    document: documentOf(artboard),
    probes: [
      { kind: 'textRun', label: 'sin cambios', changes: [] },
      { kind: 'textRun', label: 'título largo, que se parte', changes: [{ node: 'Titulo', text: 'Un título mucho más largo que no cabe en una línea' }, { node: 'Etiqueta', text: 'Cancelar' }] },
      { kind: 'textRun', label: 'vacío, con párrafos y acentos', changes: [{ node: 'Subtitulo', text: '' }, { node: 'Titulo', text: 'Ñandú\ncañón' }, { node: 'Etiqueta', text: 'Añadir ¿sí?' }] },
    ],
  };
}

function fuenteEmbebida(): Scene {
  const artboard = board('TextoFuente', 400, 120);
  const sample = text('Muestra', 'Fuente embebida 123', { x: 20, y: 30 }, { fontFamily: 'Mi fuente', fontWeight: 500, fontSize: 28 });
  artboard.children.push(sample);
  const hold = animation('Quieto', { durationFrames: 10, loop: 'loop' });
  key(hold, sample.id, 'opacity', 0, 1);
  artboard.animations.push(hold);
  // La fuente del documento es un .ttf (Space Grotesk 500 convertida desde su .woff) con otra familia.
  const woff = readFileSync(path.resolve('src', 'text', 'fonts', 'space-grotesk-latin-500-normal.woff'));
  const ttf = toSfnt(woff.buffer.slice(woff.byteOffset, woff.byteOffset + woff.byteLength));
  const document = documentOf(artboard);
  document.fonts = [{ id: 'font1', name: 'mi-fuente.ttf', family: 'Mi fuente', weight: 500, format: 'ttf', data: bytesToBase64(ttf.buffer.slice(ttf.byteOffset, ttf.byteOffset + ttf.byteLength) as ArrayBuffer) }];
  return {
    name: 'texto-fuente',
    description: 'Una fuente embebida en el documento (Assets de Rive), que viaja dentro del .riv como FontAsset',
    document,
    probes: [{ kind: 'animation', animation: 'Quieto', seconds: [0] }],
  };
}

/** Qué cuenta como acierto del puntero en un texto: la caja, el hueco entre letras, lo de fuera. */
function textoListener(): Scene {
  const artboard = board('TextoListener', 400, 200);
  const label = text('Etiqueta', 'Hola mundo', { x: 40, y: 40 }, { fontSize: 40, fontWeight: 700 });
  const grouped = text('Grupo', 'Dentro', { x: 0, y: 0 }, { fontSize: 24 });
  const group = createGroup([grouped], { x: 40, y: 120 }, 'Caja');
  const marker = dot('Marker', 360, 160);
  artboard.children.push(label, group, marker);
  const idle = pose('Idle', marker.id, 'x', 360);
  artboard.animations.push(idle);
  const machine = createStateMachine('Texto');
  const over = addInput(machine, 'boolean', 'sobreTexto');
  const inGroup = addInput(machine, 'boolean', 'sobreGrupo');
  const layer = layerOf(machine);
  link(layer, 'entry', stateOf(layer, idle));
  listen(machine, 'Etiqueta enter', label, 'pointerEnter', { inputId: over.id, type: 'setBoolean', value: true });
  listen(machine, 'Etiqueta exit', label, 'pointerExit', { inputId: over.id, type: 'setBoolean', value: false });
  listen(machine, 'Grupo enter', group, 'pointerEnter', { inputId: inGroup.id, type: 'setBoolean', value: true });
  listen(machine, 'Grupo exit', group, 'pointerExit', { inputId: inGroup.id, type: 'setBoolean', value: false });
  artboard.stateMachines.push(machine);
  const steps: Step[] = [
    advance(0),
    // El palo de la H, el hueco entre dos letras, el interior de la O, y por encima y por debajo de la caja.
    move(48, 62),
    advance(0.05),
    move(400, 190),
    advance(0.05),
    move(120, 66),
    advance(0.05),
    move(400, 190),
    advance(0.05),
    move(80, 50),
    advance(0.05),
    move(400, 190),
    advance(0.05),
    move(60, 30),
    advance(0.05),
    move(60, 100),
    advance(0.05),
    move(300, 62),
    advance(0.05),
    // El texto dentro de un grupo que es el target.
    move(50, 135),
    advance(0.05),
    move(400, 190),
    advance(0.05),
  ];
  return {
    name: 'sm-texto-listener',
    description: 'Un texto (y un grupo con texto) como target de listeners: dónde acierta el puntero (letras, huecos entre letras, caja, fuera)',
    document: documentOf(artboard),
    probes: [{ kind: 'machine', machine: 'Texto', label: 'texto', steps }],
  };
}

export const scenesR4 = (): Scene[] => [texto(), casos(), cambioDeRun(), fuenteEmbebida(), textoListener()];
