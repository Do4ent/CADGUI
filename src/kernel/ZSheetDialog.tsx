import {useState} from 'react';
import {Dialog, ParameterField, validateNumber, type NumberRules} from '../components/dialog/index';
import type {TechnicalIconKind} from '../components/icons/TechnicalIcon';
import {defaultSheet} from './sheetParameters';
import {zSheetMetrics, type ZSheetParameters} from './sheetZ';
import './sheetDialog.css';

interface ZSheetField {
  name: keyof ZSheetParameters;
  label: string;
  icon: TechnicalIconKind;
  help: string;
  unit?: string;
  rules?: NumberRules;
}

const dimensions: NumberRules = {min: 0.01, max: 100000};
const fields: ZSheetField[] = [
  {name: 'width', label: 'Ширина листа', icon: 'profile', help: 'Размер вдоль оси гиба', unit: 'мм'},
  {name: 'thickness', label: 'Толщина листа', icon: 'thickness', help: 'Постоянная толщина материала', unit: 'мм'},
  {name: 'radius', label: 'Внутренний радиус гиба', icon: 'length', help: 'Радиус по внутренней поверхности листа', unit: 'мм'},
  {name: 'angle', label: 'Угол гиба', icon: 'angle', help: 'Одинаковый угол двух гибов в противоположных направлениях', unit: '°', rules: {min: 1, max: 90}},
  {name: 'inlet', label: 'Длина первого участка', icon: 'length', help: 'От первого торца до начала гиба по касательной', unit: 'мм'},
  {name: 'web', label: 'Длина стенки', icon: 'length', help: 'Расстояние между точками касания двух гибов', unit: 'мм'},
  {name: 'outlet', label: 'Длина второго участка', icon: 'length', help: 'От конца гиба до второго торца по касательной', unit: 'мм'},
  {name: 'kFactor', label: 'K-фактор (ANSI)', icon: 'material', help: 'Доля толщины от внутренней поверхности до нейтрального слоя', rules: {min: 0, max: 1}},
];

const formatMetric = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 8});

function millimeters(value: number | undefined) {
  return value === undefined ? '—' : `${formatMetric.format(value)} мм`;
}

function createDraft(parameters: ZSheetParameters) {
  return Object.fromEntries(fields.map(({name}) => [name, String(parameters[name])]));
}

function readDraft(draft: Record<string, string>) {
  const values = fields.map(({name, rules}) => {
    const value = draft[name].trim().replace(',', '.');
    return {name, value, error: validateNumber(value, rules ?? dimensions)};
  });
  const errors = Object.fromEntries(values.map(({name, error}) => [name, error]));
  if (values.some(({error}) => error)) return {errors};

  try {
    const parameters = Object.fromEntries(values.map(({name, value}) => [name, Number(value)])) as ZSheetParameters;
    return {errors, parameters, metrics: zSheetMetrics(parameters)};
  } catch (issue) {
    return {errors, error: issue instanceof Error ? issue.message : 'Некорректные параметры Z-профиля'};
  }
}

function FlatPreview({parameters, metrics}: {
  parameters: ZSheetParameters;
  metrics: ReturnType<typeof zSheetMetrics>;
}) {
  const frameWidth = 340;
  const frameHeight = 88;
  const padding = 8;
  const scale = Math.min((frameWidth - 2 * padding) / metrics.flatLength, (frameHeight - 2 * padding) / parameters.width);
  const length = metrics.flatLength * scale;
  const width = parameters.width * scale;
  const left = (frameWidth - length) / 2;
  const top = (frameHeight - width) / 2;
  const allowanceWidth = metrics.allowancePerBend * scale;

  return <figure className="sheet-dialog-preview">
    <svg role="img" aria-label="Предпросмотр развёртки" viewBox={`0 0 ${frameWidth} ${frameHeight}`}>
      <rect className="sheet-dialog-outline" x={left} y={top} width={length} height={width} />
      {metrics.bendCenters.map(position => {
        const center = left + position * scale;
        return <g key={position}>
          <rect className="sheet-dialog-allowance" x={center - allowanceWidth / 2} y={top}
            width={allowanceWidth} height={width} />
          <line className="sheet-dialog-center" x1={center} x2={center} y1={top} y2={top + width} />
        </g>;
      })}
    </svg>
    <figcaption>
      <span className="sheet-dialog-key-allowance">Зоны гибов</span>
      <span className="sheet-dialog-key-center">Оси гибов</span>
    </figcaption>
  </figure>;
}

export function ZSheetDialog({initial, onCancel, onConfirm, busy, error}: {
  initial?: ZSheetParameters;
  onCancel: () => void;
  onConfirm: (parameters: ZSheetParameters) => void;
  busy: boolean;
  error?: string;
}) {
  const [draft, setDraft] = useState(() => createDraft(initial ?? {...defaultSheet(), web: 30}));
  const {parameters, metrics, errors, error: validationError} = readDraft(draft);

  return <Dialog open title={initial ? 'Редактировать Z-профиль' : 'Создать Z-профиль'}
    onCancel={onCancel} confirmDisabled={busy || !parameters}
    confirmLabel={initial ? 'Сохранить' : 'Создать'}
    onConfirm={() => { if (!busy && parameters) onConfirm(parameters); }}>
    <fieldset className="sheet-dialog-fields" disabled={busy} aria-label="Параметры Z-профиля">
      {fields.map(({name, label, icon, help, unit}) =>
        <ParameterField key={name} label={label} icon={icon} help={help} unit={unit}
          value={draft[name]} error={errors[name]}
          onChange={value => setDraft(previous => ({...previous, [name]: value}))} />
      )}
    </fieldset>
    {validationError && <p className="bc-parameter-error sheet-dialog-message" role="alert">{validationError}</p>}
    {error && <p className="bc-parameter-error sheet-dialog-message" role="alert">{error}</p>}
    {busy && <p className="sheet-dialog-message" role="status">Построение Z-профиля…</p>}
    {parameters && metrics && <FlatPreview parameters={parameters} metrics={metrics} />}
    <dl className="sheet-dialog-metrics" aria-live="polite">
      <dt>Длина развёртки</dt>
      <dd>{millimeters(metrics?.flatLength)}</dd>
      <dt>Припуск на каждый гиб</dt>
      <dd>{millimeters(metrics?.allowancePerBend)}</dd>
      <dt title="Расстояние от первого торца развёртки">Положение первой оси гиба</dt>
      <dd>{millimeters(metrics?.bendCenters[0])}</dd>
      <dt title="Расстояние от первого торца развёртки">Положение второй оси гиба</dt>
      <dd>{millimeters(metrics?.bendCenters[1])}</dd>
    </dl>
  </Dialog>;
}
