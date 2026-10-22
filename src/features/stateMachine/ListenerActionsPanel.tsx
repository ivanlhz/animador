import type { AlignTargetAction, InputChangeAction, ListenerAction, ListenerActionDraft, StateMachine, StateMachineListener, ViewModelChangeAction } from '../../model/types';
import { findProperty } from '../../model/viewModel';
import { editorStore, useEditor, useViewModelProperties } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { Icon } from '../common/icons';
import { useDropdown } from '../common/useDropdown';
import { PropertyValueField } from '../data/PropertyValueField';
import { NumberField } from '../inspector/fields';
import { NodeSelect } from '../inspector/NodeSelect';

type InputKind = 'true' | 'false' | 'toggle' | 'number' | 'fire';

const INPUT_KIND_LABELS: Record<InputKind, string> = { true: '= true', false: '= false', toggle: 'Toggle', number: '= valor', fire: 'Fire' };

function inputKind(action: InputChangeAction): InputKind {
  if (action.type === 'setBoolean') return action.value ? 'true' : 'false';
  if (action.type === 'toggleBoolean') return 'toggle';
  return action.type === 'setNumber' ? 'number' : 'fire';
}

function inputAction(inputId: string, kind: InputKind, number = 0): ListenerActionDraft {
  if (kind === 'true' || kind === 'false') return { inputId, type: 'setBoolean', value: kind === 'true' };
  if (kind === 'toggle') return { inputId, type: 'toggleBoolean' };
  return kind === 'number' ? { inputId, type: 'setNumber', value: number } : { inputId, type: 'fireTrigger' };
}

/** Input Change (deprecated en Rive): input y cambio. */
function InputChangeRow({ machine, listener, action }: { machine: StateMachine; listener: StateMachineListener; action: InputChangeAction }) {
  const set = (draft: ListenerActionDraft) => editorStore.setListenerAction(listener.id, action.id, draft);
  const kindsFor = (inputId: string): InputKind[] => {
    const type = machine.inputs.find((i) => i.id === inputId)?.type;
    return type === 'boolean' ? ['true', 'false', 'toggle'] : type === 'number' ? ['number'] : ['fire'];
  };
  return (
    <>
      <span className="sm-action__kind sm-action__kind--deprecated" title={LABELS.inputChange.hint}>
        {LABELS.inputChange.text}
      </span>
      <select className="select" aria-label="Input que cambia" value={action.inputId} onChange={(event) => set(inputAction(event.target.value, kindsFor(event.target.value)[0]))}>
        {machine.inputs.map((input) => (
          <option key={input.id} value={input.id}>
            {input.name}
          </option>
        ))}
      </select>
      {kindsFor(action.inputId).length > 1 ? (
        <select className="select" aria-label="Cambio" value={inputKind(action)} onChange={(event) => set(inputAction(action.inputId, event.target.value as InputKind))}>
          {kindsFor(action.inputId).map((kind) => (
            <option key={kind} value={kind}>
              {INPUT_KIND_LABELS[kind]}
            </option>
          ))}
        </select>
      ) : action.type === 'setNumber' ? (
        <NumberField value={action.value} decimals={2} onChange={(value, transient) => !transient && set(inputAction(action.inputId, 'number', value))} />
      ) : (
        <span className="sm-condition__trigger">Fire</span>
      )}
    </>
  );
}

