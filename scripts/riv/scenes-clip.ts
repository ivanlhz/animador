// Escenas de recortes (F79): ClippingShape contra el runtime oficial. Se comparan los píxeles del runtime con los del
// Stage en varios instantes, con la forma que recorta visible u oculta, animada, dentro de grupos girados, enlazada a
// huesos, invertida, con varios recortes a la vez y apagada; y el hit-test de los listeners con un nodo recortado.
import { boneRigExample, BONE_RIG } from '../../src/examples/boneRigExample';
import { createGroup } from '../../src/model/factory';
import { createStateMachine } from '../../src/model/stateMachine';
import type { Clip, SceneNode } from '../../src/model/types';
import { addInput, advance, animation, board, documentOf, EASE_IN_OUT, key, layerOf, link, listen, move, pose, shape, solid, stateOf, when, type Scene, type Step } from './scene';

const clip = (source: SceneNode, patch: Partial<Clip> = {}): Clip => ({ id: `clip-${source.name}-${Object.keys(patch).join('')}`, sourceId: source.id, invert: false, ...patch });
/** El borde recortado antialiasea distinto en el runtime y en Canvas: unos pocos píxeles de borde (máx. canal 80 de 255). */
const EDGE_FRACTION = 0.0004;
const SECONDS = [0, 0.25, 0.5, 0.75, 1];

function basico(): Scene {
  const artboard = board('Basico', 400, 300);
  const slab = shape('Losa', { kind: 'rectangle', width: 300, height: 180, cornerRadius: 0 }, { x: 200, y: 150 }, { fill: solid(0.2, 0.45, 0.9), stroke: { paint: solid(0.1, 0.1, 0.3), width: 8, cap: 'butt', join: 'miter' } });
  const stripe = shape('Franja', { kind: 'rectangle', width: 40, height: 400, cornerRadius: 0 }, { x: 200, y: 150, rotation: 30 }, { fill: solid(0.95, 0.75, 0.1), stroke: null });
  const hole = shape('Disco', { kind: 'ellipse', width: 160, height: 100 }, { x: 120, y: 150 }, { fill: solid(0.9, 0.2, 0.2, 0.5), stroke: null });
  hole.visible = false;
  const group = createGroup([slab, stripe], {}, 'Panel');
  group.clips = [clip(hole)];
  artboard.children.push(group, hole);
  const move = animation('Mover', { durationFrames: 60, loop: 'loop' });
  key(move, hole.id, 'x', 0, 120, EASE_IN_OUT);
  key(move, hole.id, 'x', 60, 280);
  key(move, hole.id, 'rotation', 0, 0);
  key(move, hole.id, 'rotation', 60, 90);
  key(move, hole.id, 'scaleX', 0, 1);
  key(move, hole.id, 'scaleX', 60, 1.4);
  artboard.animations.push(move);
  return {
    name: 'clip-basico',
    description: 'Un grupo con una losa (con trazo) y una franja girada recortado por una elipse oculta (visible = false). La animación mueve, gira y estira la elipse: el recorte la sigue y, al estar oculta, no se pinta',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Mover', seconds: SECONDS }],
  };
}

function visible(): Scene {
  const artboard = board('Visible', 400, 300);
  const slab = shape('Losa', { kind: 'rectangle', width: 320, height: 200, cornerRadius: 12 }, { x: 200, y: 150 }, { fill: solid(0.2, 0.7, 0.4), stroke: null });
  const hole = shape('Estrella', { kind: 'star', points: 5, outerRadius: 90, innerRadius: 40 }, { x: 200, y: 150 }, { fill: solid(0.95, 0.4, 0.1, 0.6), stroke: { paint: solid(0, 0, 0), width: 4, cap: 'butt', join: 'miter' } });
  slab.clips = [clip(hole)];
  artboard.children.push(slab, hole);
  const spin = animation('Girar', { durationFrames: 60, loop: 'loop' });
  key(spin, hole.id, 'rotation', 0, 0);
  key(spin, hole.id, 'rotation', 60, 72);
  artboard.animations.push(spin);
  return {
    name: 'clip-visible',
    description: 'Una losa con la estrella que la recorta visible encima (semitransparente, con trazo): el recorte no impide pintar la forma, que sigue su rotación animada',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Girar', seconds: [0, 0.3, 0.6, 1] }],
  };
}

