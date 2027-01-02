import {useId, useState} from 'react';
import {TechnicalIcon} from '../components/icons/TechnicalIcon';
import type {CollisionMode, MotionRange, MotionStatus} from './motionCollisionTypes';

interface MotionCollisionControlsProps {
  mode: CollisionMode;
  onMode: (mode: CollisionMode) => void;
  initial: number;
  value: number;
  min: number;
  max: number;
  unit: string;
  steps: number;
  onSteps: (steps: number) => void;
  adaptive: boolean;
  onAdaptive: (enabled: boolean) => void;
  onAnalyze: (range: MotionRange) => void;
  onClear: () => void;
  onCancel: () => void;
  state?: MotionStatus;
}

const format = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 7});
const precise = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 17});

function formatBracket(clear: number, hit: number) {
  const display = format.format(clear) === format.format(hit) ? precise : format;
  return `${display.format(clear)} → ${display.format(hit)}`;
}
const compactField = {display: 'grid', gap: 2, minWidth: 0};
const control = {width: '100%', minWidth: 0, borderRadius: 0};
const caption = {display: 'flex', alignItems: 'center', gap: 4};

function validSteps(steps: number) {
  return Number.isInteger(steps) && steps >= 1 && steps <= 200;
}

export function MotionCollisionControls({
  mode, onMode, initial, value, min, max, unit, steps, onSteps, adaptive, onAdaptive,
  onAnalyze, onClear, onCancel, state,
}: MotionCollisionControlsProps) {
  const rangeId = useId();
  const [fromDraft, setFromDraft] = useState<string>();
  const [toDraft, setToDraft] = useState<string>();
  const [invalidStepsDraft, setInvalidStepsDraft] = useState('');
  const from = fromDraft === undefined ? initial : fromDraft.trim() ? Number(fromDraft) : NaN;
  const to = toDraft === undefined ? value : toDraft.trim() ? Number(toDraft) : NaN;
  const validFrom = Number.isFinite(from) && from >= min && from <= max;
  const validTo = Number.isFinite(to) && to >= min && to <= max;
  const validCount = validSteps(steps);
  const sampling = mode === 'stop' || mode === 'path';
  const running = state?.status === 'running';
  const bracketStart = sampling && adaptive ? state?.lastClear : undefined;

  return <>
    <label style={compactField}>
      <span style={caption}><span aria-hidden="true"><TechnicalIcon kind="preview" size={16}/></span>Контроль столкновений</span>
      <select value={mode} style={control} onChange={event => onMode(event.currentTarget.value as CollisionMode)}>
        <option value="off">Выкл.</option>
        <option value="warn">Предупреждать</option>
        <option value="stop">Остановиться при столкновении</option>
        <option value="path">Проверить траекторию</option>
      </select>
    </label>
    {sampling && <>
      <label style={compactField}>
        <span style={caption}><span aria-hidden="true"><TechnicalIcon kind="length" size={16}/></span>Число интервалов</span>
        <input style={control} type="number" min={1} max={200} step={1}
          value={steps === 0 ? invalidStepsDraft : steps} aria-invalid={!validCount}
          onChange={event => {
            const count = event.currentTarget.valueAsNumber;
            setInvalidStepsDraft(event.currentTarget.value);
            onSteps(validSteps(count) ? count : 0);
          }}/>
      </label>
      {!validCount && <span role="alert">Введите целое число интервалов от 1 до 200.</span>}
      <label style={caption}>
        <input type="checkbox" checked={adaptive} aria-describedby={adaptive ? `${rangeId}-adaptive-help` : undefined}
          onChange={event => onAdaptive(event.currentTarget.checked)}/>
        <span aria-hidden="true"><TechnicalIcon kind="preview" size={16}/></span>
        Адаптивное уточнение
      </label>
      {adaptive && <span id={`${rangeId}-adaptive-help`}>
        При возможном пересечении добавляются пробы с разбиением исходного интервала до 16 частей.
        Граница столкновения уточняется до 12 делений пополам (до 1/4096 исходного интервала).
        Кратковременные столкновения между проверенными положениями могут быть пропущены.
      </span>}
      {!adaptive && <span>Проверяются отдельные положения, включая обе границы. Между ними столкновения могут быть пропущены.</span>}
    </>}
    {mode === 'warn' && <span>Проверяется текущее положение. Предупреждение не запрещает применение.</span>}
    {mode === 'path' && <span>Анализ не изменяет сборку. При обнаружении столкновения показана первая найденная поза.</span>}
    {mode === 'stop' && <span>
      Проверка идёт от исходного положения к заданному. При столкновении привод остановится на последнем проверенном положении без столкновения.
    </span>}
    {mode === 'path' && <>
      <label style={compactField}>
        <span style={caption}><span aria-hidden="true"><TechnicalIcon kind="direction" size={16}/></span>Начало диапазона <span id={`${rangeId}-from-unit`}>({unit})</span></span>
        <input aria-label="Начало диапазона" aria-describedby={`${rangeId}-from-unit`} style={control} type="number" min={min} max={max} step="any"
          value={fromDraft ?? initial} aria-invalid={!validFrom}
          onChange={event => {
            setFromDraft(event.currentTarget.value);
            onClear();
          }}/>
      </label>
      <label style={compactField}>
        <span style={caption}><span aria-hidden="true"><TechnicalIcon kind="direction" size={16}/></span>Конец диапазона <span id={`${rangeId}-to-unit`}>({unit})</span></span>
        <input aria-label="Конец диапазона" aria-describedby={`${rangeId}-to-unit`} style={control} type="number" min={min} max={max} step="any"
          value={toDraft ?? value} aria-invalid={!validTo}
          onChange={event => {
            setToDraft(event.currentTarget.value);
            onClear();
          }}/>
      </label>
      {(!validFrom || !validTo) && <span role="alert">
        Введите обе границы в пределах хода ({format.format(min)} … {format.format(max)} {unit}).
      </span>}
      <button type="button" disabled={!validFrom || !validTo || !validCount || running}
        onClick={() => onAnalyze({from, to, steps})}>Проверить траекторию</button>
    </>}
    {mode !== 'off' && state && <>
      <div role={state.status === 'error' ? 'alert' : 'status'}
        data-motion-status={state.status} data-motion-hit={state.hit?.value} data-motion-safe={state.lastClear}>
        {running && <>Проверено положений: {state.checked} из {state.total}{adaptive && sampling ? ' запланированных' : ''}.</>}
        {state.status === 'clear' && <>В проверенных положениях столкновений нет.</>}
        {state.status === 'hit' && state.hit && <>
          Столкновение: {state.hit.names.join(' и ')}.
          {' '}{bracketStart !== undefined
            ? <>Уточнённая граница (без столкновения → со столкновением): {formatBracket(bracketStart, state.hit.value)} {unit}.</>
            : <>{sampling ? 'Первое обнаруженное положение' : 'Положение'}: {format.format(state.hit.value)} {unit}.</>}
          {' '}Объём пересечения: {format.format(state.hit.volume)} мм³.
        </>}
        {state.status === 'hit' && mode === 'stop' && !adaptive && state.lastClear !== undefined && <>
          {' '}Последнее проверенное положение без столкновения: {format.format(state.lastClear)} {unit}.
        </>}
        {state.status === 'hit' && mode === 'stop' && state.lastClear === undefined &&
          ' Столкновение уже в исходном положении. Перемещение заблокировано.'}
        {state.status === 'error' && (state.error || 'Не удалось проверить столкновения.')}
        {state.status === 'cancelled' && <>Проверка отменена.</>}
      </div>
      {running && <button type="button" onClick={onCancel}>Отменить проверку</button>}
    </>}
  </>;
}
