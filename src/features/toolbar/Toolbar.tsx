import { Icon, type IconName } from '../common/icons';
import { editorStore, useEditor } from '../../store/useEditor';
import type { ToolId } from '../../store/editorStore';
import { LABELS, type LabelId } from '../../ui/labels';
import { FileMenu } from './FileMenu';
import { PresetsMenu } from './PresetsMenu';
import { ThemeMenu } from './ThemeMenu';

const TOOLS: { id: ToolId; icon: IconName; label: LabelId }[] = [
  { id: 'select', icon: 'select', label: 'select' },
  { id: 'translate', icon: 'translate', label: 'translate' },
  { id: 'rotate', icon: 'rotate', label: 'rotate' },
  { id: 'scale', icon: 'scale', label: 'scale' },
  { id: 'rectangle', icon: 'rectangle', label: 'rectangle' },
  { id: 'ellipse', icon: 'ellipse', label: 'ellipse' },
  { id: 'polygon', icon: 'polygon', label: 'polygon' },
  { id: 'star', icon: 'star', label: 'star' },
  { id: 'pen', icon: 'pen', label: 'pen' },
  { id: 'text', icon: 'text', label: 'textTool' },
  { id: 'artboard', icon: 'artboard', label: 'artboardTool' },
  { id: 'group', icon: 'group', label: 'groupTool' },
  { id: 'bone', icon: 'bone', label: 'boneTool' },
];

export function Toolbar() {
  const tool = useEditor((s) => s.tool);
  const mode = useEditor((s) => s.mode);
  const canUndo = useEditor((s) => s.history.past.length > 0);
  const canRedo = useEditor((s) => s.history.future.length > 0);

  return (
    <header className="toolbar">
      <span className="toolbar__brand">Animador</span>
      {/* En escritorio el menú File es el nativo (electron/menu.ts): no se duplica aquí. */}
      {!window.animadorDesktop && <FileMenu />}
      <div className="toolbar__group">
        <button className="icon-btn" title={LABELS.undo.hint} aria-label={LABELS.undo.text} disabled={!canUndo} onClick={editorStore.undo}>
          <Icon name="undo" />
        </button>
        <button className="icon-btn" title={LABELS.redo.hint} aria-label={LABELS.redo.text} disabled={!canRedo} onClick={editorStore.redo}>
          <Icon name="redo" />
        </button>
      </div>

      <nav className="toolbar__tools" aria-label="Tools">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            className={`icon-btn ${tool === t.id ? 'icon-btn--active' : ''}`}
            title={`${LABELS[t.label].text}: ${LABELS[t.label].hint}`}
            aria-label={LABELS[t.label].text}
            aria-pressed={tool === t.id}
            onClick={() => editorStore.setTool(t.id)}
          >
            <Icon name={t.icon} />
          </button>
        ))}
      </nav>

      <div className="toolbar__group">
        <ThemeMenu />
        <PresetsMenu />
        <button className="btn" title={LABELS.preview.hint} onClick={() => editorStore.openDialog('preview')}>
          {LABELS.preview.text}
        </button>
        <button className="btn" title={LABELS.testLottie.hint} onClick={() => editorStore.openDialog('lottie')}>
          {LABELS.testLottie.text}
        </button>
        <div className="mode-toggle" role="group" aria-label="Mode">
          <button aria-pressed={mode === 'design'} title={LABELS.design.hint} onClick={() => editorStore.setMode('design')}>
            {LABELS.design.text}
          </button>
          <button aria-pressed={mode === 'animate'} title={LABELS.animate.hint} onClick={() => editorStore.setMode('animate')}>
            {LABELS.animate.text}
          </button>
        </div>
      </div>
    </header>
  );
}
