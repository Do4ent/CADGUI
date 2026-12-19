import {useId, useState} from 'react';
import {Dialog, ParameterField, validateNumber} from '../components/dialog/index';
import {TechnicalIcon, type TechnicalIconKind} from '../components/icons/TechnicalIcon';
import {defaultTube, tubeMetrics, validateTube, type BentTube, type TubeParameters, type TubeReducer} from './tubeParameters';
import './tubeDialog.css';

type TubeKind = TubeParameters['kind'];

interface TubeField {
  name: Exclude<keyof BentTube | keyof TubeReducer, 'kind'>;
  label: string;
  icon: TechnicalIconKind;
  help: string;
  unit?: string;
}

const commonFields: TubeField[] = [
  {name: 'diameter', label: 'Наружный диаметр', icon: 'profile', help: 'Наружный диаметр входного сечения'},
  {name: 'wall', label: 'Толщина стенки', icon: 'thickness', help: 'Постоянная толщина стенки в радиальном направлении'},
];

const fields: Record<TubeKind, TubeField[]> = {
  bend: [
    ...commonFields,
    {name: 'radius', label: 'Радиус гиба', icon: 'length', help: 'Радиус дуги по оси трубы'},
    {name: 'angle', label: 'Угол гиба', icon: 'angle', help: 'Угол поворота оси трубы', unit: '°'},
    {name: 'inlet', label: 'Длина входного участка', icon: 'length', help: 'От входного торца до начала гиба'},
    {name: 'outlet', label: 'Длина выходного участка', icon: 'length', help: 'От конца гиба до выходного торца'},
  ],
  reducer: [
    ...commonFields,
    {name: 'endDiameter', label: 'Наружный диаметр выхода', icon: 'profile', help: 'Наружный диаметр выходного сечения'},
    {name: 'length', label: 'Длина перехода', icon: 'length', help: 'Расстояние между торцами вдоль оси'},
  ],
};

const formatMetric = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 8});

function createDraft(tube: TubeParameters) {
  const {kind, ...dimensions} = tube;
  return Object.fromEntries(Object.entries(dimensions).map(([name, value]) => [name, String(value)]));
}

function readDraft(kind: TubeKind, values: Record<string, string>) {
  const numericValues = Object.fromEntries(fields[kind].map(({name}) => [name, values[name].trim().replace(',', '.')]));
  const errors = Object.fromEntries(fields[kind].map(({name, unit}) => [
    name, validateNumber(numericValues[name], unit === '°' ? {min: 1, max: 180} : {min: 0.01, max: 100000}),
  ]));
  if (Object.values(errors).some(Boolean)) return {errors};

  const candidate = Object.fromEntries(Object.entries(numericValues).map(([name, value]) => [name, Number(value)]));
  try {
    return {errors, parameters: validateTube({kind, ...candidate})};
  } catch (issue) {
    return {errors, error: issue instanceof Error ? issue.message : 'Некорректные параметры трубы'};
  }
}

export function TubeDialog({initial, onCancel, onConfirm, busy, error}: {
  initial?: TubeParameters;
  onCancel: () => void;
  onConfirm: (parameters: TubeParameters) => void;
  busy: boolean;
  error?: string;
}) {
  const kindId = useId();
  const [kind, setKind] = useState<TubeKind>(initial?.kind ?? 'bend');
  const [drafts, setDrafts] = useState(() => ({
    bend: createDraft(initial?.kind === 'bend' ? initial : defaultTube('bend')),
    reducer: createDraft(initial?.kind === 'reducer' ? initial : defaultTube('reducer')),
  }));
  const {parameters, errors, error: validationError} = readDraft(kind, drafts[kind]);
  const metrics = parameters && tubeMetrics(parameters);

  return <Dialog open title={initial ? 'Редактировать трубную деталь' : 'Создать трубную деталь'}
    onCancel={onCancel} confirmDisabled={busy || !parameters}
    confirmLabel={initial ? 'Сохранить' : 'Создать'}
    onConfirm={() => { if (!busy && parameters) onConfirm(parameters); }}>
    <fieldset className="tube-dialog-fields" disabled={busy} aria-label="Параметры трубной детали">
      <div className="bc-parameter">
        <label htmlFor={kindId}>
          <span aria-hidden="true"><TechnicalIcon kind="profile" size={18} /></span>
          Тип детали
        </label>
        <select disabled={!!initial} id={kindId} value={kind} onChange={event => setKind(event.target.value as TubeKind)}>
          <option value="bend">Гнутая труба</option>
          <option value="reducer">Конический переход</option>
        </select>
      </div>
      {fields[kind].map(({name, label, icon, help, unit = 'мм'}) =>
        <ParameterField key={name} label={label} icon={icon} help={help} unit={unit}
          value={drafts[kind][name]} error={errors[name]}
          onChange={value => setDrafts(previous => ({...previous, [kind]: {...previous[kind], [name]: value}}))} />
      )}
    </fieldset>
    {validationError && <p className="bc-parameter-error tube-dialog-message" role="alert">{validationError}</p>}
    {error && <p className="bc-parameter-error tube-dialog-message" role="alert">{error}</p>}
    {busy && <p className="tube-dialog-message" role="status">Построение детали…</p>}
    <dl className="tube-dialog-metrics" aria-live="polite">
      <dt>{kind==='bend'?'Длина реза по оси':'Осевая длина перехода'}</dt>
      <dd>{metrics ? `${formatMetric.format(metrics.cutLength)} мм` : '—'}</dd>
      <dt>Объём материала</dt>
      <dd>{metrics ? `${formatMetric.format(metrics.volume)} мм³` : '—'}</dd>
    </dl>
  </Dialog>;
}
