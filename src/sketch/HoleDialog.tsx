import {useId, useState, type CSSProperties} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import {ParameterField} from '../components/dialog/ParameterField';
import {validateNumber} from '../components/dialog/validation';
import {TechnicalIcon} from '../components/icons/TechnicalIcon';
import type {HoleParams} from './hole';

interface HoleTarget {
  id: string;
  name: string;
  x: number;
  y: number;
  thickness: number;
}

export interface HoleDialogProps {
  targets: readonly HoleTarget[];
  busy: boolean;
  error: string;
  validate: (params: HoleParams) => string;
  onConfirm: (params: HoleParams) => void;
  onCancel: () => void;
}

const dimensions = [
  {key: 'x', label: 'Центр X (мм)', icon: 'direction', rules: {}},
  {key: 'y', label: 'Центр Y (мм)', icon: 'direction', rules: {}},
  {key: 'diameter', label: 'Диаметр (мм)', icon: 'length', rules: {min: 0, exclusiveMin: true}},
  {key: 'depth', label: 'Глубина (мм)', icon: 'thickness', rules: {min: 0, exclusiveMin: true}},
] as const;

const selectStyle: CSSProperties = {
  color: 'inherit',
  background: 'var(--panel, #fff)',
  border: '1px solid var(--line, #8994a3)',
  font: 'inherit',
  padding: '5px 8px',
  minWidth: 0,
};

function defaultDimensions(target?: HoleTarget) {
  return {
    x: target ? String(target.x) : '',
    y: target ? String(target.y) : '',
    diameter: '2',
    depth: target ? String(Math.abs(target.thickness) / 2) : '',
  };
}

export function HoleDialog({targets, busy, error, validate, onConfirm, onCancel}: HoleDialogProps) {
  const id = useId();
  const [featureId, setFeatureId] = useState(targets[0]?.id ?? '');
  const [role, setRole] = useState<HoleParams['role']>('end-cap');
  const [values, setValues] = useState(() => defaultDimensions(targets[0]));
  const target = targets.find(item => item.id === featureId);

  const parse = (key: keyof typeof values) => values[key].trim().replace(',', '.');
  const dimensionErrors = dimensions.map(({key, rules}) => validateNumber(parse(key), rules));
  const params: HoleParams = {
    featureId,
    role,
    x: Number(parse('x')),
    y: Number(parse('y')),
    diameter: Number(parse('diameter')),
    depth: Number(parse('depth')),
  };
  const validationError = !target ? 'Выберите выдавливание.' : dimensionErrors.some(Boolean) ? '' : validate(params);
  const canConfirm = !busy && !validationError && !dimensionErrors.some(Boolean);

  return <Dialog open title="Отверстие" onCancel={onCancel} confirmDisabled={!canConfirm}
    onConfirm={() => { if (canConfirm) onConfirm(params); }}>
    <fieldset disabled={busy} aria-busy={busy}
      style={{display: 'grid', gap: 8, minWidth: 0, margin: 0, padding: 0, border: 0}}>
      <div className="bc-parameter">
        <label htmlFor={`${id}-target`}>
          <span aria-hidden="true"><TechnicalIcon kind="profile" size={18}/></span>
          Выдавливание
        </label>
        <select id={`${id}-target`} style={selectStyle} value={target?.id ?? ''} required
          onChange={event => {
            const nextId = event.target.value;
            setFeatureId(nextId);
            setValues(defaultDimensions(targets.find(item => item.id === nextId)));
          }}>
          {!target && <option value="">Выберите выдавливание</option>}
          {targets.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </div>
      <div className="bc-parameter">
        <label htmlFor={`${id}-role`}>
          <span aria-hidden="true"><TechnicalIcon kind="direction" size={18}/></span>
          Опорная грань
        </label>
        <select id={`${id}-role`} style={selectStyle} value={role}
          onChange={event => setRole(event.target.value === 'start-cap' ? 'start-cap' : 'end-cap')}>
          <option value="start-cap">Начальная грань</option>
          <option value="end-cap">Конечная грань</option>
        </select>
      </div>
      {dimensions.map(({key, label, icon}, index) =>
        <ParameterField key={key} label={label} icon={icon} value={values[key]}
          onChange={value => setValues(previous => ({...previous, [key]: value}))}
          error={target ? dimensionErrors[index] : undefined}/>)}
    </fieldset>
    {validationError && <div className="bc-parameter-error" role="alert">{validationError}</div>}
    {error && error !== validationError && <div className="bc-parameter-error" role="alert">{error}</div>}
    {busy && <div role="status">Выполняется построение…</div>}
  </Dialog>;
}
