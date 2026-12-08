import { describe, expect, it } from 'vitest';
import { worldBounds } from '../model/align';
import { createArtboard } from '../model/factory';
import type { GroupNode } from '../model/types';
import { importSvg } from './svgImport';
import ROBOT from '../../mcp/testing/robot.svg?raw';
import { readPivots } from './pivots';

describe('readPivots', () => {
  it('lee <!-- pivot: x y --> como primer comentario del grupo', () => {
    const { pivots, warnings } = readPivots(ROBOT);
    expect(pivots).toEqual({ arm: [120, 110], head: [100, 95] });
    expect(warnings).toEqual([]);
  });

  it('el pivots.json aparte manda sobre el comentario y avisa de lo que no encaja', () => {
    const { pivots, warnings } = readPivots(ROBOT, { arm: [118, 112], ghost: [1, 2], head: 'x' });
    expect(pivots.arm).toEqual([118, 112]);
    expect(pivots.head).toEqual([100, 95]);
    expect(warnings.some((w) => w.includes('ghost'))).toBe(true);
    expect(warnings.some((w) => w.includes('head'))).toBe(true);
  });

  it('avisa si el grupo con pivote lleva transform', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g id="a" transform="translate(5 5)"><!-- pivot: 1 1 --><rect width="2" height="2"/></g></svg>';
    expect(readPivots(svg).warnings.some((w) => w.includes('transform'))).toBe(true);
  });
});

describe('importSvg con pivotes', () => {
  const artboard = (group: GroupNode) => ({ ...createArtboard('t', 200, 200), children: [group] });

  it('el origen de cada pieza es el pivote y la pieza no se mueve', () => {
    const withPivots = importSvg(ROBOT, 'robot');
    const plain = importSvg(ROBOT.replace(/<!--.*?-->/g, ''), 'robot');
    const arm = withPivots.group.children.find((c) => c.name === 'arm')!;
    expect([arm.transform.originX, arm.transform.originY]).toEqual([120, 110]);
    const a = artboard(withPivots.group);
    const b = artboard(plain.group);
    const boundsOf = (board: ReturnType<typeof artboard>, id: string) => worldBounds(board, id);
    const armPlain = plain.group.children.find((c) => c.name === 'arm')!;
    expect(boundsOf(a, arm.id)).toEqual(boundsOf(b, armPlain.id));
    expect(withPivots.warnings).toEqual([]);
  });
});

describe('readPivots: avisos de lo que no se puede leer', () => {
  const svgWith = (comment: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g id="a"><!--${comment}--><rect width="2" height="2"/></g></svg>`;

  it.each([' pivot: abc def ', ' pivot 3 4 ', ' pivot: 7 '])('avisa del comentario mal escrito %j', (comment) => {
    const { pivots, warnings } = readPivots(svgWith(comment));
    expect(pivots).toEqual({});
    expect(warnings.some((w) => w.startsWith('a:') && w.includes('mal escrito'))).toBe(true);
  });

  it('un comentario cualquiera no es un aviso', () => {
    expect(readPivots(svgWith(' hombro ')).warnings).toEqual([]);
  });
});

describe('importSvg: casos límite de los pivotes', () => {
  const wrap = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`;

  it('avisa del pivote de un grupo sin formas y no lo aplica a otro', () => {
    const { warnings, group } = importSvg(wrap('<g id="vacio"><!-- pivot: 1 1 --></g><g id="ok"><rect width="4" height="4"/></g>'));
    expect(warnings.some((w) => w.startsWith('vacio:'))).toBe(true);
    expect(group.children).toHaveLength(1);
  });

  it('avisa de un grupo con inclinación y no mueve su origen', () => {
    const { warnings, group } = importSvg(wrap('<g id="torcido" transform="skewX(20)"><!-- pivot: 10 10 --><rect width="4" height="4"/></g>'));
    expect(warnings.some((w) => w.startsWith('torcido:') && w.includes('skew'))).toBe(true);
    const g = group.children[0] as GroupNode;
    expect([g.transform.originX, g.transform.originY]).toEqual([0, 0]);
  });

  it('un grupo anónimo llamado Group no recibe el pivote de <g id="Group"> de otro sitio', () => {
    const { group } = importSvg(wrap('<g><rect width="4" height="4"/></g><g id="Group"><!-- pivot: 50 50 --><rect x="40" width="4" height="4"/></g>'));
    const [anonymous, named] = group.children as GroupNode[];
    expect(anonymous.transform.originX).toBe(0);
    expect(named.transform.originX).toBe(50);
  });
});
