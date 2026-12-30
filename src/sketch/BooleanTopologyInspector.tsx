import {ModifierDialog} from './ModifierDialog';
import {inspectModifierSource, modifierEdge, type EdgeModifier} from './edgeModifier';
import {useMemo, useState} from 'react';
import type {ChainRow} from './booleanChain';
import {booleanSourceNames} from './booleanSourceNames';
import {kernelClient} from '../kernel/client';
import type {KernelBodyResult, BooleanTopologyInspection, ExactModelState} from '../kernel/types';
import type {EdgeModifierFeature, SketchModelState} from './types';

interface Props {
  featureId: string;
  state: SketchModelState;
  exact: ExactModelState;
  revision: object;
  onCommit: (feature: EdgeModifierFeature, result: KernelBodyResult) => Promise<void>;
}

type Entry = BooleanTopologyInspection['entries'][number];
type InspectionState =
  | {status: 'pending'}
  | {status: 'ready'; value: BooleanTopologyInspection; names: Awaited<ReturnType<typeof booleanSourceNames>>}
  | {status: 'error'; message: string};

type ChainInspectionState =
  | {status: 'pending'}
  | {status: 'ready'; rows: ChainRow[]}
  | {status: 'error'; message: string};

const statusLabels = {
  unchanged: 'Без изменений',
  modified: 'Изменено',
  split: 'Разделено',
  merged: 'Объединено',
  deleted: 'Удалено',
  unknown: 'Не определено',
} satisfies Record<Entry['status'], string>;

export function BooleanTopologyInspector({featureId, state, exact, revision, onCommit}: Props) {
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

  const isInput = (producer: {bodyId: string}) =>
    producer.bodyId === feature.aBodyId || producer.bodyId === feature.bBodyId;
  const hasTraceableInput = state.extrusions.some(isInput) || state.cuts?.some(isInput) || state.fusions?.some(isInput) || state.bodyBooleans?.some(isInput);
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
    {hasTraceableInput && <ChainInspector revision={revision} onCommit={onCommit} featureId={featureId} state={state} exact={exact}
      disabled={!a || !b || !result} />}
  </section>;
}

