// Escenas de la fase R1: geometría, pintura, Trim Path, jerarquía y pistas.
import { createGroup } from '../../src/model/factory';
import type { BezierPath, GradientStop } from '../../src/model/types';
import { animation, BACK_OUT, board, documentOf, EASE_IN_OUT, HOLD, key, LINEAR, shape, solid, type Scene } from './scene';

const INK = solid(0.1, 0.12, 0.2);
const stroke = (width: number, cap: 'butt' | 'round' | 'square' = 'butt', join: 'miter' | 'round' | 'bevel' = 'miter', paint = INK) => ({ paint, width, cap, join });

const straight = (points: [number, number][], closed: boolean): BezierPath => ({
  vertices: points,
  inTangents: points.map(() => [0, 0]),
  outTangents: points.map(() => [0, 0]),
  closed,
});

function formas(): Scene {
  const artboard = board('Formas');
  const rect = shape('Rect', { kind: 'rectangle', width: 80, height: 50, cornerRadius: 14 }, { x: 70, y: 60 }, { fill: solid(0.2, 0.4, 0.95), stroke: stroke(6, 'butt', 'round') });
  const ellipse = shape('Ellipse', { kind: 'ellipse', width: 90, height: 50 }, { x: 200, y: 60 }, { fill: solid(1, 0.6, 0.1), stroke: stroke(4) });
  const hexagon = shape('Hexagon', { kind: 'polygon', points: 6, radius: 36 }, { x: 320, y: 60 }, { fill: solid(0.2, 0.7, 0.4), stroke: stroke(5, 'butt', 'miter') });
  const star = shape('Star', { kind: 'star', points: 5, outerRadius: 40, innerRadius: 18 }, { x: 70, y: 170 }, { fill: solid(0.6, 0.3, 0.8), stroke: stroke(4, 'butt', 'bevel') });
  const pentagon = shape('Pentagon', { kind: 'polygon', points: 5, radius: 34 }, { x: 200, y: 170 }, { fill: null, stroke: stroke(6, 'butt', 'round') });
  const offset = shape('RectOrigin', { kind: 'rectangle', width: 70, height: 40, cornerRadius: 0 }, { x: 320, y: 170, originX: 25, originY: 10, rotation: 20, scaleX: 1.3 }, { fill: solid(0.9, 0.2, 0.3, 0.8), stroke: null });
  const pill = shape('Pill', { kind: 'rectangle', width: 120, height: 40, cornerRadius: 100 }, { x: 110, y: 250 }, { fill: solid(0.1, 0.5, 0.6), stroke: null });
  const star8 = shape('Star8', { kind: 'star', points: 8, outerRadius: 30, innerRadius: 22 }, { x: 260, y: 250 }, { fill: solid(0.95, 0.8, 0.1), stroke: stroke(2, 'round', 'round') });
  artboard.children.push(rect, ellipse, hexagon, star, pentagon, offset, pill, star8);

  const move = animation('Mover', { durationFrames: 60, loop: 'loop' });
  key(move, rect.id, 'x', 0, 70, EASE_IN_OUT);
  key(move, rect.id, 'x', 30, 120, BACK_OUT);
  key(move, rect.id, 'x', 60, 70);
  key(move, ellipse.id, 'y', 0, 60, HOLD);
  key(move, ellipse.id, 'y', 30, 110, LINEAR);
  key(move, ellipse.id, 'y', 60, 60);
  key(move, hexagon.id, 'rotation', 0, 0);
  key(move, hexagon.id, 'rotation', 60, 180);
  key(move, star.id, 'scaleX', 0, 1, EASE_IN_OUT);
  key(move, star.id, 'scaleX', 60, 1.6);
  key(move, star.id, 'scaleY', 0, 1);
  key(move, star.id, 'scaleY', 60, 0.5);
  key(move, offset.id, 'opacity', 0, 1);
  key(move, offset.id, 'opacity', 60, 0.2);
  key(move, offset.id, 'rotation', 0, 20);
  key(move, offset.id, 'rotation', 60, -50);
  key(move, pentagon.id, 'strokeColor', 0, [0.1, 0.12, 0.2, 1]);
  key(move, pentagon.id, 'strokeColor', 60, [0.9, 0.1, 0.1, 1]);
  key(move, rect.id, 'fillColor', 0, [0.2, 0.4, 0.95, 1]);
  key(move, rect.id, 'fillColor', 60, [0.95, 0.85, 0.1, 0.4]);
  artboard.animations.push(move);
  return {
    name: 'formas',
    description: 'Rectángulo con radio, elipse, polígonos, estrellas, origen y trazos (cap/join); pistas de x, y, escala, giro, opacidad y colores con Hold/Linear/Cubic',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Mover', seconds: [0, 0.2, 0.5, 0.75, 1, 1.3] }],
  };
}

