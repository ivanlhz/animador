import { editorStore, useEditor } from '../../store/useEditor';
import type { SidebarTab } from '../../store/editorStore';
import { LABELS, type LabelId } from '../../ui/labels';
import { AnimationsPanel } from './AnimationsPanel';
import { AssetsPanel } from './AssetsPanel';
import { HierarchyPanel } from './HierarchyPanel';

const TABS: { id: SidebarTab; label: LabelId }[] = [
  { id: 'hierarchy', label: 'hierarchy' },
  { id: 'animations', label: 'animations' },
  { id: 'assets', label: 'assets' },
];

export function Sidebar() {
  const tab = useEditor((s) => s.sidebarTab);
  return (
    <aside className="sidebar">
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} title={LABELS[t.label].hint} onClick={() => editorStore.setSidebarTab(t.id)}>
            {LABELS[t.label].text}
          </button>
        ))}
      </div>
      {tab === 'hierarchy' && <HierarchyPanel />}
      {tab === 'animations' && <AnimationsPanel />}
      {tab === 'assets' && <AssetsPanel />}
    </aside>
  );
}
