import { useEditor } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { insertSvg, useFileActions } from '../toolbar/useFileActions';

export function AssetsPanel() {
  const assets = useEditor((s) => s.assets);
  const { importSvgFile } = useFileActions();
  return (
    <div className="panel">
      <button className="btn" title={LABELS.importSvg.hint} onClick={() => void importSvgFile()} style={{ marginBottom: 14 }}>
        {LABELS.importSvg.text}
      </button>
      {assets.length === 0 && <p className="empty">Los SVG que importes aparecerán aquí para insertarlos otra vez.</p>}
      {assets.map((asset) => (
        <div key={asset.id} className="list-row">
          <span style={{ flex: 1 }}>{asset.name}</span>
          <button className="btn" onClick={() => insertSvg(asset.name, asset.svg, false)}>
            Insertar
          </button>
        </div>
      ))}
    </div>
  );
}
