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
