import { findNode } from '../../model/tree';
import type { StateMachine } from '../../model/types';
import { editorStore, useActiveArtboard, useEditor } from '../../store/useEditor';
import { LABELS, LISTENER_EVENT_LABELS } from '../../ui/labels';
import { Icon } from '../common/icons';

/**
 * Listeners de una máquina con su "+". Se usa en el panel lateral del Graph y
 * desplegado bajo la State Machine en Animations (el icono junto a ella, como en Rive).
 */
export function ListenerList({ machine }: { machine: StateMachine }) {
  const artboard = useActiveArtboard();
  const selection = useEditor((s) => s.graphSelection);
  const activeMachineId = useEditor((s) => s.activeStateMachineId);

  return (
    <div className="sm-listeners" data-machine-id={machine.id}>
      <div className="panel__toolbar">
        <button className="btn" title={LABELS.addListener.hint} onClick={() => editorStore.addListener(machine.id)}>
          {LABELS.addListener.text}
        </button>
      </div>
      {machine.listeners.length === 0 && <p className="empty">Sin listeners. Selecciona una capa en Hierarchy o en el Stage y pulsa + Listener.</p>}
      {machine.listeners.map((listener) => {
        const targetName = listener.targetId === artboard.id ? artboard.name : listener.targetId ? findNode(artboard, listener.targetId)?.name : undefined;
        const selected = activeMachineId === machine.id && selection?.kind === 'listener' && selection.id === listener.id;
        return (
          <div
            key={listener.id}
            className={`list-row ${selected ? 'list-row--selected' : ''}`}
            data-listener-id={listener.id}
            onClick={() => editorStore.selectListener(machine.id, listener.id)}
            title="Clic para editarlo: Target y Listen to en el Inspector, acciones bajo el Graph"
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="list-row__name">{listener.name}</div>
              <div className="list-row__meta">
                {LISTENER_EVENT_LABELS[listener.event]} · {targetName ?? 'sin target'} · {listener.actions.length} {listener.actions.length === 1 ? 'acción' : 'acciones'}
              </div>
            </div>
            <button
              className="tree__toggle tree__action"
              title="Borrar el listener"
              aria-label={`Borrar ${listener.name}`}
              onClick={(event) => {
                event.stopPropagation();
                editorStore.deleteListener(machine.id, listener.id);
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

export function ListenersPanel({ machine }: { machine: StateMachine }) {
  return (
    <div className="panel panel--flush sm-side">
      <ListenerList machine={machine} />
    </div>
  );
}
