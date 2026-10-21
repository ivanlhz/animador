import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bytesToBase64 } from '../text/fonts';
import { makeTestPng } from '../importers/testing/pngFixture';
import type { ImageAsset } from '../model/types';
import { forgetDecodedImages, getDecodedImage, releaseDecodedImage, syncImages } from './imageStore';

interface FakeBitmap {
  width: number;
  height: number;
  close: ReturnType<typeof vi.fn>;
}

describe('imageStore: decodificaciones solapadas', () => {
  const asset: ImageAsset = { id: 'img', name: 'a.png', format: 'png', width: 8, height: 8, data: bytesToBase64(makeTestPng(8, 8)) };
  let bitmaps: FakeBitmap[];
  let resolvers: Array<() => void>;

  beforeEach(() => {
    bitmaps = [];
    resolvers = [];
    vi.stubGlobal(
      'createImageBitmap',
      () =>
        new Promise<FakeBitmap>((resolve) => {
          const bitmap: FakeBitmap = { width: 8, height: 8, close: vi.fn() };
          bitmaps.push(bitmap);
          resolvers.push(() => resolve(bitmap));
        }),
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => undefined, getImageData: () => ({ data: new Uint8ClampedArray(8 * 8 * 4) }) } as never);
  });

  afterEach(() => {
    forgetDecodedImages();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('quitar el asset y deshacer mientras se decodifica no deja un bitmap abierto sin dueño', async () => {
    const first = syncImages([asset]);
    releaseDecodedImage(asset.id);
    const second = syncImages([asset]);
    expect(bitmaps).toHaveLength(2);
    resolvers.forEach((resolve) => resolve());
    await Promise.all([first, second]);

    const kept = getDecodedImage(asset.id)!.source as unknown as FakeBitmap;
    const closed = bitmaps.filter((bitmap) => bitmap.close.mock.calls.length > 0);
    expect(bitmaps).toContain(kept);
    expect(kept.close).not.toHaveBeenCalled();
    expect(closed).toHaveLength(1);
    expect(closed[0]).not.toBe(kept);
  });
});
