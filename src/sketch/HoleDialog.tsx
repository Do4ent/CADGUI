import {useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import {ParameterField} from '../components/dialog/ParameterField';
import {validateNumber} from '../components/dialog/validation';
import {ParameterSelect} from '../components/dialog/ParameterSelect';
import type {HoleParams} from './hole';

interface HoleTarget {
  id: string;
  name: string;
  x: number;
  y: number;
  thickness: number;
  /** Ordered vertices of the stock boundary in world XY. */
  outline?: readonly (readonly [number, number])[];
}

export interface HoleDialogProps {
  targets: readonly HoleTarget[];
  initial?: HoleParams;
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

function defaultDimensions(target?: HoleTarget) {
  return {
    x: target ? String(target.x) : '',
    y: target ? String(target.y) : '',
    diameter: '2',
    depth: target ? String(Math.abs(target.thickness) / 2) : '',
  };
}

function HolePreview({outline, hole}: {
  outline: NonNullable<HoleTarget['outline']>;
  hole?: Pick<HoleParams, 'x' | 'y' | 'diameter'>;
}) {
  const xs = outline.map(([x]) => x);
  const ys = outline.map(([, y]) => y);
  const left = Math.min(...xs);
  const bottom = Math.min(...ys);
  const top = Math.max(...ys);
  const width = Math.max(...xs) - left;
  const height = top - bottom;
  const padding = Math.max(width, height) * 0.08;
  const viewBox = [left - padding, -top - padding, width + 2 * padding, height + 2 * padding].join(' ');

  return <svg role="img" aria-label="Вид отверстия в плоскости XY" data-hole-preview viewBox={viewBox}
    style={{width: '100%', height: 128, overflow: 'hidden', border: '1px solid var(--line, #8994a3)'}}>
    <g transform="scale(1 -1)">
      <polygon points={outline.map(point => point.join(',')).join(' ')}
        fill="currentColor" fillOpacity={0.06} stroke="currentColor" strokeOpacity={0.65}
        vectorEffect="non-scaling-stroke" />
      {hole && <circle cx={hole.x} cy={hole.y} r={hole.diameter / 2}
        fill="#258db4" fillOpacity={0.2} stroke="#258db4" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
    </g>
  </svg>;
}

export function HoleDialog({targets, initial, busy, error, validate, onConfirm, onCancel}: HoleDialogProps) {
  const [featureId, setFeatureId] = useState(initial?.featureId ?? targets[0]?.id ?? '');
  const [role, setRole] = useState<HoleParams['role']>(initial?.role ?? 'end-cap');
  const [values, setValues] = useState(() => initial ? {
    x: String(initial.x),
    y: String(initial.y),
    diameter: String(initial.diameter),
    depth: String(initial.depth),
  } : defaultDimensions(targets[0]));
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
  const invalidDimensions = dimensionErrors.some(Boolean);
  const validationError = !target ? 'Выберите выдавливание.' : invalidDimensions ? '' : validate(params);
  const unchanged = initial !== undefined && role === initial.role &&
    dimensions.every(({key}) => params[key] === initial[key]);
  const canConfirm = !busy && !validationError && !invalidDimensions && !unchanged;
  const [xError, yError, diameterError] = dimensionErrors;
  const previewHole = xError || yError || diameterError ? undefined : params;

  return <Dialog open title={initial ? 'Изменить отверстие' : 'Отверстие'} onCancel={onCancel} confirmDisabled={!canConfirm}
    onConfirm={() => { if (canConfirm) onConfirm(params); }}>
    <fieldset disabled={busy} aria-busy={busy}
      style={{display: 'grid', gap: 8, minWidth: 0, margin: 0, padding: 0, border: 0}}>
      <ParameterSelect label="Выдавливание" icon="profile" value={target?.id ?? ''} required disabled={initial !== undefined}
          onChange={initial ? undefined : event => {
            const nextId = event.target.value;
            setFeatureId(nextId);
            setValues(defaultDimensions(targets.find(item => item.id === nextId)));
          }}>
          {!target && <option value="">Выберите выдавливание</option>}
          {targets.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </ParameterSelect>
      <ParameterSelect label="Опорная грань" icon="direction" value={role}
          onChange={event => setRole(event.target.value === 'start-cap' ? 'start-cap' : 'end-cap')}>
          <option value="start-cap">Начальная грань</option>
          <option value="end-cap">Конечная грань</option>
        </ParameterSelect>
      {dimensions.map(({key, label, icon}, index) =>
        <ParameterField key={key} label={label} icon={icon} value={values[key]}
          onChange={value => setValues(previous => ({...previous, [key]: value}))}
          error={target ? dimensionErrors[index] : undefined}/>)}
    </fieldset>
    {!!target?.outline?.length && <HolePreview outline={target.outline} hole={previewHole} />}
    {validationError && <div className="bc-parameter-error" role="alert">{validationError}</div>}
    {error && error !== validationError && <div className="bc-parameter-error" role="alert">{error}</div>}
    {busy && <div role="status">Выполняется построение…</div>}
  </Dialog>;
}
