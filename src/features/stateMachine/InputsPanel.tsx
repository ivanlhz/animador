import { useState } from 'react';
import type { InputType, StateMachine, StateMachineInput } from '../../model/types';
import { editorStore, useEditor } from '../../store/useEditor';
import { Icon } from '../common/icons';
import { useDropdown } from '../common/useDropdown';
import { NumberField } from '../inspector/fields';

const TYPES: { type: InputType; label: string; hint: string }[] = [
  { type: 'boolean', label: 'Boolean', hint: 'Verdadero o falso (hover, activo...)' },
  { type: 'number', label: 'Number', hint: 'Un número (nivel, índice...)' },
  { type: 'trigger', label: 'Trigger', hint: 'Un disparo que se consume en el frame (press, tap...)' },
];

const TYPE_MARK: Record<InputType, string> = { boolean: 'B', number: '#', trigger: 'T' };

/** Valor de un input: el por defecto al editar, el vivo mientras la máquina se reproduce. */
function InputValueControl({ input, live }: { input: StateMachineInput; live: boolean | number | undefined }) {
  const playing = live !== undefined;
  if (input.type === 'trigger') {
    return (
      <button className="btn sm-input__fire" disabled={!playing} title={playing ? 'Disparar el trigger' : 'Se dispara durante Play SM'} onClick={() => editorStore.fireLiveTrigger(input.id)}>
        <Icon name="bolt" size={13} />
        Fire
      </button>
    );
  }
  if (input.type === 'boolean') {
    const checked = playing ? Boolean(live) : input.defaultValue;
    return (
      <input
        type="checkbox"
        aria-label={`${input.name}: ${playing ? 'valor en vivo' : 'valor por defecto'}`}
        title={playing ? 'Valor en vivo' : 'Valor por defecto'}
        checked={checked}
        onChange={(event) => (playing ? editorStore.setLiveInput(input.id, event.target.checked) : editorStore.setInputDefault(input.id, event.target.checked))}
      />
    );
  }
  const value = playing ? Number(live) : input.defaultValue;
  return (
    <div className="sm-input__number" title={playing ? 'Valor en vivo' : 'Valor por defecto'}>
      <NumberField value={value} decimals={2} onChange={(v, transient) => (playing ? editorStore.setLiveInput(input.id, v) : !transient && editorStore.setInputDefault(input.id, v))} />
    </div>
  );
}

export function InputsPanel({ machine }: { machine: StateMachine }) {
  const menu = useDropdown<HTMLDivElement>();
  const liveInputs = useEditor((s) => (s.smPlayback?.machineId === machine.id ? s.smPlayback.snapshot.inputs : null));
  const [renaming, setRenaming] = useState<string | null>(null);

  return (
    <div className="panel panel--flush sm-side">
      <div className="panel__toolbar">
        <div className="menu" ref={menu.ref}>
          <button className="btn" aria-expanded={menu.open} title="Nuevo input" onClick={menu.toggle}>
            + Input
          </button>
          {menu.open && (
            <div ref={menu.menuRef} className="menu__list" role="menu" style={menu.menuStyle}>
              {TYPES.map((item) => (
                <button
                  key={item.type}
                  className="menu__item"
                  role="menuitem"
                  onClick={() => {
                    editorStore.addInput(item.type);
                    menu.setOpen(false);
                  }}
                >
                  {item.label}
                  <small>{item.hint}</small>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {machine.inputs.length === 0 && <p className="empty">Sin inputs. Rive los marca como legacy: para lo nuevo usa la pestaña Data (View Models). + Input sigue sirviendo para los tutoriales antiguos.</p>}
      {machine.inputs.map((input) => (
        <div key={input.id} className="list-row sm-input" data-input-name={input.name}>
          <span className={`sm-input__type sm-input__type--${input.type}`} title={TYPES.find((t) => t.type === input.type)!.label}>
            {TYPE_MARK[input.type]}
          </span>
          <div className="sm-input__name" onDoubleClick={() => setRenaming(input.id)} title="Doble clic para renombrar">
            {renaming === input.id ? (
              <input
                autoFocus
                aria-label="Nombre del input"
                defaultValue={input.name}
                onBlur={(event) => {
                  editorStore.renameInput(input.id, event.target.value);
                  setRenaming(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
                  if (event.key === 'Escape') setRenaming(null);
                }}
              />
            ) : (
              <span className="list-row__name">{input.name}</span>
            )}
          </div>
          <InputValueControl input={input} live={liveInputs?.[input.id]} />
          <button className="tree__toggle tree__action" title="Borrar el input (y sus condiciones y acciones)" aria-label={`Borrar ${input.name}`} onClick={() => editorStore.deleteInput(input.id)}>
            <Icon name="trash" size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
