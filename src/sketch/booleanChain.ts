import {cutWallNames} from './cutWallNames';
import type {BooleanTopologyEntry, ExactModelState} from '../kernel/types';
import type {KernelClient} from '../kernel/client';
import type {SketchModelState} from './types';
import {booleanSourceNames, namedTopologyEntries, uniqueEdgeNamer} from './booleanSourceNames';
import {sketchCutTool} from './cutTool';
import {featureInputs, orderedSketchBodyFeatures} from './cutGraph';

type Client = Pick<KernelClient, 'inspectBooleanTopology' | 'inspectPlanarFaces'>;
type Entry = BooleanTopologyEntry;
export type ChainRow = Pick<Entry, 'kind' | 'targets' | 'status'> & {
  key: string;
  label: string;
  /** Longest path when two branches from the same source meet again. */
  steps: number;
  /** At least one continuation could not be verified. */
  partial: boolean;
  /** A merge occurred even if the current result still has multiple targets. */
  hasMerge?: true;
};

function combine(rows: ChainRow[], previous?: ChainRow): ChainRow {
  const targets = [...new Set(rows.flatMap(row => row.targets))].sort((a, b) => a - b);
  const partial = !!previous?.partial || rows.some(row => row.partial || row.status === 'unknown');
  const merged = previous?.status === 'merged' || rows.some(row => row.status === 'merged') ||
    rows.reduce((total, row) => total + row.targets.length, 0) > targets.length;
  const hasMerge = merged || previous?.hasMerge || rows.some(row => row.hasMerge);
  const unchanged = (!previous || previous.status === 'unchanged') &&
    rows.every(row => row.status === 'unchanged');
  return {
    ...rows[0], targets, partial,
    ...(hasMerge && {hasMerge: true}),
    steps: rows.reduce((longest, row) => Math.max(longest, row.steps), 0),
    status: !targets.length ? partial ? 'unknown' : 'deleted'
      : targets.length > 1 ? 'split'
      : merged ? 'merged' : unchanged ? 'unchanged' : 'modified',
  };
}

/** The kernel keeps a split status when one fragment also has another origin. */
function sharedTopologyEntries(entries: Entry[]): Set<Entry> {
  const owners = {face: new Map<number, Entry>(), edge: new Map<number, Entry>()};
  const shared = new Set<Entry>();
  for (const entry of entries) {
    const byIndex = owners[entry.kind];
    for (const target of entry.targets) {
      const owner = byIndex.get(target);
      if (!owner) byIndex.set(target, entry);
      else if (owner !== entry) {
        shared.add(owner);
        shared.add(entry);
      }
    }
  }
  return shared;
}

/** Compose only within one operand snapshot. A missing edge history is not
 * evidence of deletion. Never carry the previous ordinal into the result. */
export function advanceChain(
  rows: ChainRow[], entries: Entry[], shared?: ReadonlySet<Entry>,
): ChainRow[] {
  const lookup = new Map(entries.map(entry => [entry.kind + ':' + entry.index, entry]));
  return rows.map(row => {
    const next = {...row, steps: row.steps + 1};
    if (!row.targets.length) return next;
    return combine(row.targets.map(index => {
      const match = lookup.get(row.kind + ':' + index);
      return {
        ...next, targets: match?.targets ?? [], status: match?.status ?? 'unknown',
        ...(match && shared?.has(match) && {hasMerge: true}),
      };
    }), row);
  });
}

/** Cut openings are intersections, so neither input needs to have had
 * an edge there. Use the two verified faces on the actual result. */
function addOpeningEdges(
  rows: Map<string, ChainRow>, walls: Set<string>, adjacency: number[][], entries: Entry[],
) {
  const faces = new Map<number, ChainRow | null>();
  const occupied = new Set<number>();
  const targetFaces = new Set(entries.filter(e => e.operand === 'a' && e.kind === 'face')
    .flatMap(e => e.targets));
  for (const row of rows.values()) {
    if (row.kind === 'edge') {
      for (const target of row.targets) occupied.add(target);
      continue;
    }
    for (const target of row.targets) {
      const uncertain = row.partial || row.hasMerge || row.status === 'merged' ||
        row.targets.length !== 1 || faces.has(target);
      faces.set(target, uncertain ? null : row);
    }
  }
  const names = new Map<number, {key: string; label: string}>();
  const addEdge = uniqueEdgeNamer(names);
  for (const [index, adjacent] of adjacency.entries()) {
    if (adjacent.length !== 2 || !adjacent.some(index => targetFaces.has(index))) continue;
    const [a, b] = adjacent.map(id => faces.get(id));
    if (!a || !b || walls.has(a.key) === walls.has(b.key)) continue;
    addEdge(index, a, b);
  }
  for (const [index, name] of names) {
    const key = 'edge:' + name.key;
    if (occupied.has(index) || rows.has(key)) continue;
    rows.set(key, {kind: 'edge', key, label: name.label, steps: 1,
      targets: [index], status: 'modified', partial: false});
  }
}

