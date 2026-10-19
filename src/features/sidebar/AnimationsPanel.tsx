import { Fragment, useState, type ReactNode } from 'react';
import { editorStore, useActiveArtboard, useEditor } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { Icon, type IconName } from '../common/icons';
import { ListenerList } from '../stateMachine/ListenersPanel';
import { ANIMATION_DRAG_TYPE } from '../stateMachine/useGraphInteraction';

const LOOP_NAMES = { oneShot: LABELS.oneShot.text, loop: LABELS.loopMode.text, pingPong: LABELS.pingPong.text };

interface RowProps {
  icon: IconName;
  name: string;
  meta: string;
  selected: boolean;
  title: string;
  kind: 'animation' | 'stateMachine';
  onSelect: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
  draggableId?: string;
  extraAction?: ReactNode;
}

function ListRow({ icon, name, meta, selected, title, kind, onSelect, onRename, onDelete, draggableId, extraAction }: RowProps) {
  const [renaming, setRenaming] = useState(false);
  return (
    <div
      className={`list-row ${selected ? 'list-row--selected' : ''}`}
      data-kind={kind}
      draggable={draggableId !== undefined && !renaming}
      onDragStart={(event) => {
        if (!draggableId) return;
        event.dataTransfer.setData(ANIMATION_DRAG_TYPE, draggableId);
        event.dataTransfer.effectAllowed = 'copy';
      }}
      onClick={onSelect}
      onDoubleClick={() => setRenaming(true)}
      title={title}
    >
      <span className="list-row__icon">
        <Icon name={icon} size={15} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        {renaming ? (
          <input
            autoFocus
            className="select"
            aria-label="Nuevo nombre"
            defaultValue={name}
            onClick={(event) => event.stopPropagation()}
            onBlur={(event) => {
              onRename(event.target.value);
              setRenaming(false);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
              if (event.key === 'Escape') setRenaming(false);
            }}
          />
        ) : (
          <div className="list-row__name">{name}</div>
        )}
        <div className="list-row__meta">{meta}</div>
      </div>
      {extraAction}
      <button
        className="tree__toggle tree__action"
        title="Borrar"
        aria-label={`Borrar ${name}`}
        onClick={(event) => {
          event.stopPropagation();
          if (window.confirm(`¿Borrar "${name}"?`)) onDelete();
        }}
      >
        <Icon name="trash" size={14} />
      </button>
    </div>
  );
}

export function AnimationsPanel() {
  const artboard = useActiveArtboard();
  const activeAnimationId = useEditor((s) => s.activeAnimationId);
  const activeMachineId = useEditor((s) => s.activeStateMachineId);
  const empty = artboard.animations.length === 0 && artboard.stateMachines.length === 0;
  // Máquinas con la lista de listeners desplegada (el icono junto a la State Machine, como en Rive).
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggle = (machineId: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(machineId)) next.add(machineId);
      return next;
    });

  return (
    <div className="panel panel--flush">
      <div className="panel__toolbar">
        <button
          className="btn"
          title={LABELS.addAnimation.hint}
          onClick={() => {
            editorStore.addAnimation();
            editorStore.setMode('animate');
          }}
        >
          {LABELS.addAnimation.text}
        </button>
        <button className="btn" title={LABELS.stateMachine.hint} onClick={() => editorStore.addStateMachine()}>
          + {LABELS.stateMachine.text}
        </button>
      </div>
      {empty && <p className="empty">Este artboard no tiene animaciones. Crea una con + Timeline o aplica un preset.</p>}
      {artboard.animations.map((animation) => (
        <ListRow
          key={animation.id}
          kind="animation"
          icon="timeline"
          name={animation.name}
          meta={`${(animation.durationFrames / animation.fps).toFixed(2)} s · ${animation.fps} fps · ${LOOP_NAMES[animation.loop]}`}
          selected={animation.id === activeAnimationId && activeMachineId === null}
          title={activeMachineId ? 'Arrástrala al Graph para crear un estado. Clic para editarla en el Timeline' : 'Clic para editarla en el Timeline. Doble clic para renombrar'}
          draggableId={animation.id}
          onSelect={() => {
            editorStore.selectAnimation(animation.id);
            editorStore.setMode('animate');
          }}
          onRename={(name) => name.trim() && editorStore.updateAnimation(animation.id, { name: name.trim() })}
          onDelete={() => editorStore.deleteAnimation(animation.id)}
          extraAction={
            <button
              className="tree__toggle tree__action"
              title="Duplicar"
              aria-label={`Duplicar ${animation.name}`}
              onClick={(event) => {
                event.stopPropagation();
                editorStore.duplicateAnimation(animation.id);
              }}
            >
              <Icon name="copy" size={14} />
            </button>
          }
        />
      ))}
      {artboard.stateMachines.map((machine) => (
        <Fragment key={machine.id}>
          <ListRow
            kind="stateMachine"
            icon="stateMachine"
            name={machine.name}
            meta={`${machine.layers.length} ${machine.layers.length === 1 ? 'layer' : 'layers'} · ${machine.listeners.length} listeners`}
            selected={machine.id === activeMachineId}
            title="Clic para abrir su Graph. Doble clic para renombrar"
            onSelect={() => editorStore.selectStateMachine(machine.id)}
            onRename={(name) => editorStore.renameStateMachine(machine.id, name)}
            onDelete={() => editorStore.deleteStateMachine(machine.id)}
            extraAction={
              <button
                className={`tree__toggle tree__action sm-listeners-toggle ${expanded.has(machine.id) ? 'sm-listeners-toggle--open' : ''}`}
                title={LABELS.showListeners.hint}
                aria-label={`Listeners de ${machine.name}`}
                aria-expanded={expanded.has(machine.id)}
                onClick={(event) => {
                  event.stopPropagation();
                  toggle(machine.id);
                }}
              >
                <Icon name="listener" size={14} />
              </button>
            }
          />
          {expanded.has(machine.id) && (
            <div className="animations__listeners">
              <ListenerList machine={machine} />
            </div>
          )}
        </Fragment>
      ))}
    </div>
  );
}
