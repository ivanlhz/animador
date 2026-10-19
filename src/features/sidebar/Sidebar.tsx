import { editorStore, useEditor } from '../../store/useEditor';
import type { SidebarTab } from '../../store/editorStore';
import { LABELS, type LabelId } from '../../ui/labels';
import { DataPanel } from '../data/DataPanel';
import { AnimationsPanel } from './AnimationsPanel';
import { AssetsPanel } from './AssetsPanel';
import { HierarchyPanel } from './HierarchyPanel';

// Orden de Rive: Hierarchy, Data, Assets, Animations (Ctrl+1 a Ctrl+4).
const TABS: { id: SidebarTab; label: LabelId }[] = [
  { id: 'hierarchy', label: 'hierarchy' },
  { id: 'data', label: 'data' },
  { id: 'assets', label: 'assets' },
  { id: 'animations', label: 'animations' },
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
      {tab === 'data' && <DataPanel />}
      {tab === 'animations' && <AnimationsPanel />}
      {tab === 'assets' && <AssetsPanel />}
    </aside>
  );
}
