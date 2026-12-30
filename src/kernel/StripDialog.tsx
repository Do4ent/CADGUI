import {useLayoutEffect, useRef, useState} from 'react';
import {Dialog, ParameterField, validateNumber, type NumberRules} from '../components/dialog/index';
import type {TechnicalIconKind} from '../components/icons/TechnicalIcon';
import {MAX_STRIP_BENDS, stripMetrics, type StripParameters} from './sheetStrip';
import {checkStripClearance} from './stripClearance';
import './sheetDialog.css';
import './stripDialog.css';

type StripBend = StripParameters['bends'][number];
type StripDimensions = Omit<StripParameters, 'bends' | 'flat'>;
type Draft<T> = Record<keyof T, string>;

interface Field<T> {
  name: keyof T;
  label: string;
  icon: TechnicalIconKind;
  help: string;
  unit?: string;
  rules?: NumberRules;
}

const dimensions: NumberRules = {min: 0.01, max: 100000};
const stripFields: Field<StripDimensions>[] = [
  {name: 'width', label: 'Ширина листа', icon: 'profile', help: 'Размер вдоль осей сгибов', unit: 'мм'},
  {name: 'thickness', label: 'Толщина листа', icon: 'thickness', help: 'Постоянная толщина материала', unit: 'мм'},
  {name: 'inlet', label: 'Длина первого участка', icon: 'length', help: 'От первого торца до начала первого сгиба по касательной', unit: 'мм'},
  {name: 'kFactor', label: 'K-фактор (ANSI)', icon: 'material', help: 'Доля толщины от внутренней поверхности до нейтрального слоя', rules: {min: 0, max: 1}},
];

const bendFields: Field<StripBend>[] = [
  {name: 'radius', label: 'Радиус сгиба', icon: 'length', help: 'Радиус по внутренней поверхности листа', unit: 'мм'},
  {name: 'angle', label: 'Угол сгиба', icon: 'angle', help: 'Знак задаёт направление сгиба, модуль угла от 1° до 180°', unit: '°'},
  {name: 'straight', label: 'Длина прямого участка', icon: 'length', help: 'От конца сгиба до следующего сгиба или торца по касательной', unit: 'мм'},
];

const defaultBend: StripBend = {radius: 4, angle: 90, straight: 30};
const defaultParameters: StripParameters = {
  width: 50, thickness: 2, inlet: 60, kFactor: 0.4,
  bends: [defaultBend, {radius: 4, angle: -90, straight: 40}],
  flat: false,
};
const formatMetric = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 8});

function createDraft<T>(values: T, fields: Field<T>[]): Draft<T> {
  return Object.fromEntries(fields.map(({name}) => [name, String(values[name])])) as Draft<T>;
}

function readDraft<T>(draft: Draft<T>, fields: Field<T>[]) {
  const values = fields.map(({name, rules}) => {
    const value = draft[name].trim().replace(',', '.');
    const error = name === 'angle'
      ? validateNumber(value) ?? validateNumber(String(Math.abs(Number(value))), {min: 1, max: 180})
      : validateNumber(value, rules ?? dimensions);
    return {name, value, error};
  });
  const errors = Object.fromEntries(values.map(({name, error}) => [name, error])) as Partial<Record<keyof T, string>>;
  const parameters = values.some(({error}) => error)
    ? undefined
    : Object.fromEntries(values.map(({name, value}) => [name, Number(value)])) as T;
  return {errors, parameters};
}

function FlatPreview({width, metrics}: {width: number; metrics: ReturnType<typeof stripMetrics>}) {
  const frameWidth = 340;
  const frameHeight = 88;
  const padding = 8;
  const scale = Math.min((frameWidth - 2 * padding) / metrics.flatLength, (frameHeight - 2 * padding) / width);
  const length = metrics.flatLength * scale;
  const height = width * scale;
  const left = (frameWidth - length) / 2;
  const top = (frameHeight - height) / 2;

  return <figure className="sheet-dialog-preview">
    <svg role="img" aria-label="Предпросмотр развёртки" viewBox={`0 0 ${frameWidth} ${frameHeight}`}>
      <rect className="sheet-dialog-outline" x={left} y={top} width={length} height={height} />
      {metrics.bendCenters.map(position => {
        const center = left + position * scale;
        return <line key={position} className="sheet-dialog-center"
          x1={center} x2={center} y1={top} y2={top + height} />;
      })}
    </svg>
    <figcaption><span className="sheet-dialog-key-center">Оси сгибов</span></figcaption>
  </figure>;
}