function pluma(): Scene {
  const artboard = board('Pluma');
  const heart: BezierPath = {
    vertices: [[0, 20], [-35, -10], [0, -25], [35, -10]],
    inTangents: [[18, 10], [0, 25], [-18, 0], [0, 25]],
    outTangents: [[-18, 10], [0, -25], [18, 0], [0, 25]],
    closed: true,
  };
  heart.inTangents = [[20, 16], [-4, 20], [-20, 0], [4, 20]];
  heart.outTangents = [[-20, 16], [4, -20], [20, 0], [-4, -20]];
  const curve: BezierPath = {
    vertices: [[-60, 30], [-20, -30], [20, 30], [60, -30]],
    inTangents: [[0, 0], [-20, 0], [-20, 0], [-20, 0]],
    outTangents: [[20, 0], [20, 0], [20, 0], [0, 0]],
    closed: false,
  };
  const hole = [straight([[-40, -40], [40, -40], [40, 40], [-40, 40]], true), straight([[-20, -20], [-20, 20], [20, 20], [20, -20]], true)];
  const mixed: BezierPath = {
    vertices: [[-50, 30], [-30, -30], [10, -30], [50, 30]],
    inTangents: [[0, 0], [0, 0], [-15, 0], [0, 0]],
    outTangents: [[0, 0], [0, 0], [15, 0], [0, 0]],
    closed: true,
  };
  const nodes = [
    shape('Corazon', { kind: 'path', paths: [heart] }, { x: 80, y: 70 }, { fill: solid(0.9, 0.2, 0.3), stroke: stroke(5, 'round', 'round') }),
    shape('Curva', { kind: 'path', paths: [curve] }, { x: 250, y: 70 }, { fill: solid(0.3, 0.7, 0.9, 0.5), stroke: stroke(8, 'round', 'round') }),
    shape('Zigzag', { kind: 'path', paths: [straight([[-60, 20], [-30, -20], [0, 20], [30, -20], [60, 20]], false)] }, { x: 90, y: 180 }, { fill: null, stroke: stroke(10, 'square', 'miter') }),
    shape('Hueco', { kind: 'path', paths: hole }, { x: 230, y: 190 }, { fill: solid(0.2, 0.6, 0.3), stroke: stroke(3, 'butt', 'miter') }),
    shape('Mixto', { kind: 'path', paths: [mixed] }, { x: 340, y: 230, scaleX: 0.7, scaleY: 0.7, originX: 10, originY: 5 }, { fill: solid(0.8, 0.5, 0.1), stroke: stroke(4, 'butt', 'bevel') }),
  ];
  artboard.children.push(...nodes);
  const move = animation('Girar', { durationFrames: 60 });
  key(move, nodes[0].id, 'rotation', 0, 0, EASE_IN_OUT);
  key(move, nodes[0].id, 'rotation', 60, 90);
  key(move, nodes[3].id, 'scaleX', 0, 1);
  key(move, nodes[3].id, 'scaleX', 60, 0.5);
  artboard.animations.push(move);
  return {
    name: 'pluma',
    description: 'Trazados de la pluma: cerrado con cúbicas, abierto relleno y con trazo, polilínea recta con square cap, dos subtrazados con hueco, vértices rectos y cúbicos mezclados con origen',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Girar', seconds: [0, 0.5, 1] }],
  };
}

