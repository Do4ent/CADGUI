import {useEffect, useState} from 'react';
import {kernelClient} from '../kernel/client';
import type {ExactModelState} from '../kernel/types';
import {resolveExtrusionCapReference} from './extrusionCapReferences';
import {resolveExtrusionSideReference} from './extrusionSideReferences';
import type {SketchModelState} from './types';

type Role = Parameters<typeof resolveExtrusionCapReference>[2]['role'];
type Resolution = Awaited<ReturnType<typeof resolveExtrusionCapReference> |
  ReturnType<typeof resolveExtrusionSideReference>>;
type Edge = Omit<Parameters<typeof resolveExtrusionSideReference>[2], 'featureId'>;
type Selection = {role: Role} | {edge: Edge};

const edgeValue = ({sketchId, startId, endId}: Edge) => JSON.stringify([sketchId, ...[startId, endId].sort()]);

interface Props {
  featureId: string;
  state: SketchModelState;
  exact: ExactModelState;
  onDraft?: (edge: Edge, sourceBodyId: string) => void;
  onShell?: (role: Role, sourceBodyId: string) => void;
}

const descriptions: Record<Extract<Resolution, {status: 'unresolved'}>['reason'], string> = {
  'invalid-reference': 'Недопустимая ссылка на грань.',
  'missing-extrusion': 'Операция выдавливания удалена.',
  suppressed: 'Операция выдавливания подавлена.',
  'missing-sketch': 'Исходный эскиз отсутствует.',
  'missing-body': 'Результат выдавливания отсутствует.',
  'invalid-source': 'Не удалось подтвердить связь тела с выдавливанием.',
  'inspection-failed': 'Ядро не смогло проверить грани тела.',
  'missing-cap': 'Плоская грань в ожидаемом положении отсутствует.',
  'ambiguous-cap': 'В ожидаемом положении найдено несколько граней.',
  'missing-edge': 'Ребро исходного эскиза отсутствует.',
  'missing-side': 'Боковая грань в ожидаемом положении отсутствует.',
  'ambiguous-side': 'В ожидаемом положении найдено несколько боковых граней.',
};

export function ExtrusionCapInspector({featureId, state, exact, onShell, onDraft}: Props) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [result, setResult] = useState<{
    featureId: string;
    state: SketchModelState;
    exact: ExactModelState;
    selection: Selection;
    resolution: Resolution;
  } | null>(null);

  useEffect(() => {
    if (!selection) return;
    let active = true;
    const inspect = (brep: string) => kernelClient.inspectPlanarFaces(brep);
    const pending = 'role' in selection
      ? resolveExtrusionCapReference(state, exact, {featureId, role: selection.role}, inspect)
      : resolveExtrusionSideReference(state, exact, {featureId, ...selection.edge}, inspect);
    void pending.then(resolution => {
      if (active) setResult({featureId, state, exact, selection, resolution});
    });
    return () => {active = false;};
  }, [featureId, selection, state, exact]);

  const resolution = result?.featureId === featureId && result.state === state &&
    result.exact === exact && result.selection === selection ? result.resolution : null;
  const sketchId = state.extrusions.find(feature => feature.id === featureId)?.sketchId;
  const sketch = state.sketches.find(sketch => sketch.id === sketchId);
  const edges = sketch?.closed && !sketch.geometry && sketch.points.length >= 3
    ? sketch.points.map(({id: startId}, index, points) => ({
      sketchId: sketch.id, startId, endId: points[(index + 1) % points.length].id,
    }))
    : [];
  const selectedEdge = selection && 'edge' in selection ? selection.edge : null;
  const selectedValue = selectedEdge ? edgeValue(selectedEdge) : '';
  const role = selection && 'role' in selection ? selection.role : null;
  const reference = selectedEdge ? `side/${selectedEdge.startId}/${selectedEdge.endId}` : role;

  return <section className="feature-suppression-controls" aria-label="Грани выдавливания">
    <button type="button" aria-pressed={role === 'start-cap'} onClick={() => setSelection({role: 'start-cap'})}>
      Начальная грань
    </button>
    <button type="button" aria-pressed={role === 'end-cap'} onClick={() => setSelection({role: 'end-cap'})}>
      Конечная грань
    </button>
    {edges.length > 0 && <select aria-label="Боковая грань" style={{borderRadius: 0}}
      value={edges.some(edge => edgeValue(edge) === selectedValue) ? selectedValue : ''}
      onChange={event => {
        const edge = edges.find(edge => edgeValue(edge) === event.target.value);
        setSelection(edge ? {edge} : null);
      }}>
      <option value="">Боковая грань</option>
      {edges.map(edge => <option key={edgeValue(edge)} value={edgeValue(edge)}>
        {edge.startId} → {edge.endId}
      </option>)}
    </select>}
    {reference && <div role="status">
      <code>{featureId}/{reference}</code>
      <p>{!resolution ? 'Проверка грани…'
        : resolution.status === 'resolved' ? `Грань №${resolution.face.faceIndex} в текущем теле.`
        : descriptions[resolution.reason]}</p>
    </div>}
    {onShell && role && resolution?.status === 'resolved' &&
      <button type="button" data-workspace-action="shell" onClick={() => onShell(role, resolution.bodyId)}>Оболочка</button>}
    {onDraft && selectedEdge && resolution?.status === 'resolved' &&
      <button type="button" onClick={() => onDraft(selectedEdge, resolution.bodyId)}>Уклон</button>}
  </section>;
}
