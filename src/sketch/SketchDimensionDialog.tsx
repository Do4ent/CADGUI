import {useMemo, useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import {ParameterField} from '../components/dialog/ParameterField';
import {ParameterSelect} from '../components/dialog/ParameterSelect';
import {validateNumber} from '../components/dialog/validation';
import {sketchDimensions} from './dimensionEdit';
import {sketchOutline, type SketchOutline} from './sketchOutline';
import type {Sketch, SketchModelState} from './types';

export interface SketchDimensionDialogProps {
  source: Sketch;
  sourceState: SketchModelState;
  busy: boolean;
  error: string;
  stale: boolean;
  build: (id: string, value: number) => SketchModelState;
  onConfirm: (id: string, value: number) => void;
  onCancel: () => void;
}

function DimensionPreview({source, edited}: {source: SketchOutline | null; edited?: SketchOutline}) {
  const originalBounds = source?.bounds ?? edited?.bounds;
  if (!originalBounds) return null;
  const [sx, sy, sw, sh] = originalBounds;
  const [ex, ey, ew, eh] = edited?.bounds ?? originalBounds;
  const left = Math.min(sx, ex);
  const top = Math.min(sy, ey);
  const right = Math.max(sx + sw, ex + ew);
  const bottom = Math.max(sy + sh, ey + eh);
  const viewBox = [left, top, right - left, bottom - top].join(' ');
  const label = source && edited ? 'Исходный и изменённый эскизы' : source ? 'Исходный эскиз' : 'Изменённый эскиз';
  return <section aria-label="Предпросмотр размера" style={{display: 'grid', gap: 5}}>
    <svg role="img" aria-label={label} viewBox={viewBox} data-sketch-dimension-preview
      style={{width: '100%', height: 190, border: '1px solid var(--line, #8994a3)'}}>
      {source?.point && <path d={`M ${source.point.x} ${-source.point.y} h 0`} stroke="#2378e8"
        strokeWidth={8} strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
      {source && <path data-sketch-dimension-source-path d={source.path} fill="none" stroke="#2378e8"
        strokeWidth={2} vectorEffect="non-scaling-stroke" />}
      {edited?.point && <path d={`M ${edited.point.x} ${-edited.point.y} h 0`} stroke="#18a66a"
        strokeWidth={4} strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
      {edited && <path data-sketch-dimension-edited-path d={edited.path} fill="none" stroke="#18a66a"
        strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />}
    </svg>
    {source && edited && <small>Исходный эскиз (сплошная линия) · Изменённый эскиз (штриховая линия)</small>}
    {(!source || !edited) && <small>{label}</small>}
  </section>;
}

export function SketchDimensionDialog({source, sourceState, busy, error, stale, build, onConfirm, onCancel}: SketchDimensionDialogProps) {
  const dimensions = useMemo(() => sketchDimensions(source), [source]);
  const [draftInput, setDraftInput] = useState<{id: string; text: string} | null>(null);
  const dimension = dimensions.find(item => item.id === draftInput?.id) ?? dimensions[0];
  const dimensionId = dimension?.id;
  const text = draftInput && draftInput.id === dimensionId ? draftInput.text : String(dimension?.value ?? '');
  const normalized = text.replace(',', '.');
  const value = Number(normalized);
  const fieldError = dimension && validateNumber(normalized);
  const changed = dimension && !fieldError && value !== dimension.value;
  const sourceOutline = useMemo(() => {
    try {
      return sketchOutline(sourceState, source);
    } catch {
      return null;
    }
  }, [source, sourceState]);
  const draft = useMemo(() => {
    if (stale || !changed || dimensionId === undefined) return null;
    try {
      const state = build(dimensionId, value);
      const sketch = state.sketches.find(item => item.id === source.id);
      if (!sketch) throw new Error('Изменённый эскиз недоступен.');
      return {outline: sketchOutline(state, sketch)};
    } catch (failure) {
      return {error: failure instanceof Error ? failure.message : String(failure)};
    }
  }, [build, changed, dimensionId, source.id, stale, value]);
  const message = stale ? 'Эскиз изменился. Откройте редактирование размера снова.' : error;
  const icon = dimension?.unit === '°' ? 'angle' : 'length';

  return <Dialog open title="Размер эскиза" onCancel={onCancel} confirmDisabled={busy || stale || !draft?.outline}
    onConfirm={() => { if (dimensionId !== undefined) onConfirm(dimensionId, value); }}>
    <fieldset disabled={busy || stale || !dimension} aria-busy={busy}
      style={{border: 0, padding: 0, margin: 0, minWidth: 0, display: 'grid', gap: 10}}>
      {source.constraintAngle!==undefined && <small>Поворот осей размеров относительно эскиза — {source.constraintAngle}°.</small>}
      <ParameterSelect label="Размер" icon={icon} value={dimensionId ?? ''}
        onChange={event => {
          const next = dimensions.find(item => item.id === event.target.value);
          if (next) setDraftInput({id: next.id, text: String(next.value)});
        }}>
        {dimensions.map(item => <option key={item.id} value={item.id}>{dimensions.some(other => other !== item && other.label === item.label)
          ? `${item.label} · ${item.id}` : item.label}</option>)}
      </ParameterSelect>
      <ParameterField label="Значение" icon={icon} value={text} unit={dimension?.unit} error={fieldError || draft?.error}
        onChange={next => { if (dimensionId !== undefined) setDraftInput({id: dimensionId, text: next}); }} />
    </fieldset>
    {sourceOutline || draft?.outline
      ? <DimensionPreview source={sourceOutline} edited={draft?.outline} />
      : <small role="status">Предпросмотр недоступен.</small>}
    {!dimension && <small role="status">Нет размеров для редактирования.</small>}
    {message && <div role="alert" className="bc-parameter-error">{message}</div>}
  </Dialog>;
}
