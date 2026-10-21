// Antes de exportar: una imagen dañada que alguna capa usa no se puede llevar a un .riv ni a un Lottie
// (saldría un archivo que no abre o con la capa en blanco sin que nadie se entere), así que se bloquea la
// exportación con un mensaje que dice qué imágenes son y qué hacer. Las dañadas que ninguna capa usa no estorban.
import { inspectImageAsset } from '../importers/imageFile';
import { walkNodes } from '../model/tree';
import type { Artboard, ImageAsset } from '../model/types';

export function assertImagesExportable(artboards: readonly Artboard[], images: readonly ImageAsset[] | undefined): void {
  const byId = new Map((images ?? []).map((image) => [image.id, image]));
  const damaged = new Map<string, string>();
  for (const artboard of artboards) {
    walkNodes(artboard.children, (node) => {
      const asset = node.type === 'image' ? byId.get(node.assetId) : undefined;
      const reason = asset ? inspectImageAsset(asset) : null;
      if (asset && reason) damaged.set(asset.id, `"${asset.name}" (${reason})`);
    });
  }
  if (damaged.size === 0) return;
  throw new Error(
    `${damaged.size === 1 ? 'una imagen dañada está en uso' : `${damaged.size} imágenes dañadas están en uso`}: ${[...damaged.values()].join('; ')}. ` +
      'Borra sus capas y quítalas de Assets, o impórtalas otra vez, y vuelve a exportar.',
  );
}
