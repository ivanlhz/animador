import type { ReactNode } from 'react';
import { EASING_PRESETS, TRANSITION_EASING_PRESETS } from '../../engine/easing';
import { operatorsFor } from '../../model/stateMachine';
import {
  LISTENER_EVENTS,
  type ConditionOperator,
  type ListenerEvent,
  type SceneNode,
  type StateMachine,
  type StateMachineLayer,
  type StateTransition,
  type TimeAmount,
  type TransitionCondition,
} from '../../model/types';
import { findProperty } from '../../model/viewModel';
import type { ConditionPatch } from '../../store/editorStore';
import { editorStore, useActiveArtboard, useActiveLayer, useActiveStateMachine, useEditor, useViewModelProperties } from '../../store/useEditor';
import { LABELS, LISTENER_EVENT_LABELS } from '../../ui/labels';
import { Icon } from '../common/icons';
import { PropertyValueField } from '../data/PropertyValueField';
import { commonValue } from '../inspector/commonValue';
import { FieldRow, NameField, NumberField, Segmented } from '../inspector/fields';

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
      <NumberField value={amount.value} decimals={0} min={0} title={label} label={label} onChange={(value, transient) => !transient && onChange({ ...amount, value: Math.max(0, Math.round(value)) })} />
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
              <NameField key={state.id} value={state.name} label="Nombre del estado" onCommit={(name) => editorStore.updateState(state.id, { name })} />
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
          {outgoing.length === 0 && <p className="empty">Acerca el cursor al borde del estado y arrastra el círculo que aparece hasta otro estado.</p>}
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

/** Valor de la fuente codificado para el desplegable: "p:<propiedad>" o "i:<input>". */
const sourceKey = (condition: TransitionCondition) => (condition.propertyId !== undefined ? `p:${condition.propertyId}` : `i:${condition.inputId}`);

