import type {EvolutionData, OcctKernel, ShapeHandle} from 'occt-wasm';
import type {BooleanTopologyEntry, BooleanTopologyInspection} from './types';

const invalid = () => new Error('Ядро вернуло некорректные связи элементов.');
function ordinal(value: number, limit: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value >= limit) throw invalid();
  return value;
}

/** Decode the OCCT indexed history of one Boolean. Generated geometry
 * (such as a new intersection edge) is not a continuation of its parent.
 * Only unchanged or modified subshapes of the same kind can be successors. */
export function booleanTopology(
  kernel: OcctKernel, inputs: [ShapeHandle, ShapeHandle], history: EvolutionData,
): BooleanTopologyInspection {
  const entries: BooleanTopologyEntry[] = [];
  for (const kind of ['face', 'edge'] as const) {
    const isFace = kind === 'face';
    const resultCount = kernel.subShapeCount(history.result, kind);
    const modified = isFace ? history.modifiedIndexed : history.edgeModifiedIndexed;
    const deleted = isFace ? history.deletedIndexed : history.edgeDeletedIndexed;
    const sources = inputs.map((input, slot) => {
      const positions = kernel.subShapesIndexed(history.result, input, kind);
      if (positions.length !== kernel.subShapeCount(input, kind)) throw invalid();
      const owners = isFace ? undefined : kernel.ancestorsIndexed(input, 'edge', 'face');
      return positions.map((position, index) => {
        const targets = position === -1 ? [] : [ordinal(position, resultCount)];
        const entry: BooleanTopologyEntry = {
          operand: slot === 0 ? 'a' : 'b', kind, index, targets,
          status: targets.length ? 'unchanged' : 'unknown',
        };
        if (owners) {
          entry.adjacentFaces = Array.from(owners.values.subarray(owners.offsets[index], owners.offsets[index + 1]));
        }
        entries.push(entry);
        return entry;
      });
    });
    function source(slot: number, index: number) {
      const list = sources[ordinal(slot, sources.length)];
      return list[ordinal(index, list.length)];
    }
    // OCCT encodes [operand, source index, count, TopAbs kind, result index, ...].
    for (let cursor = 0; cursor < modified.length;) {
      const row = source(modified[cursor++], modified[cursor++]);
      const count = modified[cursor++];
      if (!Number.isSafeInteger(count) || count < 0 || count * 2 > modified.length - cursor) throw invalid();
      const targets = new Set(row.targets);
      for (let i = 0; i < count; i++) {
        const type = modified[cursor++], target = modified[cursor++];
        if (type === (isFace ? 4 : 6)) targets.add(ordinal(target, resultCount));
      }
      row.targets = [...targets].sort((a, b) => a - b);
      if (targets.size) row.status = targets.size > 1 ? 'split' : 'modified';
    }
    for (let i = 0; i < deleted.length; i += 2) {
      const row = source(deleted[i], deleted[i + 1]);
      if (row.targets.length) throw invalid();
      row.status = 'deleted';
    }
    // Count origins separately for faces and edges. A split remains ambiguous
    // even if one of its fragments is shared with another source.
    const origins = new Map<number, number>();
    for (const list of sources) for (const row of list) {
      for (const target of row.targets) origins.set(target, (origins.get(target) ?? 0) + 1);
    }
    for (const list of sources) for (const row of list) {
      if (row.targets.length === 1 && origins.get(row.targets[0])! > 1) row.status = 'merged';
    }
  }
  return {kind: 'boolean-topology', entries};
}
