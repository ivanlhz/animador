import { EASING_PRESETS } from '../../engine/easing';
import { ARTBOARD_PRESETS } from '../../model/factory';
import { editorStore, useActiveArtboard, useEditor } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { Icon } from '../common/icons';
import { ArtboardColors } from './ArtboardColors';
import { ColorField } from './ColorField';
import { AspectLock, FieldRow, NumberField } from './fields';

/** Sin selección: propiedades del artboard activo y del archivo, como en Rive. */
export function ArtboardInspector() {
  const artboard = useActiveArtboard();
  const defaultInterpolation = useEditor((s) => s.history.present.defaultInterpolation);
  const artboardCount = useEditor((s) => s.history.present.artboards.length);
  const viewModels = useEditor((s) => s.history.present.viewModels);
  const assigned = viewModels.find((vm) => vm.id === artboard.viewModelId);
  const update = (recipe: Parameters<typeof editorStore.updateActiveArtboard>[0], transient = false) => editorStore.updateActiveArtboard(recipe, { transient });
  const backgroundOn = artboard.backgroundEnabled !== false;
  const currentPreset = EASING_PRESETS.find((p) => JSON.stringify(p.interpolation) === JSON.stringify(defaultInterpolation))?.id ?? 'custom';

  return (
    <aside className="inspector" aria-label={LABELS.inspector.text}>
      <section className="inspector__section">
        <h3 className="section-title" title={LABELS.artboard.hint}>
          {LABELS.artboard.text}
        </h3>
        <FieldRow label="Name">
          <input
            className="select"
            key={artboard.id}
            defaultValue={artboard.name}
            onBlur={(event) => {
              const name = event.target.value.trim();
              if (name && name !== artboard.name) update((a) => (a.name = name));
            }}
            onKeyDown={(event) => event.key === 'Enter' && (event.target as HTMLInputElement).blur()}
          />
        </FieldRow>
        <FieldRow label={LABELS.size}>
          <div className="field-pair field-pair--lock">
            <NumberField prefix="W" value={artboard.width} decimals={0} min={1} onChange={(width, t) => editorStore.setArtboardSize('width', width, { transient: t })} />
            <NumberField prefix="H" value={artboard.height} decimals={0} min={1} onChange={(height, t) => editorStore.setArtboardSize('height', height, { transient: t })} />
            <AspectLock locked={artboard.lockAspect === true} onToggle={() => editorStore.setLockAspect(null, artboard.lockAspect !== true)} />
          </div>
        </FieldRow>
        <FieldRow label="Presets">
          <div className="chip-list">
            {ARTBOARD_PRESETS.map((preset) => (
              <button
                key={preset.id}
                className={`chip ${artboard.width === preset.width && artboard.height === preset.height ? 'btn--active' : ''}`}
                title={`${preset.width} × ${preset.height}`}
                onClick={() =>
                  update((a) => {
                    a.width = preset.width;
                    a.height = preset.height;
                  })
                }
              >
                {preset.label} {preset.width}×{preset.height}
              </button>
            ))}
          </div>
        </FieldRow>
        <FieldRow label={LABELS.background}>
          <div className="color-field">
            <button
              className={`icon-btn icon-btn--small ${backgroundOn ? '' : 'icon-btn--active'}`}
              aria-label={backgroundOn ? 'Quitar el fondo' : 'Poner el fondo'}
              aria-pressed={!backgroundOn}
              title={backgroundOn ? 'Quitar el Fill del fondo (transparente)' : 'Poner el Fill del fondo con su último color'}
              onClick={() =>
                update((a) => {
                  if (a.backgroundEnabled === false) {
                    a.backgroundEnabled = undefined;
                    if (a.background[3] <= 0) a.background = [a.background[0], a.background[1], a.background[2], 1];
                  } else {
                    a.backgroundEnabled = false;
                  }
                })
              }
            >
              <Icon name={backgroundOn ? 'eye' : 'eyeOff'} size={14} />
            </button>
            {backgroundOn ? (
              <ColorField value={artboard.background} onChange={(color, t) => update((a) => (a.background = color), t)} />
            ) : (
              <span className="empty">Sin fondo (transparente)</span>
            )}
          </div>
        </FieldRow>
        <FieldRow label={LABELS.viewModel}>
          <select className="select" aria-label="View Model del artboard" value={artboard.viewModelId ?? ''} onChange={(event) => editorStore.assignViewModel(event.target.value || null)}>
            <option value="">Ninguno</option>
            {viewModels.map((viewModel) => (
              <option key={viewModel.id} value={viewModel.id}>
                {viewModel.name}
              </option>
            ))}
          </select>
        </FieldRow>
        {assigned && (
          <FieldRow label={LABELS.viewModelInstance}>
            <select className="select" aria-label="Instancia del artboard" value={artboard.viewModelInstanceId ?? assigned.instances[0].id} onChange={(event) => editorStore.selectViewModelInstance(event.target.value)}>
              {assigned.instances.map((instance) => (
                <option key={instance.id} value={instance.id}>
                  {instance.name}
                </option>
              ))}
            </select>
          </FieldRow>
        )}
        <button className="btn" style={{ marginTop: 6 }} onClick={() => editorStore.requestFrameSelection()}>
          Encuadrar (F)
        </button>
        {artboardCount > 1 && (
          <button className="btn" style={{ marginTop: 6, marginLeft: 8 }} onClick={() => window.confirm(`¿Borrar ${artboard.name}?`) && editorStore.deleteArtboard(artboard.id)}>
            Borrar artboard
          </button>
        )}
      </section>

      <ArtboardColors />

      <section className="inspector__section">
        <h3 className="section-title" title={LABELS.file_props.hint}>
          {LABELS.file_props.text}
        </h3>
        <FieldRow label={LABELS.defaultInterpolation}>
          <select
            className="select"
            value={currentPreset}
            onChange={(event) => {
              const preset = EASING_PRESETS.find((p) => p.id === event.target.value);
              if (preset) editorStore.setDefaultInterpolation(preset.interpolation);
            }}
          >
            {currentPreset === 'custom' && <option value="custom">Cubic (personalizada)</option>}
            {EASING_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </FieldRow>
        <p className="empty">Selecciona una capa en el Stage o en Hierarchy para ver sus propiedades.</p>
      </section>
    </aside>
  );
}
