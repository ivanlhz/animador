import { findNode } from '../../model/tree';
import type { StateMachine } from '../../model/types';
import { editorStore, useActiveArtboard, useEditor } from '../../store/useEditor';
import { LABELS, LISTENER_EVENT_LABELS } from '../../ui/labels';
import { Icon } from '../common/icons';

export function ListenersPanel({ machine }: { machine: StateMachine }) {
  const artboard = useActiveArtboard();
  const selection = useEditor((s) => s.graphSelection);

  return (
    <div className="panel panel--flush sm-side">
      <div className="panel__toolbar">
        <button className="btn" title={LABELS.addListener.hint} onClick={() => editorStore.addListener()}>
          {LABELS.addListener.text}
        </button>
      </div>
      {machine.listeners.length === 0 && <p className="empty">Sin listeners. Selecciona una capa en Hierarchy o en el Stage y pulsa + Listener.</p>}
      {machine.listeners.map((listener) => {
        const target = listener.targetId ? findNode(artboard, listener.targetId) : null;
        const selected = selection?.kind === 'listener' && selection.id === listener.id;
        return (
          <div
            key={listener.id}
            className={`list-row ${selected ? 'list-row--selected' : ''}`}
            data-listener-id={listener.id}
            onClick={() => editorStore.selectGraph({ kind: 'listener', id: listener.id })}
            title="Clic para editarlo en el Inspector"
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="list-row__name">{listener.name}</div>
              <div className="list-row__meta">
                {LISTENER_EVENT_LABELS[listener.event]} · {target ? target.name : 'sin target'} · {listener.actions.length} {listener.actions.length === 1 ? 'acción' : 'acciones'}
              </div>
            </div>
            <button
              className="tree__toggle tree__action"
              title="Borrar el listener"
              aria-label={`Borrar ${listener.name}`}
              onClick={(event) => {
                event.stopPropagation();
                editorStore.selectGraph({ kind: 'listener', id: listener.id });
                editorStore.deleteGraphSelection();
              }}
            >
              <Icon name="trash" size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
