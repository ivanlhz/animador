import type { CSSProperties } from 'react';
import { useAutosave } from './features/persistence/useAutosave';
import { usePlayback } from './features/timeline/usePlayback';
import { useKeyboardShortcuts } from './features/shortcuts/useKeyboardShortcuts';
import { Toolbar } from './features/toolbar/Toolbar';
import { useFileShortcuts } from './features/toolbar/useFileActions';
import { Sidebar } from './features/sidebar/Sidebar';
import { Stage } from './features/stage/Stage';
import { Inspector } from './features/inspector/Inspector';
import { Timeline } from './features/timeline/Timeline';
import { Dialogs } from './features/dialogs/Dialogs';
import { NoticeToast } from './features/notices/NoticeToast';
import { useEditor } from './store/useEditor';
import { LAYOUT } from './ui/layout';

export function App() {
  useKeyboardShortcuts();
  useAutosave();
  usePlayback();
  useFileShortcuts();
  const mode = useEditor((s) => s.mode);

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
      {mode === 'animate' && <Timeline />}
      <Dialogs />
      <NoticeToast />
    </div>
  );
}
