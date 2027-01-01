import {useEffect, useMemo, useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import {ParameterField} from '../components/dialog/ParameterField';
import {validateNumber} from '../components/dialog/validation';
import {ParameterSelect} from '../components/dialog/ParameterSelect';
import type {AssemblyInstance} from './assemblyInstances';
import type {PatternOverlap, PatternParams} from './assemblyPattern';
import type {PatternCheck} from './patternInterference';

interface Props {
  instances: readonly AssemblyInstance[];
  error: string;
  overlap?: PatternOverlap;
  exact?: PatternCheck;
  onPreview: (params: PatternParams | null) => void;
  onCheck: () => void;
  onStop: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}

type PatternDraft = Omit<PatternParams, 'count' | 'step'> & {count: string; step: string};

const volumeFormat = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 6});

export function AssemblyPatternDialog({instances, error, overlap, exact, onPreview, onCheck, onStop, onConfirm, onCancel}: Props) {
  const [draft, setDraft] = useState<PatternDraft>(() => ({
    sourceId: instances[0]?.id ?? '',
    axis: 'X',
    count: '3',
    step: '10',
    prefix: instances[0]?.name ?? '',
  }));
  const [previewedParams, setPreviewedParams] = useState<PatternParams | null>(null);
  const source = instances.find(instance => instance.id === draft.sourceId);
  const hasSource = source !== undefined;
  const {params, countError, stepError} = useMemo(() => {
    const count = draft.count.replace(',', '.');
    const step = draft.step.replace(',', '.');
    const countError = validateNumber(count);
    const stepError = validateNumber(step);
    const params = hasSource && !countError && !stepError
      ? {...draft, count: Number(count), step: Number(step)}
      : null;
    return {params, countError, stepError};
  }, [draft, hasSource]);

  useEffect(() => {
    onPreview(params);
    setPreviewedParams(params);
  }, [params, onPreview]);

  const previewReady = params !== null && params === previewedParams;
  const checkRunning = exact?.status === 'running';
  return <Dialog open title="Линейный массив" onCancel={onCancel} onConfirm={onConfirm}
    confirmDisabled={!previewReady || Boolean(error)}>
    <ParameterSelect label="Исходное вхождение" icon="profile" value={hasSource ? draft.sourceId : ''} onChange={event => {
        const nextSource = instances.find(instance => instance.id === event.target.value);
        if (!nextSource) return;
        setDraft({...draft, sourceId: nextSource.id,
          prefix: draft.prefix === (source?.name ?? '') ? nextSource.name : draft.prefix});
      }} error={!hasSource ? 'Выберите исходное вхождение.' : undefined}>
        {!hasSource && <option value="" disabled>Выберите вхождение</option>}
        {instances.map(instance => <option key={instance.id} value={instance.id}>{instance.name}</option>)}
      </ParameterSelect>
    <ParameterSelect label="Ось массива" icon="direction" value={draft.axis}
        onChange={event => {
          const axis = event.target.value;
          if (axis === 'X' || axis === 'Y' || axis === 'Z') setDraft({...draft, axis});
        }} help="Ось мировой системы координат сборки.">
        <option value="X">X</option>
        <option value="Y">Y</option>
        <option value="Z">Z</option>
      </ParameterSelect>
    <ParameterField label="Количество" icon="material" value={draft.count} error={countError}
      help="Общее количество, включая исходное вхождение." onChange={count => setDraft({...draft, count})}/>
    <ParameterField label="Шаг (мм)" icon="length" value={draft.step} error={stepError}
      help="Расстояние между соседними вхождениями. Отрицательный шаг обращает направление."
      onChange={step => setDraft({...draft, step})}/>
    <ParameterField label="Префикс имени" icon="profile" inputMode="text" value={draft.prefix}
      onChange={prefix => setDraft({...draft, prefix})}
      help="Имена независимых копий состоят из префикса, пробела и номера, начиная с 2."/>
    {previewReady && !!overlap?.overlappingPairs && <div>
      <button type="button" onClick={checkRunning ? onStop : onCheck}>
        {checkRunning ? 'Остановить проверку' : 'Проверить пересечения тел'}
      </button>
    </div>}
    <div role="status" aria-atomic="true">
      {previewReady && overlap?.example && <div>
        Перекрытие габаритных рамок · пар: {overlap.overlappingPairs}.
        {' '}Например, «{overlap.example[0]}» и «{overlap.example[1]}».
        {!exact && ' Проверка пересечений тел не выполнялась.'}
      </div>}
      {previewReady && exact && <div>
        {exact.status === 'running' && <>Проверка пересечений тел · пар: {exact.checked} из {exact.total}.</>}
        {exact.status === 'error' && exact.checked === 0 && <>Проверка пересечений тел недоступна.</>}
        {exact.status !== 'running' && (exact.status === 'done' || exact.checked > 0) && <>
          {exact.checked < exact.total && <>Проверка частичная · пар: {exact.checked} из {exact.total}.{' '}</>}
          Пересечений тел: {exact.hits}.
        </>}
        {exact.example && <>
          {' '}Например, «{exact.example.names[0]}» и «{exact.example.names[1]}» · {volumeFormat.format(exact.example.volume)} мм³.
        </>}
        {exact.status === 'error' && exact.error && <> {exact.error}</>}
      </div>}
      {previewReady && !!overlap?.uncheckedPairs && <div>
        Не удалось проверить габаритные рамки · пар: {overlap.uncheckedPairs}.
        {' '}Габариты доступны не для всех вхождений.
      </div>}
    </div>
    {previewReady && error && <div className="bc-parameter-error" role="alert">{error}</div>}
  </Dialog>;
}