/** View Model Change: propiedad y lo que se hace con ella (fijar, alternar o disparar). */
function ViewModelChangeRow({ listener, action }: { listener: StateMachineListener; action: ViewModelChangeAction }) {
  const properties = useViewModelProperties();
  const document = useEditor((s) => s.history.present);
  const property = findProperty(document, action.propertyId)?.property;
  const set = (draft: ListenerActionDraft) => editorStore.setListenerAction(listener.id, action.id, draft);
  return (
    <>
      <span className="sm-action__kind" title={LABELS.viewModelChange.hint}>
        {LABELS.viewModelChange.text}
      </span>
      <select className="select" aria-label="Propiedad que cambia" value={action.propertyId} onChange={(event) => editorStore.setListenerActionProperty(listener.id, action.id, event.target.value)}>
        {properties.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
        {property && !properties.some((p) => p.id === property.id) && <option value={property.id}>{`${property.name} (otro View Model)`}</option>}
      </select>
      {property?.type === 'boolean' && (
        <select
          className="select"
          aria-label="Cambio"
          value={action.type === 'toggleProperty' ? 'toggle' : String(action.type === 'setProperty' && action.value === true)}
          onChange={(event) => set(event.target.value === 'toggle' ? { propertyId: property.id, type: 'toggleProperty' } : { propertyId: property.id, type: 'setProperty', value: event.target.value === 'true' })}
        >
          <option value="true">= true</option>
          <option value="false">= false</option>
          <option value="toggle">Toggle</option>
        </select>
      )}
      {property && property.type !== 'boolean' && property.type !== 'trigger' && action.type === 'setProperty' && (
        <PropertyValueField property={property} value={action.value} label="Valor" onChange={(value, transient) => !transient && set({ propertyId: property.id, type: 'setProperty', value })} />
      )}
      {property?.type === 'trigger' && <span className="sm-condition__trigger">Fire</span>}
    </>
  );
}

/** Align Target: lleva el nodo al puntero (en el espacio de su padre); Preserve offset solo suma lo que se mueve el puntero. */
function AlignTargetRow({ listener, action }: { listener: StateMachineListener; action: AlignTargetAction }) {
  const set = (patch: Partial<AlignTargetAction>) => editorStore.setListenerAction(listener.id, action.id, { ...action, ...patch });
  return (
    <>
      <span className="sm-action__kind" title={LABELS.alignTarget.hint}>
        {LABELS.alignTarget.text}
      </span>
      <NodeSelect label="Target de Align Target" value={action.targetId} onChange={(targetId) => set({ targetId })} />
      <label className="checkbox" title={LABELS.preserveOffset.hint}>
        <input type="checkbox" aria-label="Preserve offset" checked={action.preserveOffset} onChange={(event) => set({ preserveOffset: event.target.checked })} />
        {LABELS.preserveOffset.text}
      </label>
    </>
  );
}

function ActionRow({ machine, listener, action }: { machine: StateMachine; listener: StateMachineListener; action: ListenerAction }) {
  return (
    <div className="sm-condition sm-action" data-action-id={action.id}>
      {action.type === 'alignTarget' ? (
        <AlignTargetRow listener={listener} action={action} />
      ) : 'propertyId' in action ? (
        <ViewModelChangeRow listener={listener} action={action} />
      ) : (
        <InputChangeRow machine={machine} listener={listener} action={action} />
      )}
      <button className="tree__toggle sm-icon-action" title="Quitar la acción" aria-label="Quitar la acción" onClick={() => editorStore.removeListenerAction(listener.id, action.id)}>
        <Icon name="trash" size={13} />
      </button>
    </div>
  );
}

/** Panel bajo el Graph con las acciones del listener seleccionado (como en Rive: + en el panel bajo el State Machine Graph). */
export function ListenerActionsPanel({ machine, listener }: { machine: StateMachine; listener: StateMachineListener }) {
  const menu = useDropdown<HTMLDivElement>();
  const add = (kind: 'viewModel' | 'input' | 'alignTarget') => {
    editorStore.addListenerAction(listener.id, kind);
    menu.setOpen(false);
  };
  return (
    <section className="sm-actions" aria-label={`${LABELS.actions.text} de ${listener.name}`}>
      <header className="sm-actions__header">
        <strong title={LABELS.actions.hint}>{LABELS.actions.text}</strong>
        <span className="list-row__meta">{listener.name}</span>
        <div className="menu" ref={menu.ref}>
          <button className="tree__toggle sm-icon-action" aria-label="Añadir acción" aria-expanded={menu.open} title="Nueva acción" onClick={menu.toggle}>
            <Icon name="plus" size={14} />
          </button>
          {menu.open && (
            <div ref={menu.menuRef} className="menu__list sm-actions__menu" role="menu" style={menu.menuStyle}>
              <button className="menu__item" role="menuitem" onClick={() => add('viewModel')}>
                {LABELS.viewModelChange.text}
                <small>{LABELS.viewModelChange.hint}</small>
              </button>
              <button className="menu__item" role="menuitem" onClick={() => add('alignTarget')}>
                {LABELS.alignTarget.text}
                <small>{LABELS.alignTarget.hint}</small>
              </button>
              <button className="menu__item" role="menuitem" onClick={() => add('input')}>
                {LABELS.inputChange.text}
                <small>{LABELS.inputChange.hint}</small>
              </button>
            </div>
          )}
        </div>
      </header>
      <div className="sm-actions__list">
        {listener.actions.length === 0 && <p className="empty">Sin acciones. Pulsa + y elige View Model Change para cambiar una propiedad del View Model.</p>}
        {listener.actions.map((action) => (
          <ActionRow key={action.id} machine={machine} listener={listener} action={action} />
        ))}
      </div>
    </section>
  );
}
