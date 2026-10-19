import { useState } from 'react';
import type { StateMachine } from '../../model/types';
import { editorStore, useActiveLayer, useActiveStateMachine, useEditor } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { Icon } from '../common/icons';
import { InputsPanel } from './InputsPanel';
import { ListenersPanel } from './ListenersPanel';
import { StateMachineGraph } from './StateMachineGraph';

function LayerTabs({ machine }: { machine: StateMachine }) {
  const layer = useActiveLayer();
  const [renaming, setRenaming] = useState<string | null>(null);
  return (
    <div className="sm-layers" role="tablist" aria-label={LABELS.layers.text} title={LABELS.layers.hint}>
      {machine.layers.map((item, index) => {
        const active = item.id === layer?.id;
        return (
          <div key={item.id} className={`sm-layers__tab ${active ? 'sm-layers__tab--active' : ''}`}>
            {renaming === item.id ? (
              <input
                autoFocus
                aria-label="Nombre de la layer"
                defaultValue={item.name}
                onBlur={(event) => {
                  editorStore.renameLayer(item.id, event.target.value);
                  setRenaming(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
                  if (event.key === 'Escape') setRenaming(null);
                }}
              />
            ) : (
              <button role="tab" aria-selected={active} onClick={() => editorStore.selectLayer(item.id)} onDoubleClick={() => setRenaming(item.id)} title="Clic para verla. Doble clic para renombrar">
                {item.name}
              </button>
            )}
            {active && (
              <>
                <button className="sm-layers__action" title="Mover a la izquierda (prioridad menor)" aria-label="Mover la layer a la izquierda" disabled={index === 0} onClick={() => editorStore.moveLayer(item.id, -1)}>
                  <Icon name="arrowLeft" size={13} />
                </button>
                <button className="sm-layers__action" title="Mover a la derecha (gana en conflicto)" aria-label="Mover la layer a la derecha" disabled={index === machine.layers.length - 1} onClick={() => editorStore.moveLayer(item.id, 1)}>
                  <Icon name="arrowRight" size={13} />
                </button>
                <button className="sm-layers__action" title="Borrar la layer" aria-label="Borrar la layer" disabled={machine.layers.length <= 1} onClick={() => editorStore.deleteLayer(item.id)}>
                  <Icon name="trash" size={13} />
                </button>
              </>
            )}
          </div>
        );
      })}
      <button className="sm-layers__add" title={LABELS.addLayer.hint} aria-label="Añadir layer" onClick={() => editorStore.addLayer()}>
        <Icon name="plus" size={14} />
      </button>
    </div>
  );
}

/** Sustituye al Timeline cuando hay una State Machine seleccionada, como en Rive. */
export function StateMachinePanel() {
  const machine = useActiveStateMachine();
  const layer = useActiveLayer();
  const playing = useEditor((s) => s.smPlayback !== null);
  const [side, setSide] = useState<'inputs' | 'listeners'>('inputs');
  if (!machine || !layer) return null;
  const play = playing ? LABELS.stopStateMachine : LABELS.playStateMachine;

  return (
    <section className="timeline sm-panel" aria-label={LABELS.stateMachineGraph.text}>
      <aside className="sm-panel__side">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={side === 'inputs'} title={LABELS.inputs.hint} onClick={() => setSide('inputs')}>
            {LABELS.inputs.text}
          </button>
          <button role="tab" aria-selected={side === 'listeners'} title={LABELS.listeners.hint} onClick={() => setSide('listeners')}>
            {LABELS.listeners.text}
          </button>
        </div>
        {side === 'inputs' ? <InputsPanel machine={machine} /> : <ListenersPanel machine={machine} />}
      </aside>
      <div className="timeline__main">
        <div className="timeline__controls sm-panel__controls">
          <strong className="sm-panel__name">{machine.name}</strong>
          <LayerTabs machine={machine} />
          <button className={`btn sm-panel__play ${playing ? 'btn--active' : ''}`} aria-pressed={playing} title={play.hint} onClick={editorStore.toggleStateMachine}>
            <Icon name={playing ? 'stop' : 'play'} size={14} />
            {play.text}
          </button>
        </div>
        <StateMachineGraph layer={layer} />
      </div>
    </section>
  );
}