export function ChainInspector({featureId, state, exact, disabled, revision, onCommit}: Props & {disabled: boolean}) {
  const snapshot = useMemo(() => ({featureId, state, exact}), [featureId, state, exact]);
  const [command, setCommand] = useState<{
    snapshot: typeof snapshot; revision: object; kind: EdgeModifier; row: ChainRow;
  }>();
  const [chainInspection, setChainInspection] = useState<{snapshot: typeof snapshot; result: ChainInspectionState}>();
  const [chainSelection, setChainSelection] = useState<{featureId: string; key: string}>();

  const chain = chainInspection?.snapshot === snapshot ? chainInspection.result : undefined;
  const chainRows = chain?.status === 'ready' ? chain.rows : [];
  const extrusion = state.extrusions.find(feature => feature.id === featureId);
  const sourceLabel = extrusion ? 'Ребро выдавливания' : state.cuts?.some(cut => cut.id === featureId)
    ? 'Исходный элемент вырезания' : 'Элемент исходного выдавливания';
  const selectedChainRow = chainSelection?.featureId === featureId
    ? chainRows.find(row => row.key === chainSelection.key)
    : undefined;

  const edgeIndex = selectedChainRow && modifierEdge(chainRows, selectedChainRow);
  const owner = extrusion ?? [...(state.cuts ?? []), ...(state.fusions ?? []), ...(state.bodyBooleans ?? [])]
    .find(feature => feature.id === featureId);
  const body = exact.bodies.find(item => item.id === owner?.bodyId);
  const active = command?.snapshot === snapshot && command.revision === revision &&
    command.row === selectedChainRow ? command : undefined;

  async function inspectChain() {
    const pending = {snapshot, result: {status: 'pending'}} as const;
    setChainInspection(pending);

    function settle(result: ChainInspectionState) {
      setChainInspection(previous => previous === pending ? {snapshot, result} : previous);
    }

    try {
      const rows = await inspectModifierSource(state, exact, featureId, kernelClient);
      settle({status: 'ready', rows});
    } catch (error) {
      settle({status: 'error', message: error instanceof Error ? error.message : String(error)});
    }
  }

  return <section className="feature-suppression-controls" aria-label={extrusion ? 'Рёбра выдавливания' : 'Цепочка связей'}>
      <button type="button" disabled={disabled || chain?.status === 'pending'}
        onClick={inspectChain}>{extrusion ? 'Проверить рёбра' : 'Проверить цепочку'}</button>
      {chain?.status === 'pending' && <p role="status">{extrusion ? 'Проверка рёбер…' : 'Проверка цепочки…'}</p>}
      {chain?.status === 'error' && <p role="alert">{extrusion ? 'Не удалось проверить рёбра.' : 'Не удалось проверить цепочку.'} {chain.message}</p>}
      {chain?.status === 'ready' && chainRows.length === 0 &&
        <p role="status">{extrusion ? 'Однозначно определённые рёбра не найдены.' : 'Именованные грани и рёбра не найдены.'}</p>}
      {chainRows.length > 0 && <select aria-label={sourceLabel}
        style={{borderRadius: 0, maxWidth: '100%'}} value={selectedChainRow?.key ?? ''}
        onChange={event => setChainSelection({featureId, key: event.target.value})}>
        <option value="">{sourceLabel}</option>
        {chainRows.map(row => <option key={row.key} value={row.key}>
          {extrusion ? row.label : <>{row.label} · {row.kind === 'face' ? 'грань' : 'ребро'} — {statusLabels[row.status]}</>}
        </option>)}
      </select>}
      {selectedChainRow && <div role="status">
        {extrusion ? <p>{selectedChainRow.label} · Ребро №{edgeIndex} в текущем теле.</p> : <>
        <p>{selectedChainRow.label} · {selectedChainRow.kind === 'face' ? 'грань' : 'ребро'}. {statusLabels[selectedChainRow.status]}.</p>
        <p>Шагов: {selectedChainRow.steps}.</p>
        <p>{selectedChainRow.targets.length > 0
          ? `${selectedChainRow.kind === 'face' ? 'Грани' : 'Рёбра'} результата: ${selectedChainRow.targets.map(target => `№${target}`).join(', ')}.`
          : selectedChainRow.status === 'unknown'
            ? 'Связь с результатом не подтверждена.'
            : 'Связанные элементы результата отсутствуют.'}</p>
        {selectedChainRow.partial && <p>Часть путей до результата не подтверждена.</p>}
        </>}
      </div>}
      {selectedChainRow?.kind === 'edge' && (edgeIndex === undefined
        ? <p>Для обработки требуется одно однозначно определённое ребро.</p>
        : <div style={{display: 'flex', gap: 4, flexWrap: 'wrap'}}>
          {(['fillet','chamfer'] as const).map(kind => <button type="button" key={kind}
            data-workspace-action={kind}
            disabled={disabled || !body}
            onClick={() => setCommand({kind, snapshot, revision, row: selectedChainRow})}>
            {kind === 'fillet' ? 'Скругление ребра' : 'Фаска ребра'}
          </button>)}
        </div>)}
      {active && body && edgeIndex !== undefined && <ModifierDialog
        kind={active.kind} targetLabel={active.row.label} bodyName={body.name}
        preview={async size => {
          const result = await kernelClient.execute({
            op: 'edge-modifier', kind: active.kind, brep: body.brep, edgeIndex, size,
          });
          if (typeof result === 'string') throw Error('Ядро не вернуло тело.');
          return result;
        }}
        onConfirm={async (result, size) => {
          await onCommit({id: crypto.randomUUID(), bodyId: crypto.randomUUID(), sourceBodyId: body.id,
            edgeKey: active.row.key, kind: active.kind, size}, result);
          setCommand(undefined);
        }}
        onCancel={() => setCommand(undefined)} />}
    </section>;
}
