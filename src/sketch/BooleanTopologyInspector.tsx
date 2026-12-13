import {useMemo, useState} from 'react';
import {booleanSourceNames} from './booleanSourceNames';
import {kernelClient} from '../kernel/client';
import type {BooleanTopologyInspection, ExactModelState} from '../kernel/types';
import type {SketchModelState} from './types';

interface Props {
  featureId: string;
  state: SketchModelState;
  exact: ExactModelState;
}

type Entry = BooleanTopologyInspection['entries'][number];
type InspectionState =
  | {status: 'pending'}
  | {status: 'ready'; value: BooleanTopologyInspection; names: Awaited<ReturnType<typeof booleanSourceNames>>}
  | {status: 'error'; message: string};

const statusLabels = {
  unchanged: 'Без изменений',
  modified: 'Изменено',
  split: 'Разделено',
  merged: 'Объединено',
  deleted: 'Удалено',
  unknown: 'Не определено',
} satisfies Record<Entry['status'], string>;

export function BooleanTopologyInspector({featureId, state, exact}: Props) {
  const snapshot = useMemo(() => ({featureId, state, exact}), [featureId, state, exact]);
  const [inspection, setInspection] = useState<{snapshot: typeof snapshot; result: InspectionState}>();
  const [selection, setSelection] = useState<{snapshot: typeof snapshot; value: string}>();

  const fusion = state.fusions?.find(feature => feature.id === featureId);
  const boolean = state.bodyBooleans?.find(feature => feature.id === featureId);
  const feature = fusion ?? boolean;
  if (!feature) return null;

  const operation = boolean?.operation ?? 'fuse';
  const a = exact.bodies.find(body => body.id === feature.aBodyId);
  const b = exact.bodies.find(body => body.id === feature.bBodyId);
  const result = exact.bodies.find(body => body.id === feature.bodyId);

  const current = inspection?.snapshot === snapshot ? inspection.result : undefined;
  const entries = current?.status === 'ready' ? current.value.entries : [];
  const names = current?.status === 'ready' ? current.names : undefined;
  const entryValue = (entry: Entry) =>
    `${entry.operand}:${entry.kind}:${names?.get(entry)?.key ?? entry.index}`;
  const selected = selection?.snapshot === snapshot
    ? entries.find(entry => entryValue(entry) === selection.value)
    : undefined;
  const counts = {unchanged: 0, modified: 0, split: 0, merged: 0, deleted: 0, unknown: 0};
  for (const entry of entries) counts[entry.status]++;

  async function inspect() {
    if (!a || !b || !result) return;

    const pending = {snapshot, result: {status: 'pending'}} as const;
    setInspection(pending);
    setSelection(undefined);

    function settle(result: InspectionState) {
      setInspection(previous => previous === pending ? {snapshot, result} : previous);
    }

    try {
      const value = await kernelClient.inspectBooleanTopology({
        op: 'boolean-topology', operation, a: a.brep, b: b.brep, result: result.brep,
      });
      const sources = await Promise.all((['a', 'b'] as const).map(slot =>
        booleanSourceNames(state, exact, slot, slot === 'a' ? a.id : b.id, value.entries,
          brep => kernelClient.inspectPlanarFaces(brep))));
      settle({status: 'ready', value, names: new Map([...sources[0], ...sources[1]])});
    } catch (error) {
      settle({status: 'error', message: error instanceof Error ? error.message : String(error)});
    }
  }

  return <section className="feature-suppression-controls" aria-label="Связи граней и рёбер">
    <p><strong>Связи граней и рёбер</strong></p>
    <button type="button" disabled={!a || !b || !result || current?.status === 'pending'}
      onClick={inspect}>Проверить связи</button>
    {(!a || !b || !result) && <p>Для проверки нужны оба исходных тела и тело результата.</p>}
    {current?.status === 'pending' && <p role="status">Проверка связей…</p>}
    {current?.status === 'error' && <p role="alert">Не удалось проверить связи. {current.message}</p>}
    {current?.status === 'ready' && <>
      <p>Тело A — {a?.name}. Тело B — {b?.name}.</p>
      <p>Номера относятся к текущей геометрии. Для разделённых элементов показаны все части.</p>
      <ul role="list" aria-label="Сводка связей"
        style={{display: 'flex', flexWrap: 'wrap', gap: '4px 12px', listStyle: 'none', margin: '6px 0', padding: 0}}>
        {(Object.keys(statusLabels) as Entry['status'][]).map(status =>
          <li key={status}>{statusLabels[status]} — {counts[status]}</li>)}
      </ul>
      {entries.length > 0 && <select aria-label="Исходная грань или ребро"
        style={{borderRadius: 0, maxWidth: '100%'}} value={selected ? entryValue(selected) : ''}
        onChange={event => setSelection({snapshot, value: event.target.value})}>
        <option value="">Исходная грань или ребро</option>
        {entries.map(entry => <option key={entryValue(entry)} value={entryValue(entry)}>
          Тело {entry.operand === 'a' ? 'A' : 'B'} · {entry.kind === 'face' ? 'грань' : 'ребро'} №{entry.index} {names?.get(entry)?.label} — {statusLabels[entry.status]}
        </option>)}
      </select>}
      {selected && <div role="status">
        <p>{statusLabels[selected.status]}.</p>
        <p>{selected.targets.length > 0
          ? `${selected.kind === 'face' ? 'Грани' : 'Рёбра'} результата: ${selected.targets.map(target => `№${target}`).join(', ')}.`
          : selected.status === 'unknown'
            ? 'Связь с результатом не подтверждена.'
            : 'Связанные элементы результата отсутствуют.'}</p>
      </div>}
    </>}
  </section>;
}
