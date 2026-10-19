import type { ReactNode } from 'react';
import { EASING_PRESETS } from '../../engine/easing';
import { operatorsFor } from '../../model/stateMachine';
import {
  LISTENER_EVENTS,
  type ConditionOperator,
  type ListenerAction,
  type ListenerActionDraft,
  type ListenerEvent,
  type SceneNode,
  type StateMachine,
  type StateMachineLayer,
  type StateMachineListener,
  type StateTransition,
  type TimeAmount,
} from '../../model/types';
import { editorStore, useActiveArtboard, useActiveLayer, useActiveStateMachine, useEditor } from '../../store/useEditor';
import { LABELS, LISTENER_EVENT_LABELS } from '../../ui/labels';
import { Icon } from '../common/icons';
import { FieldRow, NumberField, Segmented } from '../inspector/fields';

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="inspector__section">
      <h3 className="section-title" title={hint}>
        {title}
      </h3>
      {children}
    </section>
  );
}

const stateName = (layer: StateMachineLayer, stateId: string) => {
  const state = layer.states.find((s) => s.id === stateId);
  if (!state) return '?';
  return state.kind === 'animation' ? state.name : { entry: 'Entry', anyState: 'Any State', exit: 'Exit' }[state.kind];
};

function TimeAmountField({ amount, onChange, label }: { amount: TimeAmount; onChange: (amount: TimeAmount) => void; label: string }) {
  return (
    <div className="sm-amount">
      <NumberField value={amount.value} decimals={0} min={0} title={label} onChange={(value, transient) => !transient && onChange({ ...amount, value: Math.max(0, Math.round(value)) })} />
      <Segmented<TimeAmount['unit']>
        value={amount.unit}
        options={[
          { id: 'ms', label: 'ms', hint: 'Milisegundos' },
          { id: 'percent', label: '%', hint: 'Porcentaje de la animación del estado origen' },
        ]}
        onChange={(unit) => onChange({ ...amount, unit })}
      />
    </div>
  );
}

function StateInspector({ layer, stateId }: { layer: StateMachineLayer; stateId: string }) {
  const artboard = useActiveArtboard();
  const state = layer.states.find((s) => s.id === stateId);
  if (!state) return null;
  const outgoing = layer.transitions.filter((t) => t.fromId === state.id);
  return (
    <>
      <Section title={state.kind === 'animation' ? 'State' : stateName(layer, state.id)} hint={state.kind === 'animation' ? 'Estado de una animación (Single Animation)' : LABELS[state.kind].hint}>
        {state.kind === 'animation' ? (
          <>
            <FieldRow label="Name">
              <input
                key={state.id + state.name}
                className="select"
                aria-label="Nombre del estado"
                defaultValue={state.name}
                onBlur={(event) => event.target.value.trim() !== state.name && editorStore.updateState(state.id, { name: event.target.value })}
                onKeyDown={(event) => event.key === 'Enter' && (event.target as HTMLInputElement).blur()}
              />
            </FieldRow>
            <FieldRow label="Timeline">
              <select className="select" aria-label="Animación del estado" value={state.animationId ?? ''} onChange={(event) => editorStore.updateState(state.id, { animationId: event.target.value || null })}>
                <option value="">Ninguna</option>
                {artboard.animations.map((animation) => (
                  <option key={animation.id} value={animation.id}>
                    {animation.name}
                  </option>
                ))}
              </select>
            </FieldRow>
            <FieldRow label={LABELS.stateSpeed}>
              <NumberField value={state.speed} decimals={2} step={0.1} onChange={(speed, transient) => !transient && editorStore.updateState(state.id, { speed })} />
            </FieldRow>
            <p className="eyebrow">El loop es el de la animación (One-Shot, Loop o Ping-Pong), como en Rive</p>
          </>
        ) : (
          <p className="empty">{LABELS[state.kind].hint}. No se borra.</p>
        )}
      </Section>
      {state.kind !== 'exit' && (
        <Section title="Transitions" hint="Salidas de este estado. Arriba = más prioridad">
          {outgoing.length === 0 && <p className="empty">Arrastra desde el asa del estado hasta otro para crear una.</p>}
          {outgoing.map((transition, index) => (
            <div key={transition.id} className="list-row sm-transition-row" onClick={() => editorStore.selectGraph({ kind: 'transition', id: transition.id })} title="Clic para editarla">
              <span className="list-row__name" style={{ flex: 1 }}>
                → {stateName(layer, transition.toId)}
                <span className="list-row__meta"> · {transition.conditions.length} {transition.conditions.length === 1 ? 'condición' : 'condiciones'}</span>
              </span>
              <button
                className="tree__toggle tree__action"
                title="Subir prioridad"
                aria-label="Subir prioridad"
                disabled={index === 0}
                onClick={(event) => {
                  event.stopPropagation();
                  editorStore.moveTransition(transition.id, -1);
                }}
              >
                <Icon name="arrowUp" size={13} />
              </button>
              <button
                className="tree__toggle tree__action"
                title="Bajar prioridad"
                aria-label="Bajar prioridad"
                disabled={index === outgoing.length - 1}
                onClick={(event) => {
                  event.stopPropagation();
                  editorStore.moveTransition(transition.id, 1);
                }}
              >
                <Icon name="arrowDown" size={13} />
              </button>
            </div>
          ))}
        </Section>
      )}
      {state.kind === 'animation' && (
        <Section title="Delete">
          <button className="btn" onClick={() => editorStore.deleteGraphSelection()}>
            Borrar el estado (Supr)
          </button>
        </Section>
      )}
    </>
  );
}

