import {useState} from 'react';
import {Dialog, ParameterField, validateNumber, type NumberRules} from '../components/dialog/index';
import type {TechnicalIconKind} from '../components/icons/TechnicalIcon';
import {defaultSheet, sheetMetrics, validateSheet, type SheetParameters} from './sheetParameters';
import './sheetDialog.css';

interface SheetField {
  name: keyof SheetParameters;
  label: string;
  icon: TechnicalIconKind;
  help: string;
  unit?: string;
  rules?: NumberRules;
}

const dimensions: NumberRules = {min: 0.01, max: 100000};
const fields: SheetField[] = [
  {name: 'width', label: 'Ширина листа', icon: 'profile', help: 'Размер вдоль оси гиба', unit: 'мм'},
  {name: 'thickness', label: 'Толщина листа', icon: 'thickness', help: 'Постоянная толщина материала', unit: 'мм'},
  {name: 'radius', label: 'Внутренний радиус гиба', icon: 'length', help: 'Радиус по внутренней поверхности листа', unit: 'мм'},
  {name: 'angle', label: 'Угол гиба', icon: 'angle', help: 'Угол поворота от плоского положения', unit: '°', rules: {min: 1, max: 180}},
  {name: 'inlet', label: 'Длина первого участка', icon: 'length', help: 'От первого торца до начала гиба по касательной', unit: 'мм'},
  {name: 'outlet', label: 'Длина второго участка', icon: 'length', help: 'От конца гиба до второго торца по касательной', unit: 'мм'},
  {name: 'kFactor', label: 'K-фактор (ANSI)', icon: 'material', help: 'Доля толщины от внутренней поверхности до нейтрального слоя', rules: {min: 0, max: 1}},
];

const formatMetric = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 8});

function millimeters(value: number | undefined) {
  return value === undefined ? '—' : `${formatMetric.format(value)} мм`;
}

function createDraft(parameters: SheetParameters) {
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
    const parameters = validateSheet(Object.fromEntries(values.map(({name, value}) => [name, Number(value)])));
    return {errors, parameters};
  } catch (issue) {
    return {errors, error: issue instanceof Error ? issue.message : 'Некорректные параметры листа'};
  }
}

function FlatPreview({parameters, metrics}: {
  parameters: SheetParameters;
  metrics: ReturnType<typeof sheetMetrics>;
}) {
  const frameWidth = 340;
  const frameHeight = 88;
  const padding = 8;
  const scale = Math.min((frameWidth - 2 * padding) / metrics.flatLength, (frameHeight - 2 * padding) / parameters.width);
  const length = metrics.flatLength * scale;
  const width = parameters.width * scale;
  const left = (frameWidth - length) / 2;
  const top = (frameHeight - width) / 2;
  const center = left + metrics.bendCenter * scale;

  return <figure className="sheet-dialog-preview">
    <svg role="img" aria-label="Предпросмотр развёртки" viewBox={`0 0 ${frameWidth} ${frameHeight}`}>
      <rect className="sheet-dialog-outline" x={left} y={top} width={length} height={width} />
      <rect className="sheet-dialog-allowance" x={left + parameters.inlet * scale} y={top}
        width={metrics.allowance * scale} height={width} />
      <line className="sheet-dialog-center" x1={center} x2={center} y1={top} y2={top + width} />
    </svg>
    <figcaption>
      <span className="sheet-dialog-key-allowance">Зона гиба</span>
      <span className="sheet-dialog-key-center">Ось гиба</span>
    </figcaption>
  </figure>;
}

export function SheetDialog({initial, onCancel, onConfirm, busy, error}: {
  initial?: SheetParameters;
  onCancel: () => void;
  onConfirm: (parameters: SheetParameters) => void;
  busy: boolean;
  error?: string;
}) {
  const [draft, setDraft] = useState(() => createDraft(initial ?? defaultSheet()));
  const {parameters, errors, error: validationError} = readDraft(draft);
  const metrics = parameters && sheetMetrics(parameters);

  return <Dialog open title={initial ? 'Редактировать листовую деталь' : 'Создать листовую деталь'}
    onCancel={onCancel} confirmDisabled={busy || !parameters}
    confirmLabel={initial ? 'Сохранить' : 'Создать'}
    onConfirm={() => { if (!busy && parameters) onConfirm(parameters); }}>
    <fieldset className="sheet-dialog-fields" disabled={busy} aria-label="Параметры листовой детали">
      {fields.map(({name, label, icon, help, unit}) =>
        <ParameterField key={name} label={label} icon={icon} help={help} unit={unit}
          value={draft[name]} error={errors[name]}
          onChange={value => setDraft(previous => ({...previous, [name]: value}))} />
      )}
    </fieldset>
    {validationError && <p className="bc-parameter-error sheet-dialog-message" role="alert">{validationError}</p>}
    {error && <p className="bc-parameter-error sheet-dialog-message" role="alert">{error}</p>}
    {busy && <p className="sheet-dialog-message" role="status">Построение детали…</p>}
    {parameters && metrics && <FlatPreview parameters={parameters} metrics={metrics} />}
    <dl className="sheet-dialog-metrics" aria-live="polite">
      <dt>Длина развёртки</dt>
      <dd>{millimeters(metrics?.flatLength)}</dd>
      <dt>Припуск на гиб</dt>
      <dd>{millimeters(metrics?.allowance)}</dd>
      <dt title="Расстояние от первого торца развёртки">Положение оси гиба</dt>
      <dd>{millimeters(metrics?.bendCenter)}</dd>
    </dl>
  </Dialog>;
}
