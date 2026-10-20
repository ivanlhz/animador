import { useState } from 'react';
import { VIEW_MODEL_PROPERTY_TYPES, type PropertyValue, type ViewModel, type ViewModelProperty, type ViewModelPropertyType } from '../../model/types';
import { propertyValue } from '../../model/viewModel';
import { editorStore, useActiveArtboard, useEditor } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { Icon } from '../common/icons';
import { useDropdown } from '../common/useDropdown';
import { PropertyValueField } from './PropertyValueField';

const TYPE_INFO: Record<ViewModelPropertyType, { label: string; mark: string; hint: string }> = {
  boolean: { label: 'Boolean', mark: 'B', hint: 'Verdadero o falso (isHover, activo...)' },
  number: { label: 'Number', mark: '#', hint: 'Un número (nivel, progreso...)' },
  string: { label: 'String', mark: 'S', hint: 'Un texto' },
  trigger: { label: 'Trigger', mark: 'T', hint: 'Un disparo que se consume en el frame (click, tap...)' },
  enum: { label: 'Enum', mark: 'E', hint: 'Una opción de una lista' },
};

/** Texto que se renombra con doble clic (Enter guarda, Esc cancela). */
function RenamableName({ name, label, onRename }: { name: string; label: string; onRename: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  if (!editing) {
    return (
      <span className="list-row__name" onDoubleClick={() => setEditing(true)} title="Doble clic para renombrar">
        {name}
      </span>
    );
  }
  return (
    <input
      autoFocus
      aria-label={label}
      defaultValue={name}
      onBlur={(event) => {
        onRename(event.target.value);
        setEditing(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') setEditing(false);
      }}
    />
  );
}

function AddPropertyMenu({ viewModel }: { viewModel: ViewModel }) {
  const menu = useDropdown<HTMLDivElement>('right');
  return (
    <div className="menu" ref={menu.ref}>
      <button className="tree__toggle data-vm__add" aria-expanded={menu.open} aria-label={`${LABELS.addViewModelProperty.text} a ${viewModel.name}`} title={LABELS.addViewModelProperty.hint} onClick={menu.toggle}>
        <Icon name="plus" size={14} />
      </button>
      {menu.open && (
        <div ref={menu.menuRef} className="menu__list" role="menu" style={menu.menuStyle}>
          {VIEW_MODEL_PROPERTY_TYPES.map((type) => (
            <button
              key={type}
              className="menu__item"
              role="menuitem"
              onClick={() => {
                editorStore.addViewModelProperty(viewModel.id, type);
                menu.setOpen(false);
              }}
            >
              {TYPE_INFO[type].label}
              <small>{TYPE_INFO[type].hint}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Fila de una propiedad: tipo, nombre, valor (de la instancia activa o en vivo) y borrar. */
function PropertyRow({ property, value, assigned, playing }: { property: ViewModelProperty; value: PropertyValue | undefined; assigned: boolean; playing: boolean }) {
  const info = TYPE_INFO[property.type];
  const valueLabel = `${property.name}: ${playing ? 'valor en vivo' : 'valor de la instancia'}`;
  return (
    <div className="data-property" data-property-name={property.name}>
      <div className="list-row data-property__row">
        <span className={`sm-input__type sm-input__type--${property.type}`} title={info.label}>
          {info.mark}
        </span>
        <div className="sm-input__name">
          <RenamableName name={property.name} label="Nombre de la propiedad" onRename={(name) => editorStore.renameViewModelProperty(property.id, name)} />
        </div>
        {assigned &&
          (property.type === 'trigger' ? (
            <button className="btn sm-input__fire" disabled={!playing} title={playing ? 'Disparar el trigger' : 'Se dispara con la State Machine en reproducción (Play SM)'} onClick={() => editorStore.firePropertyTrigger(property.id)}>
              <Icon name="bolt" size={13} />
              Fire
            </button>
          ) : (
            <div className={`data-property__value data-property__value--${property.type}`} title={playing ? 'Valor en vivo' : 'Valor de la instancia activa'}>
              <PropertyValueField property={property} value={value} label={valueLabel} booleanAs="checkbox" onChange={(next, transient) => editorStore.setPropertyValue(property.id, next, { transient })} />
            </div>
          ))}
        <button className="tree__toggle tree__action" title="Borrar la propiedad (y las condiciones y acciones que la usan)" aria-label={`Borrar ${property.name}`} onClick={() => editorStore.deleteViewModelProperty(property.id)}>
          <Icon name="trash" size={13} />
        </button>
      </div>
      {property.type === 'enum' && (
        <input
          key={property.options.join('|')}
          className="select data-property__options"
          aria-label={`Opciones de ${property.name}`}
          title="Opciones del Enum separadas por comas"
          defaultValue={property.options.join(', ')}
          onBlur={(event) => editorStore.setEnumOptions(property.id, event.target.value.split(','))}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
        />
      )}
    </div>
  );
}

function InstanceBar({ viewModel, activeInstanceId }: { viewModel: ViewModel; activeInstanceId: string }) {
  const [renaming, setRenaming] = useState(false);
  const active = viewModel.instances.find((i) => i.id === activeInstanceId) ?? viewModel.instances[0];
  return (
    <div className="data-vm__instance" title={LABELS.viewModelInstance.hint}>
      <span className="data-vm__label">{LABELS.viewModelInstance.text}</span>
      {renaming ? (
        <input
          autoFocus
          className="select"
          aria-label="Nombre de la instancia"
          defaultValue={active.name}
          onBlur={(event) => {
            editorStore.renameViewModelInstance(active.id, event.target.value);
            setRenaming(false);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') setRenaming(false);
          }}
        />
      ) : (
        <select className="select" aria-label="Instancia activa" value={active.id} onChange={(event) => editorStore.selectViewModelInstance(event.target.value)} onDoubleClick={() => setRenaming(true)}>
          {viewModel.instances.map((instance) => (
            <option key={instance.id} value={instance.id}>
              {instance.name}
            </option>
          ))}
        </select>
      )}
      <button className="tree__toggle sm-icon-action" title="Nueva instancia" aria-label="Nueva instancia" onClick={() => editorStore.addViewModelInstance(viewModel.id)}>
        <Icon name="plus" size={13} />
      </button>
      <button className="tree__toggle sm-icon-action" title="Renombrar la instancia" aria-label="Renombrar la instancia" onClick={() => setRenaming(true)}>
        <Icon name="pen" size={13} />
      </button>
      <button className="tree__toggle sm-icon-action" title="Borrar la instancia" aria-label="Borrar la instancia" disabled={viewModel.instances.length <= 1} onClick={() => editorStore.deleteViewModelInstance(active.id)}>
        <Icon name="trash" size={13} />
      </button>
    </div>
  );
}

/** Pestaña Data de la Sidebar: View Models, sus propiedades y los valores de la instancia activa del artboard. */
export function DataPanel() {
  const viewModels = useEditor((s) => s.history.present.viewModels);
  const artboard = useActiveArtboard();
  const liveValues = useEditor((s) => s.smPlayback?.snapshot.properties ?? null);
  const menu = useDropdown<HTMLDivElement>();

  return (
    <div className="panel panel--flush data-panel">
      <div className="panel__toolbar">
        <div className="menu" ref={menu.ref}>
          <button className="btn" aria-expanded={menu.open} aria-label="Añadir a Data" title="Nuevo View Model" onClick={menu.toggle}>
            <Icon name="plus" size={14} />
          </button>
          {menu.open && (
            <div ref={menu.menuRef} className="menu__list" role="menu" style={menu.menuStyle}>
              <button
                className="menu__item"
                role="menuitem"
                onClick={() => {
                  editorStore.addViewModel();
                  menu.setOpen(false);
                }}
              >
                {LABELS.addViewModel.text}
                <small>{LABELS.addViewModel.hint}</small>
              </button>
            </div>
          )}
        </div>
      </div>
      {viewModels.length === 0 && <p className="empty">Sin View Models. Crea uno con + &gt; View Model y añade propiedades para usarlas en las condiciones y en los listeners.</p>}
      {viewModels.map((viewModel) => {
        const assigned = artboard.viewModelId === viewModel.id;
        const instance = viewModel.instances.find((i) => i.id === artboard.viewModelInstanceId) ?? viewModel.instances[0];
        return (
          <section key={viewModel.id} className="data-vm" data-view-model-name={viewModel.name}>
            <div className="list-row data-vm__header">
              <span className="list-row__icon">
                <Icon name="data" size={15} />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <RenamableName name={viewModel.name} label="Nombre del View Model" onRename={(name) => editorStore.renameViewModel(viewModel.id, name)} />
                <div className="list-row__meta">
                  {assigned ? (
                    `${artboard.name} · ${viewModel.properties.length} ${viewModel.properties.length === 1 ? 'propiedad' : 'propiedades'}`
                  ) : (
                    <button className="link-button" onClick={() => editorStore.assignViewModel(viewModel.id)} title={`Usarlo en ${artboard.name}`}>
                      Sin asignar · Asignar a {artboard.name}
                    </button>
                  )}
                </div>
              </div>
              <AddPropertyMenu viewModel={viewModel} />
              <button className="tree__toggle tree__action" title="Borrar el View Model" aria-label={`Borrar ${viewModel.name}`} onClick={() => window.confirm(`¿Borrar "${viewModel.name}" y las condiciones y acciones que usan sus propiedades?`) && editorStore.deleteViewModel(viewModel.id)}>
                <Icon name="trash" size={13} />
              </button>
            </div>
            {assigned && <InstanceBar viewModel={viewModel} activeInstanceId={instance.id} />}
            {viewModel.properties.length === 0 && <p className="empty">Sin propiedades. Pulsa + ({LABELS.addViewModelProperty.text}).</p>}
            {viewModel.properties.map((property) => (
              <PropertyRow
                key={property.id}
                property={property}
                assigned={assigned}
                playing={assigned && liveValues !== null}
                value={assigned && liveValues ? liveValues[property.id] : propertyValue(property, instance)}
              />
            ))}
          </section>
        );
      })}
    </div>
  );
}