function pintura(): Scene {
  const artboard = board('Pintura');
  const stops: GradientStop[] = [
    { offset: 0, color: [1, 0.2, 0.2, 1] },
    { offset: 0.5, color: [1, 0.9, 0.2, 0.5] },
    { offset: 1, color: [0.2, 0.3, 1, 1] },
  ];
  const linear = shape('Lineal', { kind: 'rectangle', width: 140, height: 70, cornerRadius: 10 }, { x: 90, y: 60 }, { fill: { kind: 'linear', start: [-60, -30], end: [60, 30], stops }, stroke: null });
  const radial = shape(
    'Radial',
    { kind: 'ellipse', width: 100, height: 100 },
    { x: 260, y: 70 },
    { fill: { kind: 'radial', center: [10, -10], radius: 60, stops: [{ offset: 0, color: [1, 1, 1, 1] }, { offset: 1, color: [0.1, 0.4, 0.8, 1] }] }, stroke: stroke(8, 'butt', 'miter', { kind: 'radial', center: [0, 0], radius: 50, stops: [{ offset: 0, color: [1, 0, 0.5, 1] }, { offset: 1, color: [0, 0.8, 0.4, 1] }] }) },
  );
  const origin = shape('Origen', { kind: 'rectangle', width: 100, height: 60, cornerRadius: 0 }, { x: 90, y: 190, originX: 30, originY: -20 }, { fill: { kind: 'linear', start: [-50, 0], end: [50, 0], stops: [{ offset: 0, color: [0, 0, 0, 1] }, { offset: 1, color: [1, 1, 1, 1] }] }, stroke: null });
  const anim = shape('Animada', { kind: 'ellipse', width: 90, height: 60 }, { x: 250, y: 200 }, { fill: solid(0.2, 0.8, 0.5), stroke: stroke(6, 'butt', 'miter', solid(0, 0, 0)) });
  const gradientTracked = shape('DegradadoAnimado', { kind: 'rectangle', width: 60, height: 30, cornerRadius: 0 }, { x: 350, y: 260 }, { fill: { kind: 'linear', start: [-30, 0], end: [30, 0], stops }, stroke: null });
  const hairline = shape('SinGrosor', { kind: 'rectangle', width: 40, height: 40, cornerRadius: 0 }, { x: 40, y: 270 }, { fill: solid(0.5, 0.5, 0.5), stroke: stroke(0) });
  artboard.children.push(linear, radial, origin, anim, gradientTracked, hairline);
  const pulse = animation('Pulso', { durationFrames: 60 });
  key(pulse, anim.id, 'fillColor', 0, [0.2, 0.8, 0.5, 1], EASE_IN_OUT);
  key(pulse, anim.id, 'fillColor', 60, [0.9, 0.2, 0.7, 0.6]);
  key(pulse, anim.id, 'strokeColor', 0, [0, 0, 0, 1], HOLD);
  key(pulse, anim.id, 'strokeColor', 30, [1, 1, 1, 1]);
  key(pulse, anim.id, 'opacity', 0, 1);
  key(pulse, anim.id, 'opacity', 60, 0.5);
  key(pulse, gradientTracked.id, 'fillColor', 0, [1, 0, 0, 1]);
  artboard.animations.push(pulse);
  return {
    name: 'pintura',
    description: 'Degradados lineal y radial en relleno y trazo (con alfa y origen desplazado), color y opacidad animados, trazo sin grosor',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Pulso', seconds: [0, 0.25, 0.5, 0.9, 1] }],
    warnings: ['Pintura: Pulso: la pista Fill · Color no se exporta: el nodo no tiene un color sólido ni un Trim Path al que aplicarla'],
  };
}

