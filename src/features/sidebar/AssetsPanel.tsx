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
  const { importSvgFile, loadFontFile } = useFileActions();
  return (
    <div className="panel panel--flush">
      <div className="panel__toolbar">
        <button className="btn" title={LABELS.importSvg.hint} onClick={() => void importSvgFile()}>
          {LABELS.importSvg.text}
        </button>
        <button className="btn" title={LABELS.loadFont.hint} onClick={() => void loadFontFile(selectedText ?? undefined)}>
          {LABELS.loadFont.text}
        </button>
      </div>
      {assets.length === 0 && !fonts?.length && <p className="empty">Los SVG que importes y las fuentes que cargues aparecerán aquí.</p>}
      {assets.map((asset) => (
        <div key={asset.id} className="list-row">
          <span style={{ flex: 1 }}>{asset.name}</span>
          <button className="btn" onClick={() => insertSvg(asset.name, asset.svg, false)}>
            Insertar
          </button>
        </div>
      ))}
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
