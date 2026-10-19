import type { PropertyValue, ViewModelProperty } from '../../model/types';
import { NumberField } from '../inspector/fields';

interface Props {
  property: ViewModelProperty;
  value: PropertyValue | undefined;
  label: string;
  onChange: (value: PropertyValue, transient: boolean) => void;
  /** Boolean como casilla (panel Data) o como desplegable true / false (condiciones y acciones). */
  booleanAs?: 'checkbox' | 'select';
}

/** Control del valor de una propiedad del View Model según su tipo. Un Trigger no tiene valor y no pinta nada. */
export function PropertyValueField({ property, value, label, onChange, booleanAs = 'select' }: Props) {
  switch (property.type) {
    case 'boolean':
      return booleanAs === 'checkbox' ? (
        <input type="checkbox" aria-label={label} checked={value === true} onChange={(event) => onChange(event.target.checked, false)} />
      ) : (
        <select className="select" aria-label={label} value={String(value === true)} onChange={(event) => onChange(event.target.value === 'true', false)}>
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      );
    case 'number':
      return <NumberField value={Number(value ?? 0)} decimals={2} title={label} label={label} onChange={(number, transient) => onChange(number, transient)} />;
    case 'string':
      return (
        <input
          key={String(value)}
          className="select"
          aria-label={label}
          defaultValue={String(value ?? '')}
          onBlur={(event) => event.target.value !== value && onChange(event.target.value, false)}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
        />
      );
    case 'enum':
      return (
        <select className="select" aria-label={label} value={String(value)} onChange={(event) => onChange(event.target.value, false)}>
          {property.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      );
    case 'trigger':
      return null;
  }
}