function trim(): Scene {
  const artboard = board('Trim');
  const ring = shape('Anillo', { kind: 'ellipse', width: 90, height: 90 }, { x: 80, y: 70 }, { fill: null, stroke: stroke(10, 'round'), trim: { start: 0.1, end: 0.6, offset: 0.15 } });
  const wrap = shape('Vuelta', { kind: 'ellipse', width: 90, height: 60 }, { x: 220, y: 70 }, { fill: null, stroke: stroke(8, 'butt'), trim: { start: 0.2, end: 0.8, offset: 0.5 } });
  const three = [
    straight([[-60, -20], [-20, -20]], false),
    straight([[-10, 0], [30, 0], [30, 30]], false),
    straight([[40, -30], [60, -30], [60, 10], [40, 10]], true),
  ];
  const sequential = shape('Secuencial', { kind: 'path', paths: three }, { x: 90, y: 190 }, { fill: null, stroke: stroke(6, 'round', 'round'), trim: { start: 0.1, end: 0.75, offset: 0, mode: 'sequential' } });
  const synced = shape('Sincronizado', { kind: 'path', paths: three }, { x: 260, y: 190 }, { fill: null, stroke: stroke(6, 'round', 'round'), trim: { start: 0.1, end: 0.75, offset: 0, mode: 'synced' } });
  const animated = shape('Animado', { kind: 'ellipse', width: 70, height: 70 }, { x: 350, y: 260 }, { fill: solid(0.3, 0.7, 0.4, 0.5), stroke: stroke(5, 'round') });
  artboard.children.push(ring, wrap, sequential, synced, animated);
  const draw = animation('Dibujar', { durationFrames: 60 });
  key(draw, animated.id, 'trimEnd', 0, 0, EASE_IN_OUT);
  key(draw, animated.id, 'trimEnd', 60, 1);
  key(draw, animated.id, 'trimStart', 0, 0);
  key(draw, animated.id, 'trimStart', 60, 0.3);
  key(draw, animated.id, 'trimOffset', 0, 0);
  key(draw, animated.id, 'trimOffset', 60, 0.5);
  key(draw, ring.id, 'trimOffset', 0, 0.15);
  key(draw, ring.id, 'trimOffset', 60, 0.75);
  key(draw, sequential.id, 'trimEnd', 0, 0.2);
  key(draw, sequential.id, 'trimEnd', 60, 1);
  artboard.animations.push(draw);
  return {
    name: 'trim',
    description: 'Trim Path sobre elipses y sobre tres subtrazados (sequential y synced), con vuelta del offset y start, end y offset animados (también sobre un relleno)',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Dibujar', seconds: [0, 0.3, 0.6, 1] }],
  };
}

function jerarquia(): Scene {
  const artboard = board('Jerarquia');
  const a = shape('A', { kind: 'rectangle', width: 60, height: 30, cornerRadius: 4 }, { x: 10, y: 10, originX: 5, originY: 5 }, { fill: solid(0.9, 0.3, 0.2), stroke: stroke(3) });
  const b = shape('B', { kind: 'ellipse', width: 50, height: 50 }, { x: 0, y: 0, opacity: 0.5 }, { fill: solid(0.2, 0.5, 0.9), stroke: null });
  const c = shape('C', { kind: 'star', points: 5, outerRadius: 22, innerRadius: 10 }, { x: 40, y: 30, rotation: 15 }, { fill: solid(0.1, 0.7, 0.3), stroke: null });
  const inner = createGroup([b, c], { x: 40, y: 10, rotation: -30, scaleX: 0.8, scaleY: 1.1, originX: 10, originY: -5 }, 'Interior');
  const outer = createGroup([a, inner], { x: 120, y: 90, rotation: 15, scaleX: 1.2, scaleY: 1.2, opacity: 0.7, originX: 30, originY: 20 }, 'Exterior');
  const under = shape('Debajo', { kind: 'rectangle', width: 90, height: 50, cornerRadius: 0 }, { x: 300, y: 80 }, { fill: solid(0.2, 0.2, 0.2), stroke: null });
  const over = shape('Encima', { kind: 'ellipse', width: 70, height: 70 }, { x: 320, y: 90 }, { fill: solid(1, 0.8, 0, 0.9), stroke: null });
  const hidden = shape('Oculta', { kind: 'rectangle', width: 80, height: 40, cornerRadius: 0 }, { x: 80, y: 230 }, { fill: solid(1, 0, 0), stroke: null });
  hidden.visible = false;
  const hiddenChild = shape('HijaOculta', { kind: 'ellipse', width: 60, height: 60 }, { x: 0, y: 0 }, { fill: solid(1, 0, 0), stroke: null });
  const hiddenGroup = createGroup([hiddenChild], { x: 220, y: 230 }, 'GrupoOculto');
  hiddenGroup.visible = false;
  const visibleChild = shape('Visible', { kind: 'rectangle', width: 40, height: 40, cornerRadius: 0 }, { x: 330, y: 240 }, { fill: solid(0.4, 0.4, 0.9), stroke: null });
  artboard.children.push(under, over, outer, hidden, hiddenGroup, visibleChild);
  const spin = animation('Girar', { durationFrames: 60 });
  key(spin, outer.id, 'rotation', 0, 15);
  key(spin, outer.id, 'rotation', 60, 75);
  key(spin, outer.id, 'opacity', 0, 0.7);
  key(spin, outer.id, 'opacity', 60, 1);
  key(spin, inner.id, 'scaleX', 0, 0.8, EASE_IN_OUT);
  key(spin, inner.id, 'scaleX', 60, 1.4);
  key(spin, c.id, 'rotation', 0, 15);
  key(spin, c.id, 'rotation', 60, 195);
  artboard.animations.push(spin);
  return {
    name: 'jerarquia',
    description: 'Grupos anidados con origen, giro, escala y opacidad acumulada; orden de pintado; forma y grupo ocultos',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Girar', seconds: [0, 0.4, 1] }],
  };
}

