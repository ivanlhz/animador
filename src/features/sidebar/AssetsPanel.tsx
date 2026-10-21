import { inspectImageAsset } from '../../importers/imageFile';
import { walkNodes } from '../../model/tree';
import { editorStore, useEditor } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { Icon } from '../common/icons';
import { insertSvg, useFileActions } from '../toolbar/useFileActions';

/** Tamaño aproximado del archivo a partir de su base64. */
const kilobytes = (base64: string) => Math.round((base64.length * 3) / 4 / 1024);

export function AssetsPanel() {
  const assets = useEditor((s) => s.assets);
  const fonts = useEditor((s) => s.history.present.fonts);
  const selectedText = useEditor((s) => s.selection[s.selection.length - 1] ?? null);
  const images = useEditor((s) => s.history.present.images);
  const usage = useEditor((s) => s.history.present.artboards);
  // Un asset puede descubrirse dañado al decodificarlo (después de abrir el documento): imagesVersion repinta el panel.
  useEditor((s) => s.imagesVersion);
  const { importSvgFile, importImageFile, loadFontFile } = useFileActions();
  const usedBy = (assetId: string) => {
    let count = 0;
    for (const artboard of usage) walkNodes(artboard.children, (node) => node.type === 'image' && node.assetId === assetId && count++);
    return count;
  };
  return (
    <div className="panel panel--flush">
      <div className="panel__toolbar">
        <button className="btn" title={LABELS.importSvg.hint} onClick={() => void importSvgFile()}>
          {LABELS.importSvg.text}
        </button>
        <button className="btn" title={LABELS.importImage.hint} onClick={() => void importImageFile()}>
          {LABELS.importImage.text}
        </button>
        <button className="btn" title={LABELS.loadFont.hint} onClick={() => void loadFontFile(selectedText ?? undefined)}>
          {LABELS.loadFont.text}
        </button>
      </div>
      {assets.length === 0 && !fonts?.length && !images?.length && <p className="empty">Los SVG, las imágenes y las fuentes que importes aparecerán aquí.</p>}
      {assets.map((asset) => (
        <div key={asset.id} className="list-row">
          <span style={{ flex: 1 }}>{asset.name}</span>
          <button className="btn" onClick={() => insertSvg(asset.name, asset.svg, false)}>
            Insertar
          </button>
        </div>
      ))}
      {images && images.length > 0 && (
        <>
          <h3 className="section-title assets__heading" title={LABELS.imageAssets.hint}>
            {LABELS.imageAssets.text}
          </h3>
          {images.map((image) => {
            const uses = usedBy(image.id);
            const damage = inspectImageAsset(image);
            return (
              <div key={image.id} className="list-row" data-damaged={damage ? true : undefined} title={damage ? `${image.name} está dañada: ${damage}` : `${image.name}, ${image.width} × ${image.height} px`}>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{image.name}</span>
                {damage && <strong className="status-bad">Dañada</strong>}
                <span className="assets__meta">
                  {image.width}×{image.height} · {kilobytes(image.data)} KB · {uses} {uses === 1 ? 'uso' : 'usos'}
                </span>
                <button className="btn" disabled={damage !== null} title={damage ? 'No se puede insertar: la imagen está dañada' : 'Añadir otra capa con esta imagen (sin duplicar sus bytes)'} onClick={() => editorStore.addImageFromAsset(image.id)}>
                  Insertar
                </button>
                <button
                  className="icon-btn icon-btn--small"
                  aria-label={`Quitar ${image.name}`}
                  title={uses > 0 ? 'La usa alguna capa: bórrala primero' : 'Quitar la imagen del documento'}
                  disabled={uses > 0}
                  onClick={() => editorStore.removeImageAsset(image.id)}
                >
                  <Icon name="trash" size={14} />
                </button>
              </div>
            );
          })}
        </>
      )}
      {fonts && fonts.length > 0 && (
        <>
          <h3 className="section-title assets__heading" title={LABELS.fontAssets.hint}>
            {LABELS.fontAssets.text}
          </h3>
          {fonts.map((font) => (
            <div key={font.id} className="list-row" title={font.name}>
              <span style={{ flex: 1 }}>
                {font.family} {font.weight}
              </span>
              <span className="assets__meta">{kilobytes(font.data)} KB</span>
              <button className="icon-btn icon-btn--small" aria-label={`Quitar ${font.family} ${font.weight}`} title="Quitar la fuente del documento" onClick={() => editorStore.removeFontAsset(font.id)}>
                <Icon name="trash" size={14} />
              </button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