function jerarquia(): Scene {
  const artboard = board('Jerarquia', 400, 300);
  const a = shape('Franja A', { kind: 'rectangle', width: 200, height: 40, cornerRadius: 0 }, { x: 0, y: -30 }, { fill: solid(0.9, 0.3, 0.3), stroke: null });
  const b = shape('Franja B', { kind: 'rectangle', width: 200, height: 40, cornerRadius: 0 }, { x: 0, y: 30 }, { fill: solid(0.3, 0.3, 0.9), stroke: null });
  const dot = shape('Punto', { kind: 'ellipse', width: 50, height: 50 }, { x: 70, y: 0 }, { fill: solid(0.1, 0.1, 0.1), stroke: null });
  const panel = createGroup([a, b, dot], { x: 200, y: 150, rotation: 15, scaleX: 1.2, originX: 0, originY: 0 }, 'Panel');
  const star = shape('Estrella', { kind: 'star', points: 6, outerRadius: 80, innerRadius: 35 }, { x: 0, y: 0 }, { fill: solid(1, 1, 1, 0.3), stroke: null });
  star.visible = false;
  const frame = createGroup([star], { x: 170, y: 140, rotation: -25, scaleX: 0.8, scaleY: 1.3 }, 'Marco');
  panel.clips = [clip(star)];
  artboard.children.push(panel, frame);
  const sway = animation('Balanceo', { durationFrames: 60, loop: 'pingPong' });
  key(sway, frame.id, 'rotation', 0, -25, EASE_IN_OUT);
  key(sway, frame.id, 'rotation', 60, 40);
  key(sway, frame.id, 'x', 0, 170);
  key(sway, frame.id, 'x', 60, 230);
  key(sway, panel.id, 'rotation', 0, 15);
  key(sway, panel.id, 'rotation', 60, -10);
  key(sway, panel.id, 'scaleX', 0, 1.2);
  key(sway, panel.id, 'scaleX', 60, 0.8);
  artboard.animations.push(sway);
  return {
    name: 'clip-jerarquia',
    description: 'Un grupo girado y escalado (dos franjas y un punto) recortado por una estrella oculta que cuelga de otro grupo girado y con escala no uniforme. Los dos grupos se animan: el recorte usa la matriz de mundo de la forma, no la del grupo recortado',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Balanceo', seconds: SECONDS }],
    pixelFraction: EDGE_FRACTION,
  };
}

function varios(): Scene {
  const artboard = board('Varios', 400, 300);
  const slab = shape('Losa', { kind: 'rectangle', width: 340, height: 220, cornerRadius: 0 }, { x: 200, y: 150 }, { fill: solid(0.6, 0.3, 0.8), stroke: null });
  const circle = shape('Circulo', { kind: 'ellipse', width: 200, height: 200 }, { x: 170, y: 150 }, { fill: null, stroke: null });
  const bar = shape('Barra', { kind: 'rectangle', width: 120, height: 400, cornerRadius: 0 }, { x: 230, y: 150, rotation: 20 }, { fill: null, stroke: null });
  circle.visible = false;
  bar.visible = false;
  slab.clips = [clip(circle), clip(bar, { invert: false })];
  artboard.children.push(slab, circle, bar);
  const sweep = animation('Barrer', { durationFrames: 60, loop: 'loop' });
  key(sweep, bar.id, 'x', 0, 130);
  key(sweep, bar.id, 'x', 60, 270);
  artboard.animations.push(sweep);
  return {
    name: 'clip-varios',
    description: 'Dos recortes sobre la misma losa (un círculo y una barra girada que se desplaza): se intersecan, como en Rive',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Barrer', seconds: SECONDS }],
  };
}

function invertido(): Scene {
  const artboard = board('Invertido', 400, 300);
  const a = shape('Franja A', { kind: 'rectangle', width: 360, height: 60, cornerRadius: 0 }, { x: 200, y: 110 }, { fill: solid(0.9, 0.3, 0.3), stroke: null });
  const b = shape('Franja B', { kind: 'rectangle', width: 360, height: 60, cornerRadius: 0 }, { x: 200, y: 190 }, { fill: solid(0.3, 0.3, 0.9), stroke: null });
  const panel = createGroup([a, b], { x: 0, y: 0 }, 'Panel');
  const star = shape('Estrella', { kind: 'star', points: 5, outerRadius: 70, innerRadius: 30 }, { x: 140, y: 150 }, { fill: null, stroke: null });
  const band = shape('Banda', { kind: 'rectangle', width: 400, height: 90, cornerRadius: 0 }, { x: 200, y: 150, rotation: 10 }, { fill: null, stroke: null });
  star.visible = false;
  band.visible = false;
  panel.clips = [clip(star, { invert: true }), clip(band)];
  const tag = shape('Etiqueta', { kind: 'ellipse', width: 70, height: 70 }, { x: 330, y: 240 }, { fill: solid(0.1, 0.6, 0.3), stroke: null });
  const hole = shape('Agujero', { kind: 'ellipse', width: 40, height: 40 }, { x: 330, y: 240 }, { fill: solid(1, 1, 1, 0.3), stroke: null });
  tag.clips = [clip(hole, { invert: true })];
  artboard.children.push(panel, star, band, tag, hole);
  const sweep = animation('Mover', { durationFrames: 60, loop: 'loop' });
  key(sweep, star.id, 'x', 0, 100, EASE_IN_OUT);
  key(sweep, star.id, 'x', 60, 280);
  key(sweep, star.id, 'rotation', 0, 0);
  key(sweep, star.id, 'rotation', 60, 144);
  key(sweep, star.id, 'scaleX', 0, 1);
  key(sweep, star.id, 'scaleX', 60, 1.5);
  key(sweep, hole.id, 'scaleX', 0, 1);
  key(sweep, hole.id, 'scaleX', 60, 1.8);
  artboard.animations.push(sweep);
  return {
    name: 'clip-invertido',
    description: 'Recorte por fuera (Invert): un grupo recortado por una estrella oculta invertida y por una banda girada a la vez (se intersecan), con la estrella girando, estirándose y moviéndose; y un círculo con un agujero visible que se ensancha. El .riv lo lleva con una Shape auxiliar (trazado más rectángulo enorme) y Even-Odd',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Mover', seconds: SECONDS }],
    pixelFraction: EDGE_FRACTION,
  };
}

