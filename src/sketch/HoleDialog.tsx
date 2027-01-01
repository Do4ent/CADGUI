import {useId, useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import {ParameterField} from '../components/dialog/ParameterField';
import {validateNumber} from '../components/dialog/validation';
import {ParameterSelect} from '../components/dialog/ParameterSelect';
import {TechnicalIcon} from '../components/icons/TechnicalIcon';
import {countersinkHeight} from '../kernel/countersink';
import type {HoleParams} from './hole';
import {metricThreads, threadLabel} from './thread';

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

const positiveDimension = {min: 0, exclusiveMin: true};
const dimensions = [
  {key: 'x', label: 'Центр X (мм)', icon: 'direction', rules: {}},
  {key: 'y', label: 'Центр Y (мм)', icon: 'direction', rules: {}},
  {key: 'diameter', label: 'Диаметр (мм)', icon: 'length', rules: positiveDimension},
  {key: 'depth', label: 'Глубина (мм)', icon: 'thickness', rules: positiveDimension},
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
  hole?: Pick<HoleParams, 'x' | 'y' | 'diameter' | 'countersink' | 'counterbore'>;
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

  const recess = hole?.countersink ?? hole?.counterbore;

  return <svg role="img" aria-label="Вид отверстия в плоскости XY" data-hole-preview viewBox={viewBox}
    style={previewStyle}>
    <g transform="scale(1 -1)">
      <polygon points={outline.map(point => point.join(',')).join(' ')}
        fill="currentColor" fillOpacity={0.06} stroke="currentColor" strokeOpacity={0.65}
        vectorEffect="non-scaling-stroke" />
      {hole && recess && <circle cx={hole.x} cy={hole.y} r={recess.diameter / 2}
        fill="#258db4" fillOpacity={0.12} stroke="#258db4" vectorEffect="non-scaling-stroke" />}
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
  let threadExtent: string | undefined;
  if (hole && stockWidth > 0) {
    const boreLeft = scaleX(hole.x - hole.diameter / 2);
    const boreRight = scaleX(hole.x + hole.diameter / 2);
    const boreEnd = top + hole.depth / target.thickness * (bottom - top);
    const recess = hole.countersink ?? hole.counterbore;
    const mouthRadius = (recess?.diameter ?? hole.diameter) / 2;
    const mouthLeft = scaleX(hole.x - mouthRadius);
    const mouthRight = scaleX(hole.x + mouthRadius);
    const recessDepth = hole.countersink
      ? countersinkHeight(hole.diameter, hole.countersink)
      : hole.counterbore?.depth ?? 0;
    const recessEnd = top + recessDepth / target.thickness * (bottom - top);
    if (hole.thread) {
      const threadEnd = recessEnd + hole.thread.depth / target.thickness * (bottom - top);
      threadExtent = `M${boreLeft - 3},${recessEnd} V${threadEnd} H${boreLeft} M${boreRight + 3},${recessEnd} V${threadEnd} H${boreRight}`;
    }
    const leftWall = hole.counterbore
      ? `V${recessEnd} H${boreLeft} V${boreEnd}`
      : `L${boreLeft},${recessEnd} V${boreEnd}`;
    const rightWall = hole.counterbore
      ? `V${recessEnd} H${boreRight} V${boreEnd}`
      : `L${boreRight},${recessEnd} V${boreEnd}`;
    const rightWallReversed = hole.counterbore
      ? `V${recessEnd} H${mouthRight} V${top}`
      : `V${recessEnd} L${mouthRight},${top}`;
    if (hole.through) {
      stock = `M${stockLeft},${top} H${mouthLeft} ${leftWall} H${stockLeft} Z M${mouthRight},${top} H${stockRight} V${bottom} H${boreRight} ${rightWallReversed} Z`;
      bore = `M${mouthLeft},${top} ${leftWall} M${mouthRight},${top} ${rightWall}`;
    } else {
      const cavity = `${leftWall} H${boreRight} ${rightWallReversed}`;
      stock = `M${stockLeft},${top} H${mouthLeft} ${cavity} H${stockRight} V${bottom} H${stockLeft} Z`;
      bore = `M${mouthLeft},${top} ${cavity}`;
    }
  }
  const annotations = [capLabels[role]];
  if (hole) {
    annotations.push(`Глубина: ${millimetres.format(hole.depth)} мм`, hole.through
      ? 'Сквозной выход' : `Остаток дна: ${millimetres.format(target.thickness - hole.depth)} мм`);
  }
  if (hole?.thread) annotations.push(`Резьба ${threadLabel(hole.thread)}`);
  const previewHeight = hole?.thread ? 144 : 128;

  return <svg role="img" aria-label="Разрез отверстия" aria-describedby={descriptionId}
    data-hole-section viewBox={`0 0 180 ${previewHeight}`} style={{...previewStyle, height: previewHeight}}>
    <desc id={descriptionId}>{annotations.join('. ')}</desc>
    <g transform={entryAtTop ? undefined : `translate(0 ${top + bottom}) scale(1 -1)`}>
      <path d={stock} fill="currentColor" fillOpacity={0.06} stroke="currentColor" strokeOpacity={0.65} />
      {bore && <path d={bore} fill="none" stroke="#258db4" strokeWidth={2} />}
      {threadExtent && <path d={threadExtent} data-hole-thread-extent fill="none" stroke="currentColor"
        strokeDasharray="3 2" />}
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
  const [hasThread, setHasThread] = useState(initial?.thread !== undefined);
  const [threadSize, setThreadSize] = useState(initial?.thread?.size ?? 'M3');
  const [threadDepth, setThreadDepth] = useState(String(initial?.thread?.depth ?? 1));
  const [threadHand, setThreadHand] = useState<'left' | 'right'>(initial?.thread?.hand ?? 'right');
  const [recessType, setRecessType] = useState<'countersink' | 'counterbore' | undefined>(
    initial?.countersink ? 'countersink' : initial?.counterbore ? 'counterbore' : undefined,
  );
  const hasCountersink = recessType === 'countersink';
  const hasCounterbore = recessType === 'counterbore';
  const [sinkDiameter, setSinkDiameter] = useState(String(initial?.countersink?.diameter ?? 4));
  const [sinkAngle, setSinkAngle] = useState(String(initial?.countersink?.angle ?? 90));
  const [counterboreDiameter, setCounterboreDiameter] = useState(String(initial?.counterbore?.diameter ?? 4));
  const [counterboreDepth, setCounterboreDepth] = useState(String(initial?.counterbore?.depth ?? 1));
  const target = targets.find(item => item.id === featureId);
  const [values, setValues] = useState(() => initial ? {
    x: String(initial.x),
    y: String(initial.y),
    diameter: String(initial.diameter),
    depth: initial.through ? defaultDimensions(target).depth : String(initial.depth),
  } : defaultDimensions(targets[0]));

  const decimal = (value: string) => value.trim().replace(',', '.');
  const thread = hasThread
    ? {size: threadSize, depth: Number(decimal(threadDepth)), hand: threadHand}
    : undefined;
  const threadDepthError = thread && validateNumber(decimal(threadDepth), positiveDimension);
  const threadDrill = hasThread ? metricThreads.find(({size}) => size === threadSize)?.drill : undefined;
  const parse = (key: keyof typeof values) => key === 'diameter' && threadDrill !== undefined
    ? String(threadDrill) : decimal(values[key]);
  const countersink = hasCountersink
    ? {diameter: Number(decimal(sinkDiameter)), angle: Number(decimal(sinkAngle))}
    : undefined;
  const sinkDiameterError = countersink && validateNumber(decimal(sinkDiameter), positiveDimension);
  const sinkAngleError = countersink && (validateNumber(decimal(sinkAngle), positiveDimension)
    ?? (countersink.angle >= 180 ? 'Значение должно быть меньше 180' : undefined));
  const counterbore = hasCounterbore
    ? {diameter: Number(decimal(counterboreDiameter)), depth: Number(decimal(counterboreDepth))}
    : undefined;
  const counterboreDiameterError = counterbore && validateNumber(decimal(counterboreDiameter), positiveDimension);
  const counterboreDepthError = counterbore && validateNumber(decimal(counterboreDepth), positiveDimension);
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
    ...(countersink ? {countersink} : {}),
    ...(counterbore ? {counterbore} : {}),
    ...(thread ? {thread} : {}),
  };
  const invalidDimensions = dimensionErrors.some(Boolean) || !!sinkDiameterError || !!sinkAngleError
    || !!counterboreDiameterError || !!counterboreDepthError || !!threadDepthError;
  const validationError = !target ? 'Выберите выдавливание.' : invalidDimensions ? '' : validate(params);
  const unchanged = initial !== undefined && featureId === initial.featureId &&
    role === initial.role && through === (initial.through === true) &&
    visibleDimensions.every(({key}) => params[key] === initial[key]) &&
    countersink?.diameter === initial.countersink?.diameter && countersink?.angle === initial.countersink?.angle &&
    counterbore?.diameter === initial.counterbore?.diameter && counterbore?.depth === initial.counterbore?.depth &&
    thread?.size === initial.thread?.size && thread?.depth === initial.thread?.depth && thread?.hand === initial.thread?.hand;
  const canConfirm = !busy && !validationError && !invalidDimensions && !unchanged;
  const [xError, yError, diameterError] = dimensionErrors;
  const previewHole = xError || yError || diameterError ? undefined : {
    ...params,
    countersink: !sinkDiameterError && !sinkAngleError && countersink && countersink.diameter > params.diameter
      ? countersink : undefined,
    counterbore: !counterboreDiameterError && counterbore && counterbore.diameter > params.diameter
      ? counterbore : undefined,
  };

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
      {visibleDimensions.map(({key, label, icon}, index) => hasThread && key === 'diameter' ?
        <fieldset key={key} disabled style={{minWidth: 0, margin: 0, padding: 0, border: 0}}>
          <ParameterField label={label} icon={icon} value={parse(key)} onChange={() => {}}
            help="Диаметр сверления определяется размером резьбы." />
        </fieldset> :
        <ParameterField key={key} label={label} icon={icon} value={values[key]}
          onChange={value => setValues(previous => ({...previous, [key]: value}))}
          error={target ? dimensionErrors[index] : undefined}/>)}
      <label style={{display: 'flex', alignItems: 'center', gap: 5}}>
        <input type="checkbox" checked={hasThread} onChange={event => setHasThread(event.target.checked)} />
        <span aria-hidden="true"><TechnicalIcon kind="profile" size={18}/></span>
        Резьба
      </label>
      {hasThread && <>
        <ParameterSelect label="Размер резьбы" icon="length" value={threadSize}
          onChange={event => setThreadSize(event.target.value)}>
          {metricThreads.map(({size}) => <option key={size} value={size}>{size}</option>)}
        </ParameterSelect>
        <ParameterField label="Глубина резьбы (мм)" icon="thickness" value={threadDepth}
          onChange={setThreadDepth} error={threadDepthError}
          help="Глубина отсчитывается от конца зенковки или цековки, если она задана." />
        <ParameterSelect label="Направление резьбы" icon="direction" value={threadHand}
          onChange={event => setThreadHand(event.target.value === 'left' ? 'left' : 'right')}>
          <option value="right">Правая</option>
          <option value="left">Левая</option>
        </ParameterSelect>
      </>}
      <label style={{display: 'flex', alignItems: 'center', gap: 5}}>
        <input type="checkbox" checked={hasCountersink} onChange={event => setRecessType(event.target.checked ? 'countersink' : undefined)}/>
        <span aria-hidden="true"><TechnicalIcon kind="angle" size={18}/></span>
        Зенковка
      </label>
      {hasCountersink && <>
        <ParameterField label="Диаметр зенковки (мм)" icon="length" value={sinkDiameter}
          onChange={setSinkDiameter} error={sinkDiameterError}/>
        <ParameterField label="Угол зенковки (°)" icon="angle" value={sinkAngle}
          onChange={setSinkAngle} error={sinkAngleError}/>
      </>}
      <label style={{display: 'flex', alignItems: 'center', gap: 5}}>
        <input type="checkbox" checked={hasCounterbore}
          onChange={event => setRecessType(event.target.checked ? 'counterbore' : undefined)}/>
        <span aria-hidden="true"><TechnicalIcon kind="profile" size={18}/></span>
        Цековка
      </label>
      {hasCounterbore && <>
        <ParameterField label="Диаметр цековки (мм)" icon="length" value={counterboreDiameter}
          onChange={setCounterboreDiameter} error={counterboreDiameterError}/>
        <ParameterField label="Глубина цековки (мм)" icon="thickness" value={counterboreDepth}
          onChange={setCounterboreDepth} error={counterboreDepthError}/>
      </>}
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
