import {useId, type SelectHTMLAttributes} from 'react';
import {TechnicalIcon, type TechnicalIconKind} from '../icons/TechnicalIcon';

interface ParameterSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  icon: TechnicalIconKind;
  help?: string;
  error?: string;
}

export function ParameterSelect({label, icon, help, error, children, ...props}: ParameterSelectProps) {
  const id = useId();
  const description = error || help;
  return <div className="bc-parameter">
    <label htmlFor={id}>
      <span aria-hidden="true"><TechnicalIcon kind={icon} size={18}/></span>{label}
    </label>
    <select {...props} className="bc-parameter-select" id={id} aria-invalid={Boolean(error)}
      aria-describedby={description ? id + '-description' : undefined}>{children}</select>
    {description && <div id={id + '-description'} role={error ? 'alert' : undefined}
      className={error ? 'bc-parameter-error' : 'bc-parameter-help'}>{description}</div>}
  </div>;
}
