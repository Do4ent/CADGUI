import {useId, useState} from 'react';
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
  signedDepth?: number;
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

const capLabels: Record<HoleParams['role'], string> = {
  'start-cap': 'Начальная грань',
  'end-cap': 'Конечная грань',
};

const previewStyle = {width: '100%', minWidth: 0, height: 128, overflow: 'hidden',
  border: '1px solid var(--line, #8994a3)'};
const millimetres = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 10});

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
    style={previewStyle}>
    <g transform="scale(1 -1)">
      <polygon points={outline.map(point => point.join(',')).join(' ')}
        fill="currentColor" fillOpacity={0.06} stroke="currentColor" strokeOpacity={0.65}
        vectorEffect="non-scaling-stroke" />
      {hole && <circle cx={hole.x} cy={hole.y} r={hole.diameter / 2}
        fill="#258db4" fillOpacity={0.2} stroke="#258db4" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
    </g>
  </svg>;
}

function HoleSection({target, role, hole}: {
  target: HoleTarget;
  role: HoleParams['role'];
  hole?: HoleParams;
}) {
  const descriptionId = useId();
  const xs = target.outline?.map(([x]) => x) ?? [];
  const left = Math.min(...xs);
  const stockWidth = Math.max(...xs) - left;
  const top = 15;
  const bottom = 65;
  const stockLeft = 10;
  const stockRight = 170;
  const entryAtTop = (role === 'end-cap') === ((target.signedDepth ?? target.thickness) > 0);
  const scaleX = (x: number) => stockLeft + (x - left) / stockWidth * (stockRight - stockLeft);
  let stock = `M${stockLeft},${top} H${stockRight} V${bottom} H${stockLeft} Z`;
  let bore: string | undefined;
  if (hole && stockWidth > 0) {
    const boreLeft = scaleX(hole.x - hole.diameter / 2);
    const boreRight = scaleX(hole.x + hole.diameter / 2);
    const boreEnd = top + hole.depth / target.thickness * (bottom - top);
    if (hole.through) {
      stock = `M${stockLeft},${top} H${boreLeft} V${bottom} H${stockLeft} Z M${boreRight},${top} H${stockRight} V${bottom} H${boreRight} Z`;
      bore = `M${boreLeft},${top} V${bottom} M${boreRight},${top} V${bottom}`;
    } else {
      stock = `M${stockLeft},${top} H${boreLeft} V${boreEnd} H${boreRight} V${top} H${stockRight} V${bottom} H${stockLeft} Z`;
      bore = `M${boreLeft},${top} V${boreEnd} H${boreRight} V${top}`;
    }
  }
  const annotations = [capLabels[role]];
  if (hole) {
    annotations.push(`Глубина: ${millimetres.format(hole.depth)} мм`, hole.through
      ? 'Сквозной выход' : `Остаток дна: ${millimetres.format(target.thickness - hole.depth)} мм`);
  }

  return <svg role="img" aria-label="Разрез отверстия" aria-describedby={descriptionId}
    data-hole-section viewBox="0 0 180 128" style={previewStyle}>
    <desc id={descriptionId}>{annotations.join('. ')}</desc>
    <g transform={entryAtTop ? undefined : `translate(0 ${top + bottom}) scale(1 -1)`}>
      <path d={stock} fill="currentColor" fillOpacity={0.06} stroke="currentColor" strokeOpacity={0.65} />
      {bore && <path d={bore} fill="none" stroke="#258db4" strokeWidth={2} />}
      <path d={`M${stockLeft},${top - 5} H${stockRight}`} fill="none" stroke="#258db4" strokeDasharray="4 3" />
    </g>
    <g fill="currentColor" fontSize="12" aria-hidden="true">
      {annotations.map((label, index) => <text key={label} x={10} y={87 + 16 * index}>{label}</text>)}
    </g>
  </svg>;
}

export function HoleDialog({targets, initial, busy, error, validate, onConfirm, onCancel}: HoleDialogProps) {
  const [featureId, setFeatureId] = useState(initial?.featureId ?? targets[0]?.id ?? '');
  const [role, setRole] = useState<HoleParams['role']>(initial?.role ?? 'end-cap');
  const [through, setThrough] = useState(initial?.through === true);
  const target = targets.find(item => item.id === featureId);
  const [values, setValues] = useState(() => initial ? {
    x: String(initial.x),
    y: String(initial.y),
    diameter: String(initial.diameter),
    depth: initial.through ? defaultDimensions(target).depth : String(initial.depth),
  } : defaultDimensions(targets[0]));

  const parse = (key: keyof typeof values) => values[key].trim().replace(',', '.');
  const visibleDimensions = dimensions.filter(({key}) => key !== 'depth' || !through);
  const dimensionErrors = visibleDimensions.map(({key, rules}) => validateNumber(parse(key), rules));
  const params: HoleParams = {
    featureId,
    role,
    x: Number(parse('x')),
    y: Number(parse('y')),
    diameter: Number(parse('diameter')),
    depth: through ? target?.thickness ?? 0 : Number(parse('depth')),
    ...(through ? {through: true} : {}),
  };
  const invalidDimensions = dimensionErrors.some(Boolean);
  const validationError = !target ? 'Выберите выдавливание.' : invalidDimensions ? '' : validate(params);
  const unchanged = initial !== undefined && role === initial.role && through === (initial.through === true) &&
    visibleDimensions.every(({key}) => params[key] === initial[key]);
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
          <option value="start-cap">{capLabels['start-cap']}</option>
          <option value="end-cap">{capLabels['end-cap']}</option>
        </ParameterSelect>
      <ParameterSelect label="Тип отверстия" icon="profile" value={through ? 'through' : 'blind'}
        onChange={event => setThrough(event.target.value === 'through')}>
        <option value="blind">Глухое</option>
        <option value="through">Сквозное</option>
      </ParameterSelect>
      {visibleDimensions.map(({key, label, icon}, index) =>
        <ParameterField key={key} label={label} icon={icon} value={values[key]}
          onChange={value => setValues(previous => ({...previous, [key]: value}))}
          error={target ? dimensionErrors[index] : undefined}/>)}
    </fieldset>
    {target && <div style={{display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8}}>
      {!!target.outline?.length && <HolePreview outline={target.outline} hole={previewHole} />}
      <HoleSection target={target} role={role} hole={invalidDimensions || validationError ? undefined : params} />
    </div>}
    {validationError && <div className="bc-parameter-error" role="alert">{validationError}</div>}
    {error && error !== validationError && <div className="bc-parameter-error" role="alert">{error}</div>}
    {busy && <div role="status">Выполняется построение…</div>}
  </Dialog>;
}
