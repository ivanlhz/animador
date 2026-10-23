import { describe, expect, it } from 'vitest';
import { collectColors, colorKey, replaceColor, scopeNodeIds, selectionOf, showsSelectedColors } from './artboardColors';
import { createAnimation, createArtboard, createBone, createGroup, createShape, createText } from './factory';
import { createStrokePaint } from './paints';
import type { Artboard, Rgba, ShapeNode } from './types';

import { colorProp, fillOf, strokeOf } from './testing/paintsTestkit';
const RED: Rgba = [1, 0, 0, 1];
const BLUE: Rgba = [0, 0, 1, 1];
const GREEN: Rgba = [0, 1, 0, 1];

function shape(name: string, fill: Rgba, stroke?: Rgba): ShapeNode {
  const node = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {}, name);
  fillOf(node).paint = { kind: 'solid', color: [...fill] as Rgba };
  if (stroke) node.paints.push(createStrokePaint([...stroke] as Rgba, 2, true));
  return node;
}

function board(...nodes: ShapeNode[]): Artboard {
  const artboard = createArtboard();
  artboard.background = [1, 1, 1, 1];
  artboard.children = nodes;
  return artboard;
}

function addKey(artboard: Artboard, node: ShapeNode, kind: 'fillColor' | 'strokeColor', frame: number, value: Rgba) {
  const property = colorProp(node, kind === 'fillColor' ? 'fill' : 'stroke');
  let animation = artboard.animations[0];
  if (!animation) {
    animation = createAnimation('A');
    artboard.animations.push(animation);
  }
  let track = animation.tracks.find((t) => t.nodeId === node.id && t.property === property);
  if (!track) {
    track = { nodeId: node.id, property, keyframes: [] };
    animation.tracks.push(track);
  }
  track.keyframes.push({ id: `k${frame}${kind}`, frame, value: [...value] as Rgba, interpolation: { type: 'linear' } });
}

describe('collectColors', () => {
  it('agrupa por color exacto y ordena de más a menos usos', () => {
    const groups = collectColors(board(shape('a', RED), shape('b', RED, BLUE), shape('c', BLUE)));
    // Rojo 2, azul 2 (stroke de b y fill de c) y fondo blanco 1.
    expect(groups.map((g) => g.uses.length)).toEqual([2, 2, 1]);
    expect(groups[0].color).toEqual(RED);
    expect(groups[1].color).toEqual(BLUE);
    expect(groups[2].color).toEqual([1, 1, 1, 1]);
  });

  it('el mismo RGB con alfa distinto son grupos distintos', () => {
    const groups = collectColors(board(shape('a', [1, 0, 0, 1], [1, 0, 0, 0.5])));
    expect(groups.filter((g) => g.color[0] === 1 && g.color[1] === 0)).toHaveLength(2);
  });

  it('recoge paradas de degradado, fondo y keys; ignora fill y stroke desactivados', () => {
    const a = shape('a', RED);
    fillOf(a).paint = {
      kind: 'linear',
      start: [0, 0],
      end: [1, 1],
      stops: [
        { offset: 0, color: [0, 1, 0, 1] },
        { offset: 1, color: BLUE },
      ],
    };
    const b = shape('b', RED);
    b.paints.push(createStrokePaint([0.3, 0.3, 0.3, 1], 2, false));
    const artboard = board(a, b);
    addKey(artboard, b, 'fillColor', 10, GREEN);
    const groups = collectColors(artboard);
    const green = groups.find((g) => g.key === colorKey(GREEN))!;
    expect(green.uses.map((u) => u.kind).sort()).toEqual(['key', 'stop']);
    expect(groups.some((g) => g.key === colorKey([0.3, 0.3, 0.3, 1]))).toBe(false);
    expect(groups.some((g) => g.uses.some((u) => u.kind === 'background'))).toBe(true);
  });

  it('entra en grupos anidados y sin fondo no cuenta el fondo', () => {
    const inner = shape('inner', RED);
    const artboard = board();
    artboard.children = [createGroup([inner])];
    artboard.backgroundEnabled = false;
    const groups = collectColors(artboard);
    expect(groups).toHaveLength(1);
    expect(groups[0].nodeIds).toEqual([inner.id]);
  });

  it('a igualdad de usos, el orden es el de primera aparición', () => {
    const groups = collectColors(board(shape('a', BLUE), shape('b', RED)));
    // El fondo se recoge antes que las formas.
    expect(groups.map((g) => g.color)).toEqual([[1, 1, 1, 1], BLUE, RED]);
  });
});

