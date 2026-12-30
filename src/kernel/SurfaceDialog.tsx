import {useState} from 'react';
import {Dialog, ParameterField, validateNumber, type NumberRules} from '../components/dialog/index';
import type {TechnicalIconKind} from '../components/icons/TechnicalIcon';
import {surfaceArea, validateSurface, type SurfaceParameters} from './surface';
import './surfaceDialog.css';

type SurfaceMode = 'loft' | 'sweep' | 'trim' | 'sew' | 'edit';
type FieldName = 'radius' | 'endRadius' | 'length' | 'pathRadius' | 'angle' | 'keep' | 'extension';

interface SurfaceDialogProps {
  mode: SurfaceMode;
  initial?: SurfaceParameters;
  onCancel: () => void;
  onConfirm: (parameters: SurfaceParameters) => void;
  busy: boolean;
  error?: string;
}

interface SurfaceField {
  label: string;
  icon: TechnicalIconKind;
  help: string;
  unit: string;
  rules: NumberRules;
}

const dimensions = {min: 0.01, max: 10000};
const fields: Record<FieldName, SurfaceField> = {
  radius: {label: 'Радиус сечения', icon: 'profile', help: 'Радиус начального круглого сечения', unit: 'мм', rules: dimensions},
  endRadius: {label: 'Радиус конечного сечения', icon: 'profile', help: 'Радиус второго соосного круглого сечения', unit: 'мм', rules: dimensions},
  length: {label: 'Длина', icon: 'length', help: 'Осевое расстояние между сечениями', unit: 'мм', rules: dimensions},
  pathRadius: {label: 'Радиус траектории', icon: 'length', help: 'Радиус плоской круговой дуги должен превышать радиус сечения', unit: 'мм', rules: dimensions},
  angle: {label: 'Угол траектории', icon: 'angle', help: 'Центральный угол дуги', unit: '°', rules: {min: 1, max: 180}},
  keep: {label: 'Сохранить длину', icon: 'length', help: 'Доля исходной длины вдоль оси или траектории от начального сечения', unit: '%', rules: {min: 1, max: 100}},
  extension: {label: 'Длина продолжения', icon: 'direction', help: 'Длина цилиндрического участка от текущего конечного сечения', unit: 'мм', rules: {min: 0, max: 10000}},
};

const commands: Record<SurfaceMode, {title: string; description: string}> = {
  loft: {title: 'Поверхность по сечениям', description: 'Открытая поверхность между двумя соосными круглыми сечениями.'},
  sweep: {title: 'Поверхность по траектории', description: 'Открытая поверхность постоянного круглого сечения вдоль круговой дуги.'},
  trim: {title: 'Обрезать поверхность', description: 'Укажите, какую долю исходного участка сохранить от начального сечения.'},
  sew: {title: 'Сшить поверхности', description: 'Добавьте цилиндрическое продолжение и сшейте его с текущим конечным краем поверхности.'},
  edit: {title: 'Редактировать поверхность', description: 'Измените размеры исходной поверхности, долю обрезки и длину продолжения.'},
};

const shapeFields: Record<SurfaceParameters['kind'], readonly FieldName[]> = {
  loft: ['radius', 'endRadius', 'length'],
  sweep: ['radius', 'pathRadius', 'angle'],
};
const formatArea = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 8});

function initialParameters(mode: SurfaceMode, initial?: SurfaceParameters): SurfaceParameters | undefined {
  switch (mode) {
    case 'loft': return {kind: 'loft', radius: 10, endRadius: 20, length: 60, keep: 100, extension: 0};
    case 'sweep': return {kind: 'sweep', radius: 10, pathRadius: 40, angle: 90, keep: 100, extension: 0};
    case 'trim': return initial && {...initial, keep: initial.keep === 100 ? 50 : initial.keep};
    case 'sew': return initial && {...initial, extension: initial.extension || 20};
    case 'edit': return initial;
  }
}

function readDraft(base: SurfaceParameters | undefined, names: readonly FieldName[], draft: Record<string, string>) {
  const values = names.map(name => {
    const value = draft[name].trim().replace(',', '.');
    return {name, value, error: validateNumber(value, fields[name].rules)};
  });
  const errors = Object.fromEntries(values.map(({name, error}) => [name, error]));
  if (!base) return {errors, error: 'Выберите параметрическую поверхность'};
  if (values.some(({error}) => error)) return {errors};

  try {
    const overrides = Object.fromEntries(values.map(({name, value}) => [name, Number(value)]));
    const parameters = validateSurface({...base, ...overrides});
    return {errors, parameters, area: surfaceArea(parameters)};
  } catch (issue) {
    return {errors, error: issue instanceof Error ? issue.message : 'Некорректные параметры поверхности'};
  }
}

export function SurfaceDialog({mode, initial, onCancel, onConfirm, busy, error}: SurfaceDialogProps) {
  const [base] = useState(() => initialParameters(mode, initial));
  const namesByMode: Record<SurfaceMode, readonly FieldName[]> = {
    loft: shapeFields.loft,
    sweep: shapeFields.sweep,
    trim: ['keep'],
    sew: ['extension'],
    edit: base ? [...shapeFields[base.kind], 'keep', 'extension'] : [],
  };
  const names = base ? namesByMode[mode] : [];
  const [draft, setDraft] = useState(() => Object.fromEntries(Object.entries(base ?? {}).map(
    ([name, value]) => [name, String(value)],
  )));
  const {parameters, area, errors, error: validationError} = readDraft(base, names, draft);
  const {title, description} = commands[mode];

  return <Dialog open title={title} onCancel={onCancel} confirmDisabled={busy || !parameters}
    confirmLabel={mode === 'loft' || mode === 'sweep' ? 'Создать' : 'Сохранить'}
    onConfirm={() => { if (!busy && parameters) onConfirm(parameters); }}>
    <p className="surface-dialog-message">{description}</p>
    <fieldset className="surface-dialog-fields" disabled={busy} aria-label="Параметры поверхности">
      {names.map(name => {
        const {label, icon, help, unit} = fields[name];
        return <ParameterField key={name} label={label} icon={icon} help={help} unit={unit}
          value={draft[name]} error={errors[name]}
          onChange={value => setDraft(previous => ({...previous, [name]: value}))} />;
      })}
    </fieldset>
    {validationError && <p className="bc-parameter-error surface-dialog-message" role="alert">{validationError}</p>}
    {error && <p className="bc-parameter-error surface-dialog-message" role="alert">{error}</p>}
    {busy && <p className="surface-dialog-message" role="status">Построение поверхности…</p>}
    <dl className="surface-dialog-metrics" aria-live="polite">
      <dt>Площадь поверхности</dt>
      <dd>{area === undefined ? '—' : `${formatArea.format(area)} мм²`}</dd>
    </dl>
  </Dialog>;
}
