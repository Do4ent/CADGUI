import {useId, useMemo, useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import {ParameterField} from '../components/dialog/ParameterField';
import {validateNumber} from '../components/dialog/validation';
import {TechnicalIcon} from '../components/icons/TechnicalIcon';
import {regionBoundarySvg, regionViewBox} from './HoleContoursEditor';
import {sketchRegion, solveSketch} from './model';
import {mixedSvgEdges, sketchCurveSvg, sketchGeometryViewBox} from './SketchEditor';
import type {MirrorParams} from './mirror';
import type {Sketch, SketchModelState} from './types';

export interface MirrorDialogProps {
  source: Sketch;
  sourceCount: number;
  defaultName: string;
  busy: boolean;
  error: string;
  build: (params: MirrorParams) => SketchModelState;
  onConfirm: (params: MirrorParams) => void;
  onCancel: () => void;
}

function sketchOutline(state: SketchModelState, sketch: Sketch) {
  try {
    const region = sketchRegion(state, sketch.id);
    return {
      path: [region.outer, ...region.holes].map(regionBoundarySvg).join(' '),
      bounds: regionViewBox(region),
    };
  } catch (error) {
    if (sketch.holes?.length) throw error;
  }

  // Open and non-extrudable sketches still have drawable geometry.
  const solved = {...sketch, points: solveSketch(sketch).points};
  const curve = sketchCurveSvg(solved);
  const mixed = mixedSvgEdges(solved);
  const polygon = solved.points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${-point.y}`).join(' ');
  const point = solved.points.length === 1 ? solved.points[0] : undefined;
  return {
    path: curve?.path ?? (mixed.length
      ? mixed.map(edge => edge.path).join(' ')
      : polygon && `${polygon}${solved.closed ? ' Z' : ''}`),
    bounds: sketchGeometryViewBox(solved),
    point,
  };
}

function MirrorPreview({source, copy, axis, offset}: {
  source: ReturnType<typeof sketchOutline>;
  copy: ReturnType<typeof sketchOutline>;
  axis: MirrorParams['axis'];
  offset: number;
}) {
  const horizontal = axis === 'u';
  const position = horizontal ? -offset : offset;
  const [sx, sy, sw, sh] = source.bounds;
  const [cx, cy, cw, ch] = copy.bounds;
  const left = Math.min(sx, cx, horizontal ? sx : position);
  const top = Math.min(sy, cy, horizontal ? position : sy);
  const right = Math.max(sx + sw, cx + cw, horizontal ? sx + sw : position);
  const bottom = Math.max(sy + sh, cy + ch, horizontal ? position : sy + sh);
  const view = [left, top, right - left, bottom - top].join(' ');
  return <section aria-label="Предпросмотр отражения" style={{display: 'grid', gap: 5}}>
    <svg role="img" aria-label="Исходный эскиз, зеркальная копия и ось отражения" viewBox={view}
      data-mirror-preview style={{width: '100%', height: 190, border: '1px solid var(--line, #8994a3)'}}>
      <line data-mirror-axis-line x1={horizontal ? left : position} y1={horizontal ? position : top}
        x2={horizontal ? right : position} y2={horizontal ? position : bottom}
        stroke="#9c65dd" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
      {source.point && <path d={`M ${source.point.x} ${-source.point.y} h 0`} stroke="#2378e8"
        strokeWidth={8} strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
      {copy.point && <path d={`M ${copy.point.x} ${-copy.point.y} h 0`} stroke="#18a66a"
        strokeWidth={4} strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
      <path data-mirror-source-path d={source.path} fill="none" stroke="#2378e8"
        strokeWidth={2} vectorEffect="non-scaling-stroke" />
      <path data-mirror-copy-path d={copy.path} fill="none" stroke="#18a66a"
        strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
    </svg>
    <small>Исходный эскиз (сплошная линия) · Копия (штриховая линия)</small>
  </section>;
}

export function MirrorDialog({source, sourceCount, defaultName, busy, error, build, onConfirm, onCancel}: MirrorDialogProps) {
  const id = useId();
  const [axis, setAxis] = useState<MirrorParams['axis']>('v');
  const [offsetText, setOffsetText] = useState('0');
  const [name, setName] = useState(defaultName);
  const offsetError = validateNumber(offsetText);
  const copyName = name.trim();
  const nameError = copyName ? undefined : 'Введите имя копии.';
  const params: MirrorParams = {axis, offset: Number(offsetText), name: copyName};

  const draft = useMemo(() => {
    if (offsetError || !copyName) return null;
    try {
      return {state: build({axis, offset: Number(offsetText), name: copyName})};
    } catch (failure) {
      return {error: failure instanceof Error ? failure.message : String(failure)};
    }
  }, [axis, build, copyName, offsetError, offsetText]);

  const preview = useMemo(() => {
    if (!draft?.state) return null;
    try {
      const copy = draft.state.sketches[sourceCount];
      if (!copy) return null;
      return {source: sketchOutline(draft.state, source), copy: sketchOutline(draft.state, copy)};
    } catch {
      return null;
    }
  }, [draft, source, sourceCount]);

  return <Dialog open title="Зеркало эскиза" onCancel={onCancel} confirmDisabled={busy || !draft?.state}
    onConfirm={() => onConfirm(params)}>
    <fieldset disabled={busy} aria-busy={busy}
      style={{border: 0, padding: 0, margin: 0, minWidth: 0, display: 'grid', gap: 10}}>
      <div className="bc-parameter">
        <label htmlFor={`${id}-axis`}>
          <span aria-hidden="true"><TechnicalIcon kind="direction" size={18}/></span>Ось отражения
        </label>
        <select id={`${id}-axis`} value={axis} onChange={event => setAxis(event.target.value === 'u' ? 'u' : 'v')}
          style={{font: 'inherit', color: 'inherit', background: 'var(--panel, #fff)',
            border: '1px solid var(--line, #8994a3)', padding: '5px 8px', minWidth: 0}}>
          <option value="u">U (горизонтальная)</option>
          <option value="v">V (вертикальная)</option>
        </select>
      </div>
      <ParameterField label="Смещение оси (мм)" icon="length" value={offsetText}
        onChange={setOffsetText} error={offsetError}
        help={axis === 'u' ? 'Координата V горизонтальной оси' : 'Координата U вертикальной оси'}/>
      <div className="bc-parameter">
        <label htmlFor={`${id}-name`}>
          <span aria-hidden="true"><TechnicalIcon kind="profile" size={18}/></span>Имя копии
        </label>
        <div className="bc-parameter-input">
          <input id={`${id}-name`} type="text" required value={name} onChange={event => setName(event.target.value)}
            aria-invalid={Boolean(nameError)} aria-describedby={nameError ? `${id}-name-error` : undefined}/>
        </div>
        {nameError && <div id={`${id}-name-error`} className="bc-parameter-error" role="alert">{nameError}</div>}
      </div>
    </fieldset>
    {preview && <MirrorPreview {...preview} axis={axis} offset={params.offset}/>}
    {draft?.state && !preview && <small role="status">Предпросмотр недоступен.</small>}
    {(error || draft?.error) && <div role="alert" className="bc-parameter-error">{error || draft?.error}</div>}
  </Dialog>;
}