function ConditionRow({ machine, transition, conditionId }: { machine: StateMachine; transition: StateTransition; conditionId: string }) {
  const properties = useViewModelProperties();
  const document = useEditor((s) => s.history.present);
  const condition = transition.conditions.find((c) => c.id === conditionId)!;
  const property = condition.propertyId !== undefined ? findProperty(document, condition.propertyId)?.property : undefined;
  const input = condition.inputId !== undefined ? machine.inputs.find((i) => i.id === condition.inputId) : undefined;
  const type = property?.type ?? input?.type;
  const update = (patch: ConditionPatch) => editorStore.updateCondition(transition.id, condition.id, patch);
  // Una propiedad de otro View Model (se cambió el del artboard) sigue en la lista para que se vea qué falla.
  const foreign = property && !properties.some((p) => p.id === property.id);
  return (
    <div className="sm-condition" data-condition-id={condition.id}>
      <select
        className="select"
        aria-label="Source"
        value={sourceKey(condition)}
        onChange={(event) => {
          const [kind, id] = [event.target.value.slice(0, 1), event.target.value.slice(2)];
          update(kind === 'p' ? { propertyId: id } : { inputId: id });
        }}
      >
        {(properties.length > 0 || foreign) && (
          <optgroup label="View Model">
            {properties.map((item) => (
              <option key={item.id} value={`p:${item.id}`}>
                {item.name}
              </option>
            ))}
            {foreign && <option value={`p:${property.id}`}>{`${property.name} (otro View Model)`}</option>}
          </optgroup>
        )}
        {machine.inputs.length > 0 && (
          <optgroup label="Inputs (legacy)">
            {machine.inputs.map((item) => (
              <option key={item.id} value={`i:${item.id}`}>
                {`${item.name} (input)`}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      {type && type !== 'trigger' && (
        <select className="select" aria-label="Operador" value={condition.op} onChange={(event) => update({ op: event.target.value as ConditionOperator })}>
          {operatorsFor(type).map((op) => (
            <option key={op} value={op}>
              {op}
            </option>
          ))}
        </select>
      )}
      {property && property.type !== 'trigger' && <PropertyValueField property={property} value={condition.value} label="Valor" onChange={(value, transient) => !transient && update({ value })} />}
      {input?.type === 'boolean' && (
        <select className="select" aria-label="Valor" value={String(condition.value)} onChange={(event) => update({ value: event.target.value === 'true' })}>
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      )}
      {input?.type === 'number' && <NumberField value={Number(condition.value)} decimals={2} onChange={(value, transient) => !transient && update({ value })} />}
      {type === 'trigger' && <span className="sm-condition__trigger">se dispara</span>}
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
            aria-label="Interpolation"
            value={easing}
            onChange={(event) => {
              const preset = EASING_PRESETS.find((p) => p.id === event.target.value);
              if (preset) update({ interpolation: preset.interpolation });
            }}
          >
            {easing === 'custom' && <option value="custom">Cubic (personalizada)</option>}
            {TRANSITION_EASING_PRESETS.map((preset) => (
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
          <NameField key={listener.id} value={listener.name} label="Nombre del listener" onCommit={(name) => editorStore.updateListener(listener.id, { name })} />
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
        <p className="empty">
          {listener.actions.length} {listener.actions.length === 1 ? 'acción' : 'acciones'}. Se editan en el panel bajo el Graph, como en Rive.
        </p>
      </Section>
      <Section title="Delete">
        <button className="btn" onClick={() => editorStore.deleteGraphSelection()}>
          Borrar el listener
        </button>
      </Section>
    </>
  );
}

/** Varios estados seleccionados (rectángulo o Shift): resumen y lo común, la velocidad de los de animación. */
function MultiStateInspector({ layer, stateIds }: { layer: StateMachineLayer; stateIds: string[] }) {
  const states = layer.states.filter((s) => stateIds.includes(s.id));
  const animated = states.flatMap((s) => (s.kind === 'animation' ? [s] : []));
  const speed = animated.length > 0 ? commonValue(animated.map((s) => s.speed)) : null;
  const fixed = states.length - animated.length;
  return (
    <>
      <Section title="States" hint="Solo se muestra lo común a todos los estados seleccionados">
        <p style={{ margin: 0, fontSize: 15 }}>{states.length} estados seleccionados</p>
        {fixed > 0 && <p className="eyebrow" style={{ marginTop: 8 }}>{fixed === 1 ? 'Uno es Entry, Any State o Exit: no se renombra ni se borra' : `${fixed} son Entry, Any State o Exit: no se renombran ni se borran`}</p>}
      </Section>
      {speed && (
        <Section title="Speed" hint={LABELS.stateSpeed.hint}>
          <FieldRow label={LABELS.stateSpeed}>
            <NumberField
              value={speed.value}
              mixed={speed.mixed}
              decimals={2}
              step={0.1}
              onChange={(value, transient) => {
                if (transient) return;
                editorStore.beginTransaction();
                animated.forEach((s) => editorStore.updateState(s.id, { speed: value }));
                editorStore.endTransaction();
              }}
            />
          </FieldRow>
        </Section>
      )}
      <Section title="Delete">
        <button className="btn" onClick={() => editorStore.deleteGraphSelection()}>
          Borrar los estados
        </button>
      </Section>
    </>
  );
}

/** Varias transiciones: lo común (duración, interpolación, Allow Exit). Las condiciones y el exit time se editan de una en una. */
function MultiTransitionInspector({ layer, transitionIds }: { layer: StateMachineLayer; transitionIds: string[] }) {
  const transitions = layer.transitions.filter((t) => transitionIds.includes(t.id));
  if (transitions.length === 0) return null;
  const duration = commonValue(transitions.map((t) => t.duration.value));
  const unit = commonValue(transitions.map((t) => t.duration.unit));
  const interpolation = commonValue(transitions.map((t) => EASING_PRESETS.find((p) => JSON.stringify(p.interpolation) === JSON.stringify(t.interpolation))?.id ?? 'custom'));
  const allowExit = commonValue(transitions.map((t) => t.allowExitDuringTransition === true));
  const update = (patch: Parameters<typeof editorStore.updateTransition>[1]) => editorStore.updateTransitions(transitionIds, patch);
  return (
    <>
      <Section title="Transitions" hint="Solo se muestra lo común a todas las transiciones seleccionadas">
        <p style={{ margin: 0, fontSize: 15 }}>{transitions.length} transiciones seleccionadas</p>
        <p className="eyebrow" style={{ marginTop: 8 }}>Las condiciones y el exit time se editan de una en una</p>
      </Section>
      <Section title="Timing">
        <FieldRow label={LABELS.transitionDuration}>
          <div className="sm-amount">
            <NumberField
              value={duration.value}
              mixed={duration.mixed}
              decimals={0}
              min={0}
              title="Duration"
              label="Duration"
              onChange={(value, transient) => !transient && update({ duration: { value: Math.max(0, Math.round(value)), unit: unit.mixed ? 'ms' : unit.value } })}
            />
            <Segmented<TimeAmount['unit'] | 'mixed'>
              value={unit.mixed ? 'mixed' : unit.value}
              options={[
                { id: 'ms', label: 'ms', hint: 'Milisegundos' },
                { id: 'percent', label: '%', hint: 'Porcentaje de la animación del estado origen' },
              ]}
              onChange={(next) => next !== 'mixed' && update({ duration: { value: duration.value, unit: next } })}
            />
          </div>
        </FieldRow>
        <FieldRow label={LABELS.transitionInterpolation}>
          <select
            className="select"
            aria-label="Interpolation"
            value={interpolation.mixed ? 'mixed' : interpolation.value}
            onChange={(event) => {
              const preset = EASING_PRESETS.find((p) => p.id === event.target.value);
              if (preset) update({ interpolation: preset.interpolation });
            }}
          >
            {interpolation.mixed && <option value="mixed">Mixto</option>}
            {!interpolation.mixed && interpolation.value === 'custom' && <option value="custom">Cubic (personalizada)</option>}
            {TRANSITION_EASING_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </FieldRow>
        <label className="checkbox" title={LABELS.allowExit.hint}>
          <input
            type="checkbox"
            aria-label="Allow Exit During Transition"
            ref={(input) => {
              if (input) input.indeterminate = allowExit.mixed;
            }}
            checked={allowExit.value && !allowExit.mixed}
            onChange={(event) => update({ allowExitDuringTransition: event.target.checked || undefined })}
          />
          {LABELS.allowExit.text}
        </label>
      </Section>
      <Section title="Delete">
        <button className="btn" onClick={() => editorStore.deleteGraphSelection()}>
          Borrar las transiciones (Supr)
        </button>
      </Section>
    </>
  );
}

/** Estados y transiciones mezclados: solo el resumen y borrar. */
function MixedGraphInspector({ states, transitions }: { states: number; transitions: number }) {
  return (
    <>
      <Section title="Selección" hint="Estados y transiciones a la vez">
        <p style={{ margin: 0, fontSize: 15 }}>
          {states} {states === 1 ? 'estado' : 'estados'}, {transitions} {transitions === 1 ? 'transición' : 'transiciones'}
        </p>
        <p className="eyebrow" style={{ marginTop: 8 }}>Selecciona solo estados o solo transiciones para editar lo común. Entry, Any State y Exit no se borran</p>
      </Section>
      <Section title="Delete">
        <button className="btn" onClick={() => editorStore.deleteGraphSelection()}>
          Borrar la selección (Supr)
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
  const selectedStates = useEditor((s) => s.graphStates);
  const selectedTransitions = useEditor((s) => s.graphTransitions);
  if (!machine || !layer || !selection) return null;
  const several = selection.kind !== 'listener' && selectedStates.length + selectedTransitions.length > 1;
  return (
    <aside className="inspector" aria-label={LABELS.inspector.text}>
      {several && selectedTransitions.length === 0 && <MultiStateInspector layer={layer} stateIds={selectedStates} />}
      {several && selectedStates.length === 0 && <MultiTransitionInspector layer={layer} transitionIds={selectedTransitions} />}
      {several && selectedStates.length > 0 && selectedTransitions.length > 0 && <MixedGraphInspector states={selectedStates.length} transitions={selectedTransitions.length} />}
      {!several && selection.kind === 'state' && <StateInspector layer={layer} stateId={selection.id} />}
      {!several && selection.kind === 'transition' && <TransitionInspector machine={machine} layer={layer} transitionId={selection.id} />}
      {selection.kind === 'listener' && <ListenerInspector machine={machine} listenerId={selection.id} />}
    </aside>
  );
}
