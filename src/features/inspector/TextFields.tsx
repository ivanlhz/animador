import type { TextAlign, TextGeometry } from '../../model/types';
import { LABELS } from '../../ui/labels';
import { Icon } from '../common/icons';
import { FieldRow, NumberField, Segmented } from './fields';
import { useTextInspector, WEIGHT_NAMES } from './useTextInspector';

/** Valor de la entrada del desplegable que pide permiso y lista las fuentes del sistema. */
const SCAN_SYSTEM = '__scan-system-fonts__';

/** Campos de la sección Text: fuente, peso, tamaño, interlineado, espaciado, alineación y ancho. */
export function TextFields({ nodeId, geometry }: { nodeId: string; geometry: TextGeometry }) {
  const text = useTextInspector(nodeId, geometry);
  return (
    <>
      <FieldRow label={LABELS.font}>
        <div className="text-font">
          <select
            className="select"
            aria-label="Font"
            value={geometry.fontFamily}
            onChange={(event) => (event.target.value === SCAN_SYSTEM ? void text.scanSystemFonts() : text.chooseFamily(event.target.value))}
          >
            {text.missingFamily && <option value={geometry.fontFamily}>{geometry.fontFamily} (no disponible: Inter)</option>}
            {text.families.map((family) => (
              <option key={`${family.family}-${family.embedded}`} value={family.family}>
                {family.embedded ? `${family.family} (local)` : family.family}
              </option>
            ))}
            {text.systemFamilies.length > 0 && (
              <optgroup label="Sistema (OFL)">
                {text.systemFamilies.map((family) => (
                  <option key={family.family} value={family.family}>
                    {family.family}
                  </option>
                ))}
              </optgroup>
            )}
            <option value={SCAN_SYSTEM}>{text.systemScanning ? `Leyendo fuentes… ${text.systemScanning.done}/${text.systemScanning.total}` : LABELS.scanSystemFonts.text}</option>
          </select>
          <button type="button" className="icon-btn icon-btn--small" title={LABELS.loadFont.hint} aria-label={LABELS.loadFont.text} onClick={text.loadFont}>
            <Icon name="plus" size={15} />
          </button>
        </div>
      </FieldRow>
      <FieldRow label={LABELS.fontWeight}>
        <select className="select" aria-label="Weight" value={geometry.fontWeight} onChange={(event) => text.chooseWeight(Number(event.target.value))}>
          {text.weights.map((weight) => (
            <option key={weight} value={weight}>
              {weight} {WEIGHT_NAMES[weight] ?? ''}
            </option>
          ))}
        </select>
      </FieldRow>
      <FieldRow label={LABELS.fontSize}>
        <NumberField prefix="px" label="Font size" value={geometry.fontSize} min={1} onChange={(fontSize, t) => text.setStyle({ fontSize }, t)} />
      </FieldRow>
      <FieldRow label={LABELS.lineHeight}>
        <div className="text-line-height">
          <NumberField prefix="px" label="Line height" value={text.lineHeight} min={1} onChange={(lineHeight, t) => text.setStyle({ lineHeight }, t)} />
          <button
            type="button"
            className="text-auto"
            title={LABELS.lineHeightAuto.hint}
            aria-pressed={geometry.lineHeight === null}
            onClick={() => text.setStyle({ lineHeight: null })}
          >
            {LABELS.lineHeightAuto.text}
          </button>
        </div>
      </FieldRow>
      <FieldRow label={LABELS.letterSpacing}>
        <NumberField prefix="px" label="Letter spacing" value={geometry.letterSpacing} step={0.5} onChange={(letterSpacing, t) => text.setStyle({ letterSpacing }, t)} />
      </FieldRow>
      <FieldRow label={LABELS.textAlign}>
        <Segmented<TextAlign>
          value={geometry.align}
          options={[
            { id: 'left', label: 'Left', hint: 'Alinear a la izquierda' },
            { id: 'center', label: 'Center', hint: 'Centrar' },
            { id: 'right', label: 'Right', hint: 'Alinear a la derecha' },
          ]}
          onChange={(align) => text.setStyle({ align })}
        />
      </FieldRow>
      <FieldRow label={LABELS.textWidth}>
        <div className="text-width">
          <Segmented<'auto' | 'fixed'>
            value={geometry.width === null ? 'auto' : 'fixed'}
            options={[
              { id: 'auto', label: 'Auto', hint: 'La caja crece con el texto' },
              { id: 'fixed', label: 'Fixed', hint: 'Ancho fijo con ajuste de línea' },
            ]}
            onChange={text.setWidthMode}
          />
          {geometry.width !== null && <NumberField prefix="W" value={geometry.width} min={1} onChange={(width, t) => text.setStyle({ width }, t)} />}
        </div>
      </FieldRow>
    </>
  );
}