describe('replaceColor', () => {
  it('reemplaza todas las apariciones, también las keys, sin crear keys', () => {
    const a = shape('a', RED);
    const b = shape('b', BLUE, RED);
    const artboard = board(a, b);
    addKey(artboard, a, 'fillColor', 0, RED);
    addKey(artboard, a, 'fillColor', 20, BLUE);
    expect(replaceColor(artboard, RED, GREEN)).toBe(3);
    expect(fillOf(a).paint).toEqual({ kind: 'solid', color: GREEN });
    expect(strokeOf(b).paint).toEqual({ kind: 'solid', color: GREEN });
    expect(artboard.animations[0].tracks[0].keyframes.map((k) => k.value)).toEqual([GREEN, BLUE]);
    expect(artboard.animations[0].tracks.flatMap((t) => t.keyframes)).toHaveLength(2);
    expect(collectColors(artboard).some((g) => g.key === colorKey(RED))).toBe(false);
  });

  it('escribe el RGBA entero, alfa incluido, y el mismo RGB con otro alfa no se toca', () => {
    const a = shape('a', RED);
    const b = shape('b', [1, 0, 0, 0.5]);
    const artboard = board(a, b);
    expect(replaceColor(artboard, RED, [0, 1, 0, 0.2])).toBe(1);
    expect(fillOf(a).paint).toEqual({ kind: 'solid', color: [0, 1, 0, 0.2] });
    expect(fillOf(b).paint).toEqual({ kind: 'solid', color: [1, 0, 0, 0.5] });
  });

  it('cambiar solo el RGB que trae el selector (con su mismo alfa) deja el alfa como estaba', () => {
    const a = shape('a', [1, 0, 0, 0.5]);
    const artboard = board(a);
    replaceColor(artboard, [1, 0, 0, 0.5], [0, 1, 0, 0.5]);
    expect(fillOf(a).paint).toEqual({ kind: 'solid', color: [0, 1, 0, 0.5] });
  });

  it('recoge y reemplaza el Fill de un texto y de las formas colgadas de un hueso', () => {
    const label = createText('Hola');
    fillOf(label).paint = { kind: 'solid', color: [...RED] as Rgba };
    const child = shape('hijo', RED, RED);
    const bone = createBone(50);
    bone.children = [child];
    const artboard = board();
    artboard.children = [label, bone];
    artboard.backgroundEnabled = false;
    const [group] = collectColors(artboard);
    expect(group.uses).toHaveLength(3);
    expect(group.nodeIds).toEqual([label.id, child.id]);
    expect(replaceColor(artboard, RED, GREEN)).toBe(3);
    expect(fillOf(label).paint).toEqual({ kind: 'solid', color: GREEN });
    expect(strokeOf(child).paint).toEqual({ kind: 'solid', color: GREEN });
  });

  it('reemplaza paradas y fondo, y no toca otros colores', () => {
    const a = shape('a', BLUE);
    fillOf(a).paint = { kind: 'radial', center: [0, 0], radius: 5, stops: [{ offset: 0, color: [...RED] as Rgba }, { offset: 1, color: [...BLUE] as Rgba }] };
    const artboard = board(a);
    artboard.background = [...RED] as Rgba;
    expect(replaceColor(artboard, RED, GREEN)).toBe(2);
    expect(artboard.background).toEqual(GREEN);
    expect((fillOf(a).paint as { stops: { color: Rgba }[] }).stops.map((s) => s.color)).toEqual([GREEN, BLUE]);
  });

  it('los colores de las apariciones no se comparten entre sí', () => {
    const a = shape('a', RED);
    const b = shape('b', RED);
    const artboard = board(a, b);
    replaceColor(artboard, RED, GREEN);
    (fillOf(a).paint as { color: Rgba }).color[0] = 0.5;
    expect((fillOf(b).paint as { color: Rgba }).color).toEqual([0, 1, 0, 1]);
  });

  it('devuelve 0 si el color no está o es el mismo', () => {
    const artboard = board(shape('a', RED));
    expect(replaceColor(artboard, BLUE, GREEN)).toBe(0);
    expect(replaceColor(artboard, RED, RED)).toBe(0);
  });
});

describe('selectionOf', () => {
  it('devuelve las formas que usan el color, sin repetir', () => {
    const a = shape('a', RED, RED);
    const artboard = board(a, shape('b', BLUE));
    const red = collectColors(artboard).find((g) => g.key === colorKey(RED))!;
    expect(selectionOf(red)).toEqual({ nodeIds: [a.id], artboard: false });
  });

  it('un color solo del fondo selecciona el artboard', () => {
    const artboard = board(shape('a', RED));
    const white = collectColors(artboard).find((g) => g.key === colorKey([1, 1, 1, 1]))!;
    expect(selectionOf(white)).toEqual({ nodeIds: [], artboard: true });
  });
});