function invertidoHuesos(): Scene {
  const document = boneRigExample();
  const artboard = document.artboards[0];
  const ribbon = artboard.children.find((node) => node.name === BONE_RIG.shape);
  if (ribbon?.type !== 'shape') throw new Error('La cinta del ejemplo no existe');
  const paint = shape('Mancha', { kind: 'rectangle', width: 420, height: 160, cornerRadius: 0 }, { x: 200, y: 170 }, { fill: solid(0.2, 0.7, 0.6), stroke: null });
  paint.clips = [clip(ribbon, { invert: true })];
  artboard.children.push(paint);
  return {
    name: 'clip-invertido-huesos',
    description: 'La cinta enlazada a huesos recorta por fuera una mancha: la Shape auxiliar lleva el mismo Bind y su rectángulo enorme sigue al primer hueso',
    document,
    probes: [{ kind: 'animation', animation: BONE_RIG.animation, seconds: [0, 0.25, 0.5, 0.7, 0.9] }],
    pixelFraction: EDGE_FRACTION,
  };
}

/**
 * El Trim Path de la forma que recorta cuenta (medido en 2.45.0: el TrimPath cuelga del Fill y el recorte usa el trazado
 * ya recortado) de cada Fill, también apagado (F85 fase C; antes un Fill apagado no escribía su TrimPath y recortaba entera).
 */
function trim(name: string, description: string, options: { invert: boolean; fill: boolean }): Scene {
  const artboard = board(name, 400, 300);
  const slab = shape('Losa', { kind: 'rectangle', width: 340, height: 220, cornerRadius: 0 }, { x: 200, y: 150 }, { fill: solid(0.2, 0.55, 0.85), stroke: null });
  const disc = shape('Disco', { kind: 'ellipse', width: 160, height: 160 }, { x: 200, y: 150 }, { fill: options.fill ? solid(0.9, 0.3, 0.2) : null, stroke: { paint: solid(0, 0, 0), width: 6, cap: 'butt', join: 'miter' }, trim: { start: 0.1, end: 0.6, offset: 0.05 } });
  disc.visible = false;
  slab.clips = [clip(disc, { invert: options.invert })];
  artboard.children.push(slab, disc);
  const sweep = animation('Recortar', { durationFrames: 60, loop: 'loop' });
  key(sweep, disc.id, 'trimEnd', 0, 0.3);
  key(sweep, disc.id, 'trimEnd', 60, 0.95);
  key(sweep, disc.id, 'trimOffset', 0, 0.05);
  key(sweep, disc.id, 'trimOffset', 60, 0.45);
  artboard.animations.push(sweep);
  return {
    name: 'clip-' + name.toLowerCase(),
    description,
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Recortar', seconds: SECONDS }],
    pixelFraction: EDGE_FRACTION,
  };
}

function trims(): Scene[] {
  return [
    trim('Trim', 'Una losa recortada por un disco oculto con Fill, Stroke y Trim Path (start 0,1, end 0,6, offset 0,05) cuyo end y offset se animan: el recorte usa el trazado recortado', { invert: false, fill: true }),
    trim('Trim-invertido', 'Lo mismo con Invert: la copia de la fuente lleva su Trim Path y el rectángulo enorme va aparte para que el Trim no lo recorte', { invert: true, fill: true }),
    trim('Trim-sin-relleno', 'El disco con el Fill apagado (y trazo) con el mismo Trim Path animado: el Fill apagado sigue recortando con su Trim, como en el runtime', { invert: false, fill: false }),
  ];
}

