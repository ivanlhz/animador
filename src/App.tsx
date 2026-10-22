import type { CSSProperties } from 'react';
import { useAutosave } from './features/persistence/useAutosave';
import { usePlayback } from './features/timeline/usePlayback';
import { useKeyboardShortcuts } from './features/shortcuts/useKeyboardShortcuts';
import { Toolbar } from './features/toolbar/Toolbar';
import { useKeyClipboard } from './features/timeline/useKeyClipboard';
import { useImagePaste } from './features/toolbar/imageImport';
import { useFileShortcuts } from './features/toolbar/useFileActions';
import { Sidebar } from './features/sidebar/Sidebar';
import { Stage } from './features/stage/Stage';
import { Inspector } from './features/inspector/Inspector';
import { Timeline } from './features/timeline/Timeline';
import { StateMachinePanel } from './features/stateMachine/StateMachinePanel';
import { AnimationsPanel } from './features/sidebar/AnimationsPanel';
import { useStateMachinePlayback } from './features/stateMachine/useStateMachinePlayback';
import { useDesktopBridge } from './platform/useDesktopBridge';
import { Dialogs } from './features/dialogs/Dialogs';
import { NoticeToast } from './features/notices/NoticeToast';
import { useEditor } from './store/useEditor';
import { LABELS } from './ui/labels';
import { LAYOUT } from './ui/layout';

export function App() {
  useKeyboardShortcuts();
  useAutosave();
  usePlayback();
  useStateMachinePlayback();
  useFileShortcuts();
  useImagePaste();
  useKeyClipboard();
  useDesktopBridge();
  const mode = useEditor((s) => s.mode);
  const graphOpen = useEditor((s) => s.activeStateMachineId !== null);

  const style = {
    '--toolbar-height': `${LAYOUT.toolbarHeight}px`,
    '--sidebar-width': `${LAYOUT.sidebarWidth}px`,
    '--inspector-width': `${LAYOUT.inspectorWidth}px`,
    '--timeline-height': `${LAYOUT.timelineHeight}px`,
  } as CSSProperties;

  return (
    <div className={`app app--${mode}`} style={style}>
      <Toolbar />
      <Sidebar />
      <Stage />
      <Inspector />
      {mode === 'animate' && (
        <section className="bottom-panel" aria-label="Animaciones y Timeline">
          <aside className="bottom-panel__animations" aria-label={LABELS.animations.text}>
            <AnimationsPanel />
          </aside>
          {graphOpen ? <StateMachinePanel /> : <Timeline />}
        </section>
      )}
      <Dialogs />
      <NoticeToast />
    </div>
  );
}
