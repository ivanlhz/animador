// Escenas del render por pintura (F85 fase C) contra el runtime oficial: varias pinturas en una forma, un Trim distinto
// en cada Stroke y la unión de los Fill (también apagados) como recorte. Solo lo que el exportador de la fase C ya
// escribe (un Fill o Stroke por pintura con su primer Trim); el Dash y Apply transform apagado se miden contra el spike
// en scripts/check-pinturas-render.mjs, porque el .riv de esos efectos llega con la fase E.
import { createShape } from '../../src/model/factory';
import { addEffect, createFillPaint, createStrokePaint, createTrimEffect } from '../../src/model/paints';
import type { Clip, FillPaint, Geometry, Rgba, ShapeNode, StrokePaint, Transform } from '../../src/model/types';
import { animation, board, documentOf, key, type Scene } from './scene';

const RED: Rgba = [0.88, 0.13, 0.13, 1];
const BLUE: Rgba = [0.13, 0.25, 0.88, 1];
const ORANGE: Rgba = [0.88, 0.5, 0.13, 1];
const PURPLE: Rgba = [0.5, 0.13, 0.75, 1];
const YELLOW: Rgba = [0.88, 0.82, 0.13, 1];
const GREEN: Rgba = [0.13, 0.63, 0.25, 1];
const TEAL: Rgba = [0.13, 0.69, 0.69, 1];
const BLACK: Rgba = [0, 0, 0, 1];

const fill = (color: Rgba, enabled = true, trim?: [number, number, number?]): FillPaint => {
  const paint = createFillPaint(color, enabled);
  if (trim) addEffect(paint, createTrimEffect({ start: trim[0], end: trim[1], offset: trim[2] ?? 0, mode: 'sequential' }));
  return paint;
};
const stroke = (color: Rgba, width: number, trim?: [number, number, number?]): StrokePaint => {
  const paint = { ...createStrokePaint(color, width), cap: 'butt' as const, join: 'miter' as const };
  if (trim) addEffect(paint, createTrimEffect({ start: trim[0], end: trim[1], offset: trim[2] ?? 0, mode: 'sequential' }));
  return paint;
};

function paintedShape(name: string, geometry: Geometry, transform: Partial<Transform>, paints: (FillPaint | StrokePaint)[]): ShapeNode {
  const node = createShape(geometry, transform, name);
  node.paints = paints;
  return node;
}

const rect = (width: number, height: number): Geometry => ({ kind: 'rectangle', width, height, cornerRadius: 0 });

/** Sin animación el runtime no avanza ninguna pose: una pista constante basta para medir el instante 0. */
function fixed(name: string, description: string, artboard: ReturnType<typeof board>, extra: Partial<Scene> = {}): Scene {
  const anim = animation('Fija', { durationFrames: 1 });
  for (const node of artboard.children) key(anim, node.id, 'x', 0, node.transform.x);
  artboard.animations.push(anim);
  return { name, description, document: documentOf(artboard), probes: [{ kind: 'animation', animation: 'Fija', seconds: [0] }], ...extra };
}

function ordenYGrosores(): Scene {
  const artboard = board('Orden', 400, 300);
  const pen: Geometry = {
    kind: 'path',
    paths: [{ vertices: [[-110, 30], [0, -50], [110, 30]], inTangents: [[0, 0], [-50, 0], [-40, -40]], outTangents: [[40, -40], [50, 0], [0, 0]], closed: false }],
  };
  artboard.children.push(
    paintedShape('Pluma', pen, { x: 130, y: 90 }, [stroke(ORANGE, 48), stroke(PURPLE, 36)]),
    paintedShape('Pluma invertida', pen, { x: 130, y: 220 }, [stroke(PURPLE, 36), stroke(ORANGE, 48)]),
    paintedShape('Intercalado', rect(70, 50), { x: 310, y: 70 }, [stroke(ORANGE, 40), fill(GREEN), stroke(PURPLE, 24)]),
    paintedShape('Relleno detras', rect(70, 50), { x: 310, y: 160 }, [fill(YELLOW), stroke(BLACK, 30)]),
    paintedShape('Relleno delante', rect(70, 50), { x: 310, y: 250 }, [stroke(BLACK, 30), fill(YELLOW)]),
  );
  return fixed('pinturas-orden-y-grosores', 'Dos Stroke de 48 y 36 sobre un trazado de pluma y las mezclas de Fill y Stroke en los dos órdenes: la última pintura queda delante', artboard);
}