function esquinas(): Scene {
  const artboard = board('Esquinas', 400, 300);
  // El icono de play: un triángulo con las esquinas redondeadas, apuntando a la derecha.
  const play = shape('Play', { kind: 'polygon', points: 3, radius: 40, cornerRadius: 8 }, { x: 60, y: 60, rotation: 90 }, { fill: solid(0.15, 0.2, 0.9), stroke: null });
  const big = shape('NoCabe', { kind: 'polygon', points: 3, radius: 40, cornerRadius: 60 }, { x: 160, y: 60 }, { fill: solid(0.9, 0.4, 0.1), stroke: stroke(3) });
  const hex = shape('Hexagono', { kind: 'polygon', points: 6, radius: 36, cornerRadius: 10 }, { x: 260, y: 60 }, { fill: solid(0.1, 0.7, 0.4), stroke: null });
  const star = shape('Estrella', { kind: 'star', points: 5, outerRadius: 46, innerRadius: 20, cornerRadius: 6 }, { x: 360, y: 60 }, { fill: solid(0.9, 0.7, 0.1), stroke: stroke(2, 'round', 'round') });
  const mixed = shape(
    'Mixto',
    { kind: 'path', paths: [{ vertices: [[-50, -30], [10, -40], [50, 0], [20, 40], [-40, 30]], inTangents: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]], outTangents: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]], closed: true, radii: [0, 20, 6, 30, 0] }] },
    { x: 80, y: 170 },
    { fill: solid(0.6, 0.2, 0.7), stroke: stroke(3, 'butt', 'round') },
  );
  const curved = shape(
    'ConCurva',
    { kind: 'path', paths: [{ vertices: [[-50, 30], [-20, -30], [20, -30], [50, 30]], inTangents: [[0, 0], [0, 0], [-25, 0], [0, 0]], outTangents: [[0, 0], [0, 0], [25, 0], [0, 0]], closed: true, radii: [12, 15, 40, 12] }] },
    { x: 200, y: 170 },
    { fill: solid(0.2, 0.6, 0.8), stroke: null },
  );
  const open = shape(
    'Abierto',
    { kind: 'path', paths: [{ vertices: [[-50, 20], [-20, -30], [20, 30], [50, -20]], inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]], outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]], closed: false, radii: [20, 15, 15, 20] }] },
    { x: 320, y: 170 },
    { fill: null, stroke: stroke(6, 'round', 'round') },
  );
  const origin = shape('Origen', { kind: 'polygon', points: 4, radius: 30, cornerRadius: 12 }, { x: 80, y: 250, originX: 15, originY: -10, rotation: 20 }, { fill: solid(0.8, 0.2, 0.3, 0.8), stroke: stroke(2) });
  artboard.children.push(play, big, hex, star, mixed, curved, open, origin);
  const spin = animation('Girar', { durationFrames: 60 });
  key(spin, play.id, 'rotation', 0, 90, EASE_IN_OUT);
  key(spin, play.id, 'rotation', 60, 210);
  key(spin, star.id, 'scaleX', 0, 1);
  key(spin, star.id, 'scaleX', 60, 1.5);
  key(spin, mixed.id, 'rotation', 0, 0);
  key(spin, mixed.id, 'rotation', 60, 45);
  key(spin, origin.id, 'rotation', 0, 20);
  key(spin, origin.id, 'rotation', 60, 110);
  artboard.animations.push(spin);
  return {
    name: 'esquinas',
    description: 'Esquinas redondeadas con el radio nativo de Rive: el triángulo del icono de play, un radio que no cabe, hexágono, estrella, trazado con radios mixtos, vértices curvos vecinos, trazado abierto (los extremos no se redondean) y origen con giro',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Girar', seconds: [0, 0.4, 1] }],
  };
}

export const scenesR1 = (): Scene[] => [formas(), pluma(), pintura(), trim(), jerarquia(), esquinas()];

