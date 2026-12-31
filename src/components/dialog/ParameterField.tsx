import { useId } from 'react';
import { TechnicalIcon, type TechnicalIconKind } from '../icons/TechnicalIcon';

export interface ParameterFieldProps {
  label: string;
  icon: TechnicalIconKind;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  inputMode?: 'decimal' | 'text';
  unit?: string;
  error?: string;
  help?: string;
}

export function ParameterField({ label, icon, value, onChange, required = true, inputMode = 'decimal', unit, error, help }: ParameterFieldProps) {
  const id = useId();
  const descriptionId = `${id}-description`;
  const unitId = `${id}-unit`;
  const describedBy = [unit && unitId, (error || help) && descriptionId].filter(Boolean).join(' ');
  return <div className="bc-parameter">
    <label htmlFor={id} title={help}><span aria-hidden="true"><TechnicalIcon kind={icon} size={18} /></span>{label}</label>
    <div className="bc-parameter-input">
      <input id={id} type="text" inputMode={inputMode} value={value} required={required}
        aria-invalid={Boolean(error)} aria-describedby={describedBy || undefined}
        onChange={event => onChange(event.target.value)} />
      {unit && <span className="bc-parameter-unit" id={unitId}>{unit}</span>}
    </div>
    {(error || help) && <div id={descriptionId} className={error ? 'bc-parameter-error' : 'bc-parameter-help'} role={error ? 'alert' : undefined}>
      {error || help}
    </div>}
  </div>;
}