function trimPorStroke(): Scene {
  const artboard = board('TrimStroke', 400, 300);
  const cases: [string, [number, number, number?] | undefined, [number, number, number?] | undefined][] = [
    ['A 0-0.5, B 0-0.25', [0, 0.5], [0, 0.25]],
    ['A 0-0.5, B sin trim', [0, 0.5], undefined],
    ['A sin trim, B 0.5-1', undefined, [0.5, 1]],
    ['A 0-0.5, B 0-0.5 offset 0.25', [0, 0.5], [0, 0.5, 0.25]],
  ];
  cases.forEach(([name, a, b], index) => {
    artboard.children.push(
      paintedShape(`Trim ${name}`, rect(100, 70), { x: 100 + (index % 2) * 190, y: 80 + Math.floor(index / 2) * 130 }, [stroke(RED, 14, a), stroke(BLUE, 5, b)]),
    );
  });
  // Un Fill y un Stroke con Trim distinto en la misma forma: cada uno con el suyo.
  artboard.children.push(paintedShape('Fill y Stroke', rect(60, 40), { x: 340, y: 150 }, [fill(YELLOW, true, [0, 0.5]), stroke(BLACK, 6, [0, 0.25])]));
  return fixed('pinturas-trim-por-stroke', 'Dos Stroke con su propio Trim Path en la misma forma, y un Fill y un Stroke con Trim distinto: cada pintura se recorta con el suyo', artboard);
}

function recorteConVariosFill(): Scene {
  const artboard = board('RecorteFill', 400, 300);
  const clip = (source: ShapeNode): Clip => ({ id: `clip-${source.name}`, sourceId: source.id, invert: false });
  const cases: [string, (FillPaint | StrokePaint)[]][] = [
    ['F 0-0.5 + F 0.5-1', [fill(YELLOW, true, [0, 0.5]), fill(YELLOW, true, [0.5, 1])]],
    ['F 0-0.5 + F 0-0.4', [fill(YELLOW, true, [0, 0.5]), fill(YELLOW, true, [0, 0.4])]],
    ['F apagado 0-0.5 + F 0.5-1', [fill(YELLOW, false, [0, 0.5]), fill(YELLOW, true, [0.5, 1])]],
    ['F apagado 0-0.5', [fill(YELLOW, false, [0, 0.5])]],
    ['F 0-0.5 + S 0.5-1', [fill(YELLOW, true, [0, 0.5]), stroke(BLACK, 10, [0.5, 1])]],
    ['solo S 0-0.5', [stroke(BLACK, 10, [0, 0.5])]],
    ['sin pinturas', []],
    ['F 0.25-0.75', [fill(YELLOW, true, [0.25, 0.75])]],
  ];
  cases.forEach(([name, paints], index) => {
    const x = 70 + (index % 4) * 95;
    const y = 70 + Math.floor(index / 4) * 150;
    const source = paintedShape(`Fuente ${name}`, rect(70, 50), { x, y }, paints);
    source.visible = false;
    const target = paintedShape(`Recortada ${name}`, rect(90, 70), { x, y }, [fill(TEAL)]);
    target.clips = [clip(source)];
    artboard.children.push(target, source);
  });
  return fixed('pinturas-recorte-varios-fill', 'Una forma recortada por una fuente oculta con varios Fill: el recorte es la unión de sus Fill recortados, también los apagados; el Trim de un Stroke no cuenta y sin Fill es el trazado entero', artboard);
}

export function scenesPaintsRender(): Scene[] {
  return [ordenYGrosores(), trimPorStroke(), recorteConVariosFill()];
}