function BendFields({draft, index, errors, canRemove, onChange, onRemove}: {
  draft: Draft<StripBend>;
  index: number;
  errors: Partial<Record<keyof StripBend, string>>;
  canRemove: boolean;
  onChange: (name: keyof StripBend, value: string) => void;
  onRemove: () => void;
}) {
  return <fieldset className="sheet-dialog-fields strip-dialog-bend">
    <legend>Сгиб {index + 1}</legend>
    {bendFields.map(({name, label, icon, help, unit}) =>
      <ParameterField key={name} label={label} icon={icon} help={help} unit={unit}
        value={draft[name]} error={errors[name]} onChange={value => onChange(name, value)} />
    )}
    <button className="strip-dialog-list-action" type="button" onClick={onRemove} disabled={!canRemove}>
      Удалить сгиб
    </button>
  </fieldset>;
}

export function StripDialog({initial, onCancel, onConfirm, busy, error}: {
  initial?: StripParameters;
  onCancel: () => void;
  onConfirm: (parameters: StripParameters) => void;
  busy: boolean;
  error?: string;
}) {
  const start = initial ?? defaultParameters;
  const [draft, setDraft] = useState(() => createDraft<StripDimensions>(start, stripFields));
  const [bends, setBends] = useState(() => start.bends.map((bend, id) => ({id, draft: createDraft(bend, bendFields)})));
  const nextBendId = useRef(start.bends.length);
  const addButton = useRef<HTMLButtonElement>(null);
  const focusAddButton = useRef(false);
  useLayoutEffect(() => {
    if (focusAddButton.current) {
      focusAddButton.current = false;
      addButton.current?.focus();
    }
  }, [bends.length]);
  const strip = readDraft(draft, stripFields);
  const parsedBends = bends.map(bend => readDraft(bend.draft, bendFields));

  let parameters: StripParameters | undefined;
  let metrics: ReturnType<typeof stripMetrics> | undefined;
  let validationError: string | undefined;
  const validBends = parsedBends.flatMap(bend => bend.parameters ?? []);
  if (strip.parameters && validBends.length === bends.length) {
    const candidate = {
      ...strip.parameters,
      bends: validBends,
      flat: start.flat,
    };
    try {
      const candidateMetrics = stripMetrics(candidate);
      checkStripClearance(candidate);
      metrics = candidateMetrics;
      parameters = candidate;
    } catch (issue) {
      validationError = issue instanceof Error ? issue.message : 'Некорректные параметры детали';
    }
  }

  return <Dialog open title={initial ? 'Редактировать многосгибную деталь' : 'Создать многосгибную деталь'}
    onCancel={onCancel} confirmDisabled={busy || !parameters}
    confirmLabel={initial ? 'Сохранить' : 'Создать'}
    onConfirm={() => { if (!busy && parameters) onConfirm(parameters); }}>
    <fieldset className="sheet-dialog-fields" disabled={busy} aria-label="Параметры листа">
      {stripFields.map(({name, label, icon, help, unit}) =>
        <ParameterField key={name} label={label} icon={icon} help={help} unit={unit}
          value={draft[name]} error={strip.errors[name]}
          onChange={value => setDraft(previous => ({...previous, [name]: value}))} />
      )}
    </fieldset>
    <fieldset className="sheet-dialog-fields" disabled={busy} aria-label="Последовательность сгибов">
      {bends.map(({id, draft: bendDraft}, index) =>
        <BendFields key={id} draft={bendDraft} index={index} errors={parsedBends[index].errors}
          canRemove={bends.length > 1}
          onChange={(name, value) => setBends(previous => previous.map(bend =>
            bend.id === id ? {...bend, draft: {...bend.draft, [name]: value}} : bend
          ))}
          onRemove={() => {
            focusAddButton.current = true;
            setBends(previous => previous.filter(bend => bend.id !== id));
          }} />
      )}
      <button ref={addButton} className="strip-dialog-list-action" type="button"
        disabled={bends.length >= MAX_STRIP_BENDS} onClick={() => {
          const bend = {id: nextBendId.current++, draft: createDraft(defaultBend, bendFields)};
          setBends(previous => [...previous, bend]);
        }}>Добавить сгиб</button>
    </fieldset>
    {validationError && <p className="bc-parameter-error sheet-dialog-message" role="alert">{validationError}</p>}
    {error && <p className="bc-parameter-error sheet-dialog-message" role="alert">{error}</p>}
    {busy && <p className="sheet-dialog-message" role="status">Построение многосгибной детали…</p>}
    {parameters && metrics && <FlatPreview width={parameters.width} metrics={metrics} />}
    <dl className="sheet-dialog-metrics" aria-live="polite">
      <dt>Длина развёртки</dt>
      <dd>{metrics ? `${formatMetric.format(metrics.flatLength)} мм` : '—'}</dd>
      <dt>Объём детали</dt>
      <dd>{metrics ? `${formatMetric.format(metrics.volume)} мм³` : '—'}</dd>
    </dl>
  </Dialog>;
}