function ConditionRow({ machine, transition, conditionId }: { machine: StateMachine; transition: StateTransition; conditionId: string }) {
  const condition = transition.conditions.find((c) => c.id === conditionId)!;
  const input = machine.inputs.find((i) => i.id === condition.inputId);
  const update = (patch: Parameters<typeof editorStore.updateCondition>[2]) => editorStore.updateCondition(transition.id, condition.id, patch);
  return (
    <div className="sm-condition" data-condition-id={condition.id}>
      <select className="select" aria-label="Input de la condición" value={condition.inputId} onChange={(event) => update({ inputId: event.target.value })}>
        {machine.inputs.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
      {input && input.type !== 'trigger' && (
        <select className="select" aria-label="Operador" value={condition.op} onChange={(event) => update({ op: event.target.value as ConditionOperator })}>
          {operatorsFor(input.type).map((op) => (
            <option key={op} value={op}>
              {op}
            </option>
          ))}
        </select>
      )}
      {input?.type === 'boolean' && (
        <select className="select" aria-label="Valor" value={String(condition.value)} onChange={(event) => update({ value: event.target.value === 'true' })}>
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      )}
      {input?.type === 'number' && <NumberField value={Number(condition.value)} decimals={2} onChange={(value, transient) => !transient && update({ value })} />}
      {input?.type === 'trigger' && <span className="sm-condition__trigger">se dispara</span>}
      <button className="tree__toggle sm-icon-action" title="Quitar la condición" aria-label="Quitar la condición" onClick={() => editorStore.removeCondition(transition.id, condition.id)}>
        <Icon name="trash" size={13} />
      </button>
    </div>
  );
}

function TransitionInspector({ machine, layer, transitionId }: { machine: StateMachine; layer: StateMachineLayer; transitionId: string }) {
  const transition = layer.transitions.find((t) => t.id === transitionId);
  if (!transition) return null;
  const update = (patch: Parameters<typeof editorStore.updateTransition>[1]) => editorStore.updateTransition(transition.id, patch);
  const easing = EASING_PRESETS.find((p) => JSON.stringify(p.interpolation) === JSON.stringify(transition.interpolation))?.id ?? 'custom';
  const parallel = layer.transitions.filter((t) => t.fromId === transition.fromId && t.toId === transition.toId);
  return (
    <>
      <Section title="Transition" hint="Unidireccional: del estado origen al destino">
        <p className="sm-transition-title">
          {stateName(layer, transition.fromId)} → {stateName(layer, transition.toId)}
        </p>
        {parallel.length > 1 && (
          <div className="sm-parallel" role="group" aria-label="Transiciones entre los mismos estados (OR)">
            {parallel.map((item, index) => (
              <button key={item.id} className={`chip ${item.id === transition.id ? 'btn--active' : ''}`} onClick={() => editorStore.selectGraph({ kind: 'transition', id: item.id })}>
                {index + 1}
              </button>
            ))}
            <span className="eyebrow">OR</span>
          </div>
        )}
      </Section>
      <Section title={LABELS.conditions.text} hint={LABELS.conditions.hint}>
        {transition.conditions.length === 0 && <p className="empty">Sin condiciones: se toma en cuanto se llega{transition.exitTime ? ' al exit time' : ''}.</p>}
        {transition.conditions.map((condition) => (
          <ConditionRow key={condition.id} machine={machine} transition={transition} conditionId={condition.id} />
        ))}
        <button className="btn" onClick={() => editorStore.addCondition(transition.id)}>
          + Condition
        </button>
      </Section>
      <Section title="Timing">
        <FieldRow label={LABELS.transitionDuration}>
          <TimeAmountField amount={transition.duration} label="Duration" onChange={(duration) => update({ duration })} />
        </FieldRow>
        <FieldRow label={LABELS.exitTime}>
          <div className="sm-exit-time">
            <input
              type="checkbox"
              aria-label="Exit Time activado"
              checked={transition.exitTime !== undefined}
              onChange={(event) => update({ exitTime: event.target.checked ? { value: 100, unit: 'percent' } : undefined })}
            />
            {transition.exitTime && <TimeAmountField amount={transition.exitTime} label="Exit Time" onChange={(exitTime) => update({ exitTime })} />}
          </div>
        </FieldRow>
        <FieldRow label={LABELS.transitionInterpolation}>
          <select
            className="select"
            aria-label="Interpolación de la transición"
            value={easing}
            onChange={(event) => {
              const preset = EASING_PRESETS.find((p) => p.id === event.target.value);
              if (preset) update({ interpolation: preset.interpolation });
            }}
          >
            {easing === 'custom' && <option value="custom">Cubic (personalizada)</option>}
            {EASING_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </FieldRow>
        <label className="checkbox" title={LABELS.allowExit.hint}>
          <input type="checkbox" checked={transition.allowExitDuringTransition === true} onChange={(event) => update({ allowExitDuringTransition: event.target.checked || undefined })} />
          {LABELS.allowExit.text}
        </label>
      </Section>
      <Section title="Delete">
        <button className="btn" onClick={() => editorStore.deleteGraphSelection()}>
          Borrar la transición (Supr)
        </button>
      </Section>
    </>
  );
}

type ActionKind = 'true' | 'false' | 'toggle' | 'number' | 'fire';

const KIND_LABELS: Record<ActionKind, string> = { true: '= true', false: '= false', toggle: 'Toggle', number: '= valor', fire: 'Fire' };

function actionKind(action: ListenerAction): ActionKind {
  if (action.type === 'setBoolean') return action.value ? 'true' : 'false';
  if (action.type === 'toggleBoolean') return 'toggle';
  return action.type === 'setNumber' ? 'number' : 'fire';
}

function actionFor(inputId: string, kind: ActionKind, number = 0): ListenerActionDraft {
  if (kind === 'true' || kind === 'false') return { inputId, type: 'setBoolean', value: kind === 'true' };
  if (kind === 'toggle') return { inputId, type: 'toggleBoolean' };
  return kind === 'number' ? { inputId, type: 'setNumber', value: number } : { inputId, type: 'fireTrigger' };
}

function ActionRow({ machine, listener, action }: { machine: StateMachine; listener: StateMachineListener; action: ListenerAction }) {
  const set = (draft: ListenerActionDraft) => editorStore.setListenerAction(listener.id, action.id, draft);
  const kindsFor = (inputId: string): ActionKind[] => {
    const type = machine.inputs.find((i) => i.id === inputId)?.type;
    return type === 'boolean' ? ['true', 'false', 'toggle'] : type === 'number' ? ['number'] : ['fire'];
  };
  return (
    <div className="sm-condition" data-action-id={action.id}>
      <select className="select" aria-label="Input que cambia" value={action.inputId} onChange={(event) => set(actionFor(event.target.value, kindsFor(event.target.value)[0]))}>
        {machine.inputs.map((input) => (
          <option key={input.id} value={input.id}>
            {input.name}
          </option>
        ))}
      </select>
      {kindsFor(action.inputId).length > 1 ? (
        <select className="select" aria-label="Cambio" value={actionKind(action)} onChange={(event) => set(actionFor(action.inputId, event.target.value as ActionKind))}>
          {kindsFor(action.inputId).map((kind) => (
            <option key={kind} value={kind}>
              {KIND_LABELS[kind]}
            </option>
          ))}
        </select>
      ) : action.type === 'setNumber' ? (
        <NumberField value={action.value} decimals={2} onChange={(value, transient) => !transient && set(actionFor(action.inputId, 'number', value))} />
      ) : (
        <span className="sm-condition__trigger">Fire</span>
      )}
      <button className="tree__toggle sm-icon-action" title="Quitar la acción" aria-label="Quitar la acción" onClick={() => editorStore.removeListenerAction(listener.id, action.id)}>
        <Icon name="trash" size={13} />
      </button>
    </div>
  );
}

/** Capas en el orden de Hierarchy con su profundidad, para la lista de targets. */
function flattenWithDepth(nodes: SceneNode[], depth = 0): { node: SceneNode; depth: number }[] {
  return nodes.flatMap((node) => [{ node, depth }, ...(node.type === 'group' ? flattenWithDepth(node.children, depth + 1) : [])]);
}

function ListenerInspector({ machine, listenerId }: { machine: StateMachine; listenerId: string }) {
  const artboard = useActiveArtboard();
  const selection = useEditor((s) => s.selection);
  const listener = machine.listeners.find((l) => l.id === listenerId);
  if (!listener) return null;
  const nodes = flattenWithDepth(artboard.children);
  return (
    <>
      <Section title="Listener" hint={LABELS.listeners.hint}>
        <FieldRow label="Name">
          <input
            key={listener.id + listener.name}
            className="select"
            aria-label="Nombre del listener"
            defaultValue={listener.name}
            onBlur={(event) => event.target.value.trim() !== listener.name && editorStore.updateListener(listener.id, { name: event.target.value })}
            onKeyDown={(event) => event.key === 'Enter' && (event.target as HTMLInputElement).blur()}
          />
        </FieldRow>
        <FieldRow label={LABELS.target}>
          <select className="select" aria-label="Target del listener" value={listener.targetId ?? ''} onChange={(event) => editorStore.updateListener(listener.id, { targetId: event.target.value || null })}>
            <option value="">Sin target</option>
            {nodes.map(({ node, depth }) => (
              <option key={node.id} value={node.id}>
                {`${'  '.repeat(depth)}${node.name}`}
              </option>
            ))}
          </select>
        </FieldRow>
        <button className="btn sm-use-selection" title={LABELS.useSelection.hint} disabled={selection.length === 0} onClick={() => editorStore.setListenerTargetFromSelection(listener.id)}>
          {LABELS.useSelection.text}
        </button>
        <FieldRow label={LABELS.listenTo}>
          <select className="select" aria-label="Evento del listener" value={listener.event} onChange={(event) => editorStore.updateListener(listener.id, { event: event.target.value as ListenerEvent })}>
            {LISTENER_EVENTS.map((event) => (
              <option key={event} value={event}>
                {LISTENER_EVENT_LABELS[event]}
              </option>
            ))}
          </select>
        </FieldRow>
      </Section>
      <Section title={LABELS.actions.text} hint={LABELS.actions.hint}>
        {listener.actions.length === 0 && <p className="empty">Sin acciones. + Input Change cambia un input al dispararse.</p>}
        {listener.actions.map((action) => (
          <ActionRow key={action.id} machine={machine} listener={listener} action={action} />
        ))}
        <button className="btn" onClick={() => editorStore.addListenerAction(listener.id)}>
          + Input Change
        </button>
      </Section>
      <Section title="Delete">
        <button className="btn" onClick={() => editorStore.deleteGraphSelection()}>
          Borrar el listener
        </button>
      </Section>
    </>
  );
}

/** Opciones del estado, la transición o el listener seleccionados en el Graph. */
export function StateMachineInspector() {
  const machine = useActiveStateMachine();
  const layer = useActiveLayer();
  const selection = useEditor((s) => s.graphSelection);
  if (!machine || !layer || !selection) return null;
  return (
    <aside className="inspector" aria-label={LABELS.inspector.text}>
      {selection.kind === 'state' && <StateInspector layer={layer} stateId={selection.id} />}
      {selection.kind === 'transition' && <TransitionInspector machine={machine} layer={layer} transitionId={selection.id} />}
      {selection.kind === 'listener' && <ListenerInspector machine={machine} listenerId={selection.id} />}
    </aside>
  );
}