function apagado(): Scene {
  const artboard = board('Apagado', 400, 300);
  const slab = shape('Losa', { kind: 'rectangle', width: 300, height: 180, cornerRadius: 0 }, { x: 200, y: 150 }, { fill: solid(0.2, 0.45, 0.9), stroke: null });
  const hole = shape('Disco', { kind: 'ellipse', width: 100, height: 100 }, { x: 200, y: 150 }, { fill: solid(1, 0.2, 0.2, 0.3), stroke: null });
  hole.visible = false;
  slab.clips = [clip(hole, { enabled: false })];
  artboard.children.push(slab, hole);
  artboard.animations.push(pose('Quieta', hole.id, 'x', 200));
  return {
    name: 'clip-apagado',
    description: 'Un recorte apagado (ClippingShape.isVisible = false): la losa se ve entera',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Quieta', seconds: [0] }],
  };
}

function huesos(): Scene {
  const document = boneRigExample();
  const artboard = document.artboards[0];
  const ribbon = artboard.children.find((node) => node.name === BONE_RIG.shape);
  if (ribbon?.type !== 'shape') throw new Error('La cinta del ejemplo no existe');
  const paint = shape('Mancha', { kind: 'rectangle', width: 420, height: 120, cornerRadius: 0 }, { x: 200, y: 150, rotation: 8 }, { fill: solid(0.2, 0.7, 0.6), stroke: null });
  paint.clips = [clip(ribbon)];
  artboard.children.push(paint);
  return {
    name: 'clip-huesos',
    description: 'La cinta enlazada a tres huesos (F61) recorta una mancha que se pinta encima: el recorte sigue el trazado deformado por los huesos, no el de diseño',
    document,
    probes: [{ kind: 'animation', animation: BONE_RIG.animation, seconds: [0, 0.25, 0.5, 0.7, 0.9] }],
    pixelFraction: EDGE_FRACTION,
  };
}

/** Un rectángulo recortado por una elipse con un listener: solo responde donde el recorte lo deja ver. */
function listener(): Scene {
  const artboard = board('Hit', 400, 300);
  const slab = shape('Losa', { kind: 'rectangle', width: 300, height: 160, cornerRadius: 0 }, { x: 200, y: 150 }, { fill: solid(0.2, 0.45, 0.9), stroke: null });
  const hole = shape('Disco', { kind: 'ellipse', width: 120, height: 120 }, { x: 140, y: 150 }, { fill: null, stroke: null });
  hole.visible = false;
  slab.clips = [clip(hole)];
  const marker = shape('Marca', { kind: 'ellipse', width: 24, height: 24 }, { x: 40, y: 40 }, { fill: solid(0.9, 0.3, 0.2), stroke: null });
  artboard.children.push(slab, hole, marker);
  artboard.animations.push(pose('Reposo', marker.id, 'x', 40), pose('Encima', marker.id, 'x', 360));
  const machine = createStateMachine('Hit');
  const over = addInput(machine, 'boolean', 'encima');
  const layer = layerOf(machine);
  const idle = stateOf(layer, artboard.animations[0]);
  const on = stateOf(layer, artboard.animations[1]);
  link(layer, 'entry', idle);
  link(layer, idle, on, { conditions: [when(over)] });
  link(layer, on, idle, { conditions: [when(over, '==', false)] });
  listen(machine, 'Losa enter', slab, 'pointerEnter', { inputId: over.id, type: 'setBoolean', value: true });
  listen(machine, 'Losa exit', slab, 'pointerExit', { inputId: over.id, type: 'setBoolean', value: false });
  artboard.stateMachines.push(machine);
  const steps: Step[] = [
    advance(0),
    // Dentro de la losa pero fuera del disco que la recorta (el disco va de x 80 a 200).
    move(300, 150),
    advance(0.05),
    // Dentro del disco.
    move(140, 150),
    advance(0.05),
    // Fuera del disco otra vez, sin salir de la losa: si el recorte contara, saldría.
    move(300, 150),
    advance(0.05),
    move(140, 150),
    advance(0.05),
    move(160, 220),
    advance(0.05),
  ];
  return {
    name: 'clip-listener',
    description: 'Un listener Pointer Enter / Exit sobre una losa recortada por un disco oculto: se mide en el runtime si el puntero fuera del recorte (pero dentro de la losa) cuenta como acierto',
    document: documentOf(artboard),
    probes: [{ kind: 'machine', machine: 'Hit', label: 'puntero', steps, states: true }],
  };
}

export function scenesClip(): Scene[] {
  return [basico(), visible(), jerarquia(), varios(), invertido(), invertidoHuesos(), ...trims(), apagado(), huesos(), listener()];
}
