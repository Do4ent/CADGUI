import {useId, useEffect, useMemo, useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import {ParameterField} from '../components/dialog/ParameterField';
import {validateNumber} from '../components/dialog/validation';
import {TechnicalIcon} from '../components/icons/TechnicalIcon';
import type {AssemblyInstance} from './assemblyInstances';
import type {PatternParams} from './assemblyPattern';

interface Props {
  instances: readonly AssemblyInstance[];
  error: string;
  onPreview: (params: PatternParams | null) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

type PatternDraft = Omit<PatternParams, 'count' | 'step'> & {count: string; step: string};

const selectStyle = {
  minWidth: 0,
  width: '100%',
  color: 'inherit',
  font: 'inherit',
  background: 'var(--panel, #fff)',
  border: '1px solid var(--line, #8994a3)',
  padding: '5px 8px',
};

export function AssemblyPatternDialog({instances, error, onPreview, onConfirm, onCancel}: Props) {
  const id = useId();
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
  return <Dialog open title="Линейный массив" onCancel={onCancel} onConfirm={onConfirm}
    confirmDisabled={!previewReady || Boolean(error)}>
    <div className="bc-parameter">
      <label htmlFor={`${id}-source`}>
        <span aria-hidden="true"><TechnicalIcon kind="profile" size={18}/></span>
        Исходное вхождение
      </label>
      <select id={`${id}-source`} style={selectStyle} value={hasSource ? draft.sourceId : ''} onChange={event => {
        const nextSource = instances.find(instance => instance.id === event.target.value);
        if (!nextSource) return;
        setDraft({...draft, sourceId: nextSource.id,
          prefix: draft.prefix === (source?.name ?? '') ? nextSource.name : draft.prefix});
      }}>
        {!hasSource && <option value="" disabled>Выберите вхождение</option>}
        {instances.map(instance => <option key={instance.id} value={instance.id}>{instance.name}</option>)}
      </select>
      {!hasSource && <div className="bc-parameter-error" role="alert">Выберите исходное вхождение.</div>}
    </div>
    <div className="bc-parameter">
      <label htmlFor={`${id}-axis`}>
        <span aria-hidden="true"><TechnicalIcon kind="direction" size={18}/></span>
        Ось массива
      </label>
      <select id={`${id}-axis`} style={selectStyle} value={draft.axis} aria-describedby={`${id}-axis-help`}
        onChange={event => {
          const axis = event.target.value;
          if (axis === 'X' || axis === 'Y' || axis === 'Z') setDraft({...draft, axis});
        }}>
        <option value="X">X</option>
        <option value="Y">Y</option>
        <option value="Z">Z</option>
      </select>
      <div className="bc-parameter-help" id={`${id}-axis-help`}>Ось мировой системы координат сборки.</div>
    </div>
    <ParameterField label="Количество" icon="material" value={draft.count} error={countError}
      help="Общее количество, включая исходное вхождение." onChange={count => setDraft({...draft, count})}/>
    <ParameterField label="Шаг (мм)" icon="length" value={draft.step} error={stepError}
      help="Расстояние между соседними вхождениями. Отрицательный шаг обращает направление."
      onChange={step => setDraft({...draft, step})}/>
    <div className="bc-parameter">
      <label htmlFor={`${id}-prefix`}>
        <span aria-hidden="true"><TechnicalIcon kind="profile" size={18}/></span>
        Префикс имени
      </label>
      <div className="bc-parameter-input">
        <input id={`${id}-prefix`} type="text" value={draft.prefix} aria-describedby={`${id}-prefix-help`}
          onChange={event => setDraft({...draft, prefix: event.target.value})}/>
      </div>
      <div className="bc-parameter-help" id={`${id}-prefix-help`}>
        Имена независимых копий состоят из префикса, пробела и номера, начиная с 2.
      </div>
    </div>
    {previewReady && error && <div className="bc-parameter-error" role="alert">{error}</div>}
  </Dialog>;
}