/** Re-evaluate the ancestor subgraph in rebuild order, once per operation.
 * Each worker call checks the result BREP before we use it as the next input. */
export async function traceBooleanChain(
  state: SketchModelState, exact: ExactModelState, featureId: string, client: Client,
): Promise<ChainRow[]> {
  const order = orderedSketchBodyFeatures(state);
  const selected = order.find(node => node.feature.id === featureId);
  if (!selected) throw Error('Булева операция отсутствует.');
  const required = new Set([selected.feature.bodyId]);
  for (const node of [...order].reverse()) {
    if (required.has(node.feature.bodyId)) {
      for (const id of featureInputs(node)) required.add(id);
    }
  }

  const bodies = new Map(exact.bodies.map(body => [body.id, body]));
  const suppressed = new Set(state.suppressedFeatures?.map(record => record.featureId));
  const results = new Map<string, ChainRow[]>();
  for (const node of order) {
    const {feature} = node;
    if (!required.has(feature.bodyId)) continue;
    const [first, second] = featureInputs(node);
    const a = bodies.get(first), b = bodies.get(second);
    const result = bodies.get(feature.bodyId);
    if (!a || (!b && node.kind !== 'cut') || !result || suppressed.has(feature.id)) {
      throw Error('Не удалось проверить цепочку. Восстановите отсутствующие или подавленные операции.');
    }
    const tool = node.kind === 'cut'
      ? await sketchCutTool(state, exact, node.feature, brep => client.inspectPlanarFaces(brep))
      : undefined;
    const {entries, cutEndFace, cutShoulderFace, cutToolPlanes, resultEdgeFaces} = await client.inspectBooleanTopology(node.kind === 'cut' ? {
      op: 'boolean-topology', operation: 'cut', a: a.brep, result: result.brep,
      b: tool!,
    } : {
      op: 'boolean-topology', operation: node.kind === 'fusion' ? 'fuse' : node.feature.operation,
      a: a.brep, b: b!.brep, result: result.brep,
    });
    const shared = sharedTopologyEntries(entries);
    const output = new Map<string, ChainRow>();
    const walls = new Set<string>();
    if (node.kind === 'cut' && tool) {
      const cut = node.feature;
      const names = cutWallNames(state, cut, tool, cutToolPlanes ?? []);
      for (const name of names.values()) walls.add(name.key);
      if (cut.counterbore && cutShoulderFace !== undefined) names.set(cutShoulderFace, {
        key: 'face:' + JSON.stringify([cut.id, cut.sketchId, 'counterbore-shoulder']), label: 'Уступ цековки',
      });
      if (cutEndFace !== undefined) names.set(cutEndFace, {
        key: 'face:' + JSON.stringify([cut.id, cut.sketchId, 'cut-floor']), label: 'Дно вырезания',
      });
      // A tool edge can survive even after one of its supporting planes
      // disappears. Only expose a semantic edge if both supports survive.
      const supports = new Map(names);
      for (const entry of entries) {
        if (entry.operand !== 'b' || entry.kind !== 'face') continue;
        if (!entry.targets.length || shared.has(entry) || entry.status === 'merged' ||
            entry.status === 'unknown') supports.delete(entry.index);
      }
      const named = namedTopologyEntries(entries, 'b', supports);
      for (const entry of entries) {
        if (entry.operand !== 'b' || !entry.targets.length) continue;
        const name = entry.kind === 'face' ? names.get(entry.index) : named.get(entry);
        if (!name) continue;
        const key = entry.kind === 'edge' ? 'edge:' + name.key : name.key;
        output.set(key, {
          kind: entry.kind, key, label: result.name + ' · ' + name.label, steps: 1,
          status: entry.status, targets: entry.targets, partial: entry.status === 'unknown',
          ...(shared.has(entry) && {hasMerge: true}),
        });
      }
    }
    for (const slot of ['a', 'b'] as const) {
      const input = slot === 'a' ? a : b;
      if (!input) continue;
      const prior = results.get(input.id);
      const local = entries.filter(entry => entry.operand === slot);
      let rows: ChainRow[];
      if (prior) {
        rows = advanceChain(prior, local, shared);
      } else {
        const names = await booleanSourceNames(state, exact, slot, input.id, local,
          brep => client.inspectPlanarFaces(brep));
        rows = [...names].map(([entry, name]) => ({
          kind: entry.kind, key: entry.kind + ':' + name.key, label: input.name + ' · ' + name.label,
          steps: 1, status: entry.status, targets: entry.targets, partial: entry.status === 'unknown',
          ...(shared.has(entry) && {hasMerge: true}),
        }));
      }
      for (const row of rows) {
        const other = output.get(row.key);
        output.set(row.key, other ? combine([other, row]) : row);
      }
    }
    if (walls.size && resultEdgeFaces) addOpeningEdges(output, walls, resultEdgeFaces, entries);
    results.set(feature.bodyId, [...output.values()]);
  }
  return results.get(selected.feature.bodyId)!;
}
