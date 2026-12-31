import {useMemo, useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import {ParameterField} from '../components/dialog/ParameterField';
import {validateNumber} from '../components/dialog/validation';
import {ParameterSelect} from '../components/dialog/ParameterSelect';
import {TechnicalIcon} from '../components/icons/TechnicalIcon';
import {sketchOutline} from './sketchOutline';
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

function clipAxis(left: number, top: number, right: number, bottom: number, angle: number, offset: number) {
  const radians = angle * Math.PI / 180;
  const dx = Math.cos(radians);
  const dy = -Math.sin(radians);
  // The SVG y coordinate is the negative of sketch V.
  const x = offset * dy;
  const y = -offset * dx;
  const horizontal = dx === 0 ? [-Infinity, Infinity] : [(left - x) / dx, (right - x) / dx];
  const vertical = dy === 0 ? [-Infinity, Infinity] : [(top - y) / dy, (bottom - y) / dy];
  const start = Math.max(Math.min(...horizontal), Math.min(...vertical));
  const end = Math.min(Math.max(...horizontal), Math.max(...vertical));
  return {x1: x + start * dx, y1: y + start * dy, x2: x + end * dx, y2: y + end * dy};
}

function MirrorPreview({source, copy, axis, offset, angle}: {
  source: ReturnType<typeof sketchOutline>;
  copy: ReturnType<typeof sketchOutline>;
  axis: MirrorParams['axis'];
  offset: number;
  angle: number;
}) {
  const horizontal = axis === 'u';
  const position = horizontal ? -offset : offset;
  const [sx, sy, sw, sh] = source.bounds;
  const [cx, cy, cw, ch] = copy.bounds;
  const left = Math.min(sx, cx, axis === 'v' ? position : sx);
  const top = Math.min(sy, cy, axis === 'u' ? position : sy);
  const right = Math.max(sx + sw, cx + cw, axis === 'v' ? position : sx + sw);
  const bottom = Math.max(sy + sh, cy + ch, axis === 'u' ? position : sy + sh);
  const line = axis === 'line' ? clipAxis(left, top, right, bottom, angle, offset) : {
    x1: horizontal ? left : position,
    y1: horizontal ? position : top,
    x2: horizontal ? right : position,
    y2: horizontal ? position : bottom,
  };
  const view = [left, top, right - left, bottom - top].join(' ');
  return <section aria-label="Предпросмотр отражения" style={{display: 'grid', gap: 5}}>
    <svg role="img" aria-label="Исходный эскиз, зеркальная копия и ось отражения" viewBox={view}
      data-mirror-preview style={{width: '100%', height: 190, border: '1px solid var(--line, #8994a3)'}}>
      <line data-mirror-axis-line {...line}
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
  const [axis, setAxis] = useState<MirrorParams['axis']>('v');
  const [angleText, setAngleText] = useState('45');
  const [offsetText, setOffsetText] = useState('0');
  const [name, setName] = useState(defaultName);
  const [linked, setLinked] = useState(false);
  const normalizedOffset = offsetText.replace(',', '.');
  const normalizedAngle = angleText.replace(',', '.');
  const offsetError = validateNumber(normalizedOffset);
  const angleError = axis === 'line' ? validateNumber(normalizedAngle, {min: -180, max: 180}) : undefined;
  const offset = Number(normalizedOffset);
  const angle = axis === 'line' ? Number(normalizedAngle) : undefined;
  const copyName = name.trim();
  const nameError = copyName ? undefined : 'Введите имя копии.';
  const params = useMemo<MirrorParams>(() => ({axis, offset, name: copyName, linked, ...(angle === undefined ? {} : {angle})}),
    [axis, offset, copyName, linked, angle]);

  const draft = useMemo(() => {
    if (offsetError || angleError || nameError) return null;
    try {
      return {state: build(params)};
    } catch (failure) {
      return {error: failure instanceof Error ? failure.message : String(failure)};
    }
  }, [offsetError, angleError, nameError, build, params]);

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

  return <Dialog open title="Зеркало эскиза" onCancel={onCancel} confirmDisabled={busy || !!error || !draft?.state}
    onConfirm={() => onConfirm(params)}>
    <fieldset disabled={busy} aria-busy={busy}
      style={{border: 0, padding: 0, margin: 0, minWidth: 0, display: 'grid', gap: 10}}>
      <ParameterSelect label="Ось отражения" icon="direction" value={axis} onChange={event => {
        const value = event.target.value;
        if (value === 'u' || value === 'v' || value === 'line') setAxis(value);
      }}>
        <option value="u">U (горизонтальная)</option>
        <option value="v">V (вертикальная)</option>
        <option value="line">Произвольная прямая</option>
      </ParameterSelect>
      {axis === 'line' && <ParameterField label="Угол оси" icon="angle" unit="°" value={angleText}
        onChange={setAngleText} error={angleError}
        help="От оси U против часовой стрелки, от −180° до 180°"/>}
      <ParameterField label="Смещение оси (мм)" icon="length" value={offsetText}
        onChange={setOffsetText} error={offsetError}
        help={axis === 'line' ? 'Расстояние от начала координат вдоль левой нормали к прямой'
          : axis === 'u' ? 'Координата V горизонтальной оси' : 'Координата U вертикальной оси'}/>
      <ParameterField label="Имя копии" icon="profile" inputMode="text" value={name}
        onChange={setName} error={nameError}/>
      <label style={{display: 'flex', alignItems: 'center', gap: 5}}>
        <input type="checkbox" checked={linked} onChange={event => setLinked(event.target.checked)}/>
        <span aria-hidden="true"><TechnicalIcon kind="direction" size={18}/></span>
        Связать с исходным эскизом
      </label>
    </fieldset>
    {preview && <MirrorPreview {...preview} axis={axis} offset={offset} angle={angle ?? 0}/>}
    {draft?.state && !preview && <small role="status">Предпросмотр недоступен.</small>}
    {(error || draft?.error) && <div role="alert" className="bc-parameter-error">{error || draft?.error}</div>}
  </Dialog>;
}
