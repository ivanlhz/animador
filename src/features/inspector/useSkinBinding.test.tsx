// Derivaciones del Bind para el Inspector (F61): nombres de los huesos de un trazado enlazado y qué hay en la selección.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { BONE_RIG, boneRigExample } from '../../examples/boneRigExample';
import { findNode } from '../../model/tree';
import type { SceneNode, ShapeNode } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import { useBindCandidates, useBoundBoneNames } from './useSkinBinding';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

function render<T>(read: () => T): { current: T } {
  const result = {} as { current: T };
  function Probe() {
    result.current = read();
    return null;
  }
  root = createRoot(document.createElement('div'));
  act(() => root!.render(<Probe />));
  return result;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

function loadRig() {
  editorStore.loadDocument(boneRigExample());
  const artboard = editorStore.artboard;
  const ribbon = artboard.children.find((n) => n.name === BONE_RIG.shape) as ShapeNode;
  const bones = BONE_RIG.bones.map((name) => {
    let found: SceneNode | null = null;
    const visit = (nodes: SceneNode[]) => nodes.forEach((n) => (n.name === name ? (found = n) : n.type === 'bone' && visit(n.children)));
    visit(artboard.children);
    return found! as SceneNode;
  });
  return { ribbon, bones };
}

describe('useBoundBoneNames', () => {
  it('da el nombre de cada hueso del Bind, en el orden de sus tendones', () => {
    const { ribbon } = loadRig();
    expect(render(() => useBoundBoneNames(ribbon)).current).toEqual([...BONE_RIG.bones]);
  });

  it('una forma sin Bind no tiene nombres', () => {
    const { ribbon } = loadRig();
    expect(render(() => useBoundBoneNames({ ...ribbon, skin: undefined })).current).toEqual([]);
  });

  it('un hueso que ya no existe sale como Hueso', () => {
    const { ribbon } = loadRig();
    const skin = { ...ribbon.skin!, tendons: [{ ...ribbon.skin!.tendons[0], boneId: 'borrado' }] };
    expect(render(() => useBoundBoneNames({ ...ribbon, skin })).current).toEqual(['Hueso']);
  });
});

describe('useBindCandidates', () => {
  it('separa huesos, formas y los trazados entre ellas', () => {
    const { ribbon, bones } = loadRig();
    const rectangleId = editorStore.addShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, { x: 0, y: 0 });
    const rectangle = findNode(editorStore.artboard, rectangleId)!;
    const { current } = render(() => useBindCandidates([ribbon, rectangle, bones[0]]));
    expect(current.bones).toEqual([bones[0]]);
    expect(current.shapes).toEqual([ribbon, rectangle]);
    expect(current.paths).toEqual([ribbon]);
  });

  it('sin huesos o sin formas no hay nada que enlazar', () => {
    const { ribbon, bones } = loadRig();
    expect(render(() => useBindCandidates([ribbon])).current.canBind).toBe(false);
    expect(render(() => useBindCandidates([bones[0], bones[1]])).current.canBind).toBe(false);
    expect(render(() => useBindCandidates([ribbon, bones[0]])).current.canBind).toBe(true);
  });
});
