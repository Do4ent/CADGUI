import type {BooleanTopologyEntry, ExactModelState} from '../kernel/types';
import type {KernelClient} from '../kernel/client';
import type {SketchModelState} from './types';
import {booleanSourceNames} from './booleanSourceNames';
import {orderedSketchBodyFeatures} from './cutGraph';

type Client = Pick<KernelClient, 'inspectBooleanTopology' | 'inspectPlanarFaces'>;
type Entry = BooleanTopologyEntry;
export type ChainRow = Pick<Entry, 'kind' | 'targets' | 'status'> & {
  key: string;
  label: string;
  /** Longest path when two branches from the same source meet again. */
  steps: number;
  /** At least one continuation could not be verified. */
  partial: boolean;
};

function combine(rows: ChainRow[], previous?: ChainRow): ChainRow {
  const targets = [...new Set(rows.flatMap(row => row.targets))].sort((a, b) => a - b);
  const partial = !!previous?.partial || rows.some(row => row.partial || row.status === 'unknown');
  const merged = previous?.status === 'merged' || rows.some(row => row.status === 'merged') ||
    rows.reduce((total, row) => total + row.targets.length, 0) > targets.length;
  const unchanged = (!previous || previous.status === 'unchanged') &&
    rows.every(row => row.status === 'unchanged');
  return {
    ...rows[0], targets, partial,
    steps: rows.reduce((longest, row) => Math.max(longest, row.steps), 0),
    status: !targets.length ? partial ? 'unknown' : 'deleted'
      : targets.length > 1 ? 'split'
      : merged ? 'merged' : unchanged ? 'unchanged' : 'modified',
  };
}

/** Compose only within one operand snapshot. A missing edge history is not
 * evidence of deletion. Never carry the previous ordinal into the result. */
export function advanceChain(rows: ChainRow[], entries: Entry[]): ChainRow[] {
  const lookup = new Map(entries.map(entry => [entry.kind + ':' + entry.index, entry]));
  return rows.map(row => {
    const next = {...row, steps: row.steps + 1};
    if (!row.targets.length) return next;
    return combine(row.targets.map(index => {
      const match = lookup.get(row.kind + ':' + index);
      return {...next, targets: match?.targets ?? [], status: match?.status ?? 'unknown'};
    }), row);
  });
}

/** Re-evaluate the ancestor subgraph in rebuild order, once per operation.
 * Each worker call checks the result BREP before we use it as the next input. */
export async function traceBooleanChain(
  state: SketchModelState, exact: ExactModelState, featureId: string, client: Client,
): Promise<ChainRow[]> {
  const order = orderedSketchBodyFeatures(state).filter(node => node.kind !== 'cut');
  const selected = order.find(node => node.feature.id === featureId);
  if (!selected) throw Error('Булева операция отсутствует.');
  const required = new Set([selected.feature.bodyId]);
  for (const {feature} of [...order].reverse()) {
    if (required.has(feature.bodyId)) {
      required.add(feature.aBodyId);
      required.add(feature.bBodyId);
    }
  }

  const bodies = new Map(exact.bodies.map(body => [body.id, body]));
  const suppressed = new Set(state.suppressedFeatures?.map(record => record.featureId));
  const results = new Map<string, ChainRow[]>();
  for (const {feature} of order) {
    if (!required.has(feature.bodyId)) continue;
    const a = bodies.get(feature.aBodyId), b = bodies.get(feature.bBodyId);
    const result = bodies.get(feature.bodyId);
    if (!a || !b || !result || suppressed.has(feature.id)) {
      throw Error('Не удалось проверить цепочку. Восстановите отсутствующие или подавленные операции.');
    }
    const {entries} = await client.inspectBooleanTopology({
      op: 'boolean-topology', operation: 'operation' in feature ? feature.operation : 'fuse',
      a: a.brep, b: b.brep, result: result.brep,
    });
    const output = new Map<string, ChainRow>();
    for (const slot of ['a', 'b'] as const) {
      const input = slot === 'a' ? a : b;
      const prior = results.get(input.id);
      const local = entries.filter(entry => entry.operand === slot);
      let rows: ChainRow[];
      if (prior) {
        rows = advanceChain(prior, local);
      } else {
        const names = await booleanSourceNames(state, exact, slot, input.id, local,
          brep => client.inspectPlanarFaces(brep));
        rows = [...names].map(([entry, name]) => ({
          kind: entry.kind, key: entry.kind + ':' + name.key, label: input.name + ' · ' + name.label,
          steps: 1, status: entry.status, targets: entry.targets, partial: entry.status === 'unknown',
        }));
      }
      for (const row of rows) {
        const other = output.get(row.key);
        output.set(row.key, other ? combine([other, row]) : row);
      }
    }
    results.set(feature.bodyId, [...output.values()]);
  }
  return results.get(selected.feature.bodyId)!;
}
