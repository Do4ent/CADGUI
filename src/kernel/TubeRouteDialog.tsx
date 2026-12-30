import {useLayoutEffect, useRef, useState} from 'react';
import {Dialog, ParameterField, validateNumber} from '../components/dialog/index';
import {planarTubeMetrics, type PlanarTubeRoute} from './tubeSweep';
import {inspectRoute} from './tubeRouteGeometry';
import {TubeRoutePreview} from './TubeRoutePreview';
import './tubeDialog.css';

type Bend = PlanarTubeRoute['bends'][number];
type RouteDimensions = Omit<PlanarTubeRoute, 'bends'>;
type Draft<T> = {[Key in keyof T]-?: string};
type Field = Pick<Parameters<typeof ParameterField>[0], 'label' | 'icon' | 'help' | 'unit'>;
type DraftBend = {id: number; values: Draft<Bend>};

const routeFields = {
  diameter: {label: 'Наружный диаметр', icon: 'profile', help: 'Наружный диаметр по всему маршруту'},
  wall: {label: 'Толщина стенки', icon: 'thickness', help: 'Постоянная толщина стенки в радиальном направлении'},
  inlet: {label: 'Длина входного участка', icon: 'length', help: 'От входного торца до начала первого гиба'},
  minClearance: {label: 'Минимальный зазор', icon: 'length', help: 'Требуемое расстояние между наружными поверхностями несоседних участков трубы'},
} satisfies Record<keyof RouteDimensions, Field>;

const bendFields = {
  radius: {label: 'Радиус гиба', icon: 'length', help: 'Радиус дуги по оси трубы'},
  angle: {label: 'Угол гиба', icon: 'angle', help: 'Положительный угол поворачивает влево, отрицательный вправо', unit: '°'},
  straight: {label: 'Длина прямого участка', icon: 'length', help: 'Длина прямого участка после этого гиба'},
} satisfies Record<keyof Bend, Field>;

const firstBend: Bend = {radius: 40, angle: 90, straight: 40};
const defaultRoute: PlanarTubeRoute = {diameter: 20, wall: 2, inlet: 60, bends: [firstBend]};
const formatMetric = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 8});

function draftBend(bend: Bend, id: number): DraftBend {
  return {id, values: {radius: String(bend.radius), angle: String(bend.angle), straight: String(bend.straight)}};
}

function parseDimension(text: string, key?: string) {
  const normalized = text.trim().replace(',', '.');
  const value = Number(normalized);
  const isAngle = key === 'angle';
  const minimum = key === 'minClearance' ? 0 : 0.01;
  let error = validateNumber(normalized, isAngle ? {min: -180, max: 180} : {min: minimum, max: 100000});
  if (isAngle && !error && Math.abs(value) < 1) error = 'Модуль угла гиба должен быть не меньше 1°';
  return {value, error};
}

function RouteFields<Key extends string>({fields, values, onChange, sections, selected}: {
  sections: Partial<Record<Key, number>>;
  selected?: number[];
  fields: Record<Key, Field>;
  values: Record<Key, string>;
  onChange: (key: Key, value: string) => void;
}) {
  return (Object.keys(fields) as Key[]).map(key => {
    const field = fields[key];
    const section = sections[key];
    return <div key={key} data-route-section={section}
      className={section !== undefined && selected?.includes(section) ? 'tube-selected-field' : undefined}>
      <ParameterField {...field} unit={field.unit ?? 'мм'}
        value={values[key]} error={parseDimension(values[key], key).error}
        onChange={value => onChange(key, value)} />
    </div>;
  });
}

function readRoute(dimensions: Draft<RouteDimensions>, bends: DraftBend[]) {
  const diameter = parseDimension(dimensions.diameter);
  const wall = parseDimension(dimensions.wall);
  const inlet = parseDimension(dimensions.inlet);
  const minClearance = parseDimension(dimensions.minClearance, 'minClearance');
  const parsedBends = bends.map(({values}) => ({
    radius: parseDimension(values.radius),
    angle: parseDimension(values.angle, 'angle'),
    straight: parseDimension(values.straight),
  }));
  if (diameter.error || wall.error || inlet.error || minClearance.error ||
    parsedBends.some(({radius, angle, straight}) => radius.error || angle.error || straight.error)) return {};

  const parameters: PlanarTubeRoute = {
    diameter: diameter.value,
    wall: wall.value,
    inlet: inlet.value,
    ...(minClearance.value > 0 ? {minClearance: minClearance.value} : {}),
    bends: parsedBends.map(({radius, angle, straight}) => ({
      radius: radius.value, angle: angle.value, straight: straight.value,
    })),
  };
  try {
    return {parameters, metrics: planarTubeMetrics(parameters)};
  } catch (issue) {
    return {error: issue instanceof Error ? issue.message : 'Некорректные параметры маршрута трубы'};
  }
}

function sectionLabel(index: number) {
  if (index === 0) return 'входной участок';
  return index % 2 ? `гиб ${(index + 1) / 2}` : `прямой участок после гиба ${index / 2}`;
}