describe('ámbito de la selección (F84)', () => {
  // Grupo con a (rojo) y b (azul, stroke verde); fuera del grupo c (rojo) y d (azul).
  function scene() {
    const a = shape('a', RED);
    const b = shape('b', BLUE, GREEN);
    const group = createGroup([a, b]);
    const c = shape('c', RED);
    const d = shape('d', BLUE);
    const artboard = board();
    artboard.children = [group, c, d];
    return { artboard, group, a, b, c, d };
  }

  it('scopeNodeIds incluye los seleccionados y todos sus descendientes', () => {
    const { artboard, group, a, b, c } = scene();
    expect([...scopeNodeIds(artboard, [group.id])].sort()).toEqual([group.id, a.id, b.id].sort());
    expect([...scopeNodeIds(artboard, [a.id, c.id])].sort()).toEqual([a.id, c.id].sort());
  });

  it('con un grupo solo lista sus colores y el fondo no entra', () => {
    const { artboard, group } = scene();
    const groups = collectColors(artboard, [group.id]);
    expect(groups.map((g) => g.color).sort()).toEqual([BLUE, GREEN, RED].sort());
    expect(groups.every((g) => g.uses.length === 1)).toBe(true);
    expect(groups.some((g) => g.uses.some((u) => u.kind === 'background'))).toBe(false);
  });

  it('con varias formas seleccionadas suma sus colores', () => {
    const { artboard, a, c } = scene();
    const [red] = collectColors(artboard, [a.id, c.id]);
    expect(red.color).toEqual(RED);
    expect(red.uses).toHaveLength(2);
  });

  it('reemplazar dentro de la selección no toca los mismos colores de fuera ni el fondo', () => {
    const { artboard, group, a, b, c, d } = scene();
    expect(replaceColor(artboard, RED, GREEN, [group.id])).toBe(1);
    expect(fillOf(a).paint).toEqual({ kind: 'solid', color: GREEN });
    expect(fillOf(c).paint).toEqual({ kind: 'solid', color: RED });
    expect(replaceColor(artboard, BLUE, [1, 1, 0, 1], [group.id])).toBe(1);
    expect(fillOf(b).paint).toEqual({ kind: 'solid', color: [1, 1, 0, 1] });
    expect(fillOf(d).paint).toEqual({ kind: 'solid', color: BLUE });
    expect(artboard.background).toEqual([1, 1, 1, 1]);
  });

  it('reemplazar dentro de la selección incluye las keys de sus formas y no las de fuera', () => {
    const { artboard, group, a, c } = scene();
    addKey(artboard, a, 'fillColor', 0, RED);
    addKey(artboard, c, 'fillColor', 0, RED);
    const [red] = collectColors(artboard, [group.id]);
    expect(red.uses.map((u) => u.kind).sort()).toEqual(['fill', 'key']);
    expect(replaceColor(artboard, RED, BLUE, [group.id])).toBe(2);
    const values = artboard.animations[0].tracks.map((t) => [t.nodeId, t.keyframes[0].value]);
    expect(values).toEqual([[a.id, BLUE], [c.id, RED]]);
  });

  it('una selección sin colores da lista vacía y reemplazar devuelve 0', () => {
    const { artboard } = scene();
    const empty = createGroup([]);
    artboard.children.push(empty);
    expect(collectColors(artboard, [empty.id])).toEqual([]);
    expect(replaceColor(artboard, RED, GREEN, [empty.id])).toBe(0);
  });

  it('showsSelectedColors: con varios elementos o un contenedor sí; con una sola forma o nada, no', () => {
    const { artboard, group, a, c } = scene();
    expect(showsSelectedColors(artboard, [group.id])).toBe(true);
    expect(showsSelectedColors(artboard, [a.id, c.id])).toBe(true);
    expect(showsSelectedColors(artboard, [a.id])).toBe(false);
    expect(showsSelectedColors(artboard, [])).toBe(false);
  });

  it('selectionOf dentro de la selección devuelve solo formas de la selección', () => {
    const { artboard, group, a } = scene();
    const red = collectColors(artboard, [group.id]).find((g) => g.key === colorKey(RED))!;
    expect(selectionOf(red)).toEqual({ nodeIds: [a.id], artboard: false });
  });
});
