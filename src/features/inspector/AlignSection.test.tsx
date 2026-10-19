import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { editorStore } from '../../store/useEditor';
import { AlignSection } from './AlignSection';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('Distribute', () => {
  it('se desactiva con menos de 3 elementos y el tooltip lo explica', () => {
    const ids = [0, 1, 2].map((i) => editorStore.addShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, { x: i * 40, y: 0 }));
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<AlignSection />));
    const distribute = () => [...host.querySelectorAll<HTMLButtonElement>('button')].filter((b) => b.getAttribute('aria-label')?.startsWith('Distribute'));
    for (const selection of [[ids[0]], [ids[0], ids[1]]]) {
      act(() => editorStore.select(selection));
      expect(distribute().map((b) => b.disabled)).toEqual([true, true]);
      expect(distribute()[0].title).toMatch(/3 o más/);
    }
    act(() => editorStore.select(ids));
    expect(distribute().map((b) => b.disabled)).toEqual([false, false]);
    act(() => root.unmount());
  });
});