export function TubeRouteDialog({initial, onCancel, onConfirm, busy, error}: {
  initial?: PlanarTubeRoute;
  onCancel: () => void;
  onConfirm: (parameters: PlanarTubeRoute) => void;
  busy: boolean;
  error?: string;
}) {
  const route = initial ?? defaultRoute;
  const [dimensions, setDimensions] = useState<Draft<RouteDimensions>>(() => ({
    diameter: String(route.diameter), wall: String(route.wall), inlet: String(route.inlet),
    minClearance: String(route.minClearance ?? 0),
  }));
  const [bends, setBends] = useState(() => route.bends.map(draftBend));
  const nextBendId = useRef(route.bends.length);
  const fieldsRef = useRef<HTMLFieldSetElement>(null);
  const pendingFocus = useRef<number | null>(null);
  const [showClosest, setShowClosest] = useState(false);
  function focusSection(section: number) {
    const input = fieldsRef.current?.querySelector<HTMLInputElement>(`[data-route-section="${section}"] input`);
    input?.focus({preventScroll: true});
    input?.scrollIntoView({block: 'nearest'});
  }
  useLayoutEffect(() => {
    if (pendingFocus.current !== null) focusSection(pendingFocus.current);
    pendingFocus.current = null;
  }, [bends]);

  function updateOrder(next: DraftBend[], target: number) {
    setShowClosest(false);
    pendingFocus.current = 2 * target + 1;
    setBends(next);
  }
  function insertBend(index: number) {
    const bend = draftBend({...firstBend, angle: -firstBend.angle}, nextBendId.current++);
    updateOrder([...bends.slice(0, index), bend, ...bends.slice(index)], index);
  }
  function moveBend(index: number, offset: -1 | 1) {
    const target = index + offset;
    const next = [...bends];
    [next[index], next[target]] = [next[target], next[index]];
    updateOrder(next, target);
  }
  const {parameters, metrics, error: validationError} = readRoute(dimensions, bends);
  const inspection = parameters && inspectRoute(parameters);
  const selected = showClosest ? inspection?.closest : undefined;
  const conflict = inspection?.conflict;
  const clearanceLabel = inspection ? `${formatMetric.format(inspection.clearance)} мм` : undefined;
  const canConfirm = !busy && parameters && !conflict;

  return <Dialog open title={initial ? 'Редактировать маршрут трубы' : 'Создать маршрут трубы'}
    onCancel={onCancel} confirmDisabled={!canConfirm}
    confirmLabel={initial ? 'Сохранить' : 'Создать'}
    onConfirm={() => { if (canConfirm) onConfirm(parameters); }}>
    {parameters && inspection && <TubeRoutePreview diameter={parameters.diameter} {...inspection}
      clearanceLabel={clearanceLabel} selected={selected}
      onSelectClosest={busy ? undefined : () => setShowClosest(true)} />}
    {inspection && <div className="tube-route-actions">
      <button type="button" disabled={busy} aria-pressed={showClosest}
        onClick={() => setShowClosest(!showClosest)}>Выбрать ближайшие участки</button>
      {selected?.map(section => <button key={section} type="button" disabled={busy}
        onClick={() => focusSection(section)} title={sectionLabel(section)}>
        {section === 0 ? 'Перейти к входному участку' : `Перейти к гибу ${Math.ceil(section / 2)}`}
      </button>)}
    </div>}
    {inspection && conflict && <p className="bc-parameter-error tube-dialog-message" role="alert">
      {inspection.clearance === 0 ? 'Самопересечение маршрута' : 'Недостаточный зазор'}: {sectionLabel(conflict[0])} и {sectionLabel(conflict[1])}.
    </p>}
    <fieldset ref={fieldsRef} className="tube-dialog-fields" disabled={busy} onChange={() => setShowClosest(false)} aria-label="Параметры маршрута трубы">
      <RouteFields fields={routeFields} sections={{inlet: 0}} selected={selected} values={dimensions}
        onChange={(key, value) => setDimensions(previous => ({...previous, [key]: value}))} />
      {bends.map(({id, values}, index) =>
        <fieldset key={id} className="tube-dialog-fields">
          <legend>Гиб {index + 1}</legend>
          <RouteFields fields={bendFields} sections={{radius: 2 * index + 1, angle: 2 * index + 1, straight: 2 * index + 2}}
            selected={selected} values={values} onChange={(key, value) =>
            setBends(previous => previous.map(bend => bend.id === id
              ? {...bend, values: {...bend.values, [key]: value}}
              : bend))} />
          <div className="tube-route-actions">
            <button type="button" title="Вставить перед текущим гибом"
              onClick={() => insertBend(index)}>Вставить гиб</button>
            <button type="button" disabled={index === 0} aria-label="Переместить гиб вверх"
              onClick={() => moveBend(index, -1)}>↑ Вверх</button>
            <button type="button" disabled={index === bends.length - 1} aria-label="Переместить гиб вниз"
              onClick={() => moveBend(index, 1)}>↓ Вниз</button>
            <button type="button" disabled={bends.length <= 1}
              onClick={() => updateOrder(bends.filter(bend => bend.id !== id), Math.min(index, bends.length - 2))}>
              Удалить гиб
            </button>
          </div>
        </fieldset>
      )}
      <button type="button" onClick={() => insertBend(bends.length)}>Добавить гиб</button>
    </fieldset>
    {validationError && <p className="bc-parameter-error tube-dialog-message" role="alert">{validationError}</p>}
    {error && <p className="bc-parameter-error tube-dialog-message" role="alert">{error}</p>}
    {busy && <p className="tube-dialog-message" role="status">Построение детали…</p>}
    <dl className="tube-dialog-metrics tube-route-metrics" aria-live="polite">
      <dt>Длина реза по оси</dt>
      <dd>{metrics ? `${formatMetric.format(metrics.cutLength)} мм` : '—'}</dd>
      <dt>Объём материала</dt>
      <dd>{metrics ? `${formatMetric.format(metrics.volume)} мм³` : '—'}</dd>
      <dt>Фактический зазор</dt>
      <dd data-testid="tube-clearance">{clearanceLabel ?? '—'}</dd>
      <dt>Ближайшие участки</dt>
      <dd>{inspection ? inspection.closest.map(sectionLabel).join(' и ') : '—'}</dd>
    </dl>
  </Dialog>;
}
