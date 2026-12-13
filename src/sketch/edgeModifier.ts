import {upsertExactBody} from '../kernel/model';
import type {ExactModelState, KernelBodyResult} from '../kernel/types';
import type {ChainRow} from './booleanChain';

export type EdgeModifier = 'fillet' | 'chamfer';

/** Only a single confirmed continuation on this snapshot may enter OCCT. */
export function modifierEdge(rows: ChainRow[], selected: ChainRow): number | undefined {
  const [index] = selected.targets;
  if (selected.kind !== 'edge' || selected.partial || selected.hasMerge ||
      !['unchanged', 'modified'].includes(selected.status) || selected.targets.length !== 1 ||
      !Number.isSafeInteger(index) || index < 0 || !rows.includes(selected)) return;
  if (rows.some(row => row !== selected && row.kind === 'edge' && row.targets.includes(index))) return;
  return index;
}

export function stageModifiedBody(
  exact: ExactModelState, sourceId: string, kind: EdgeModifier,
  size: number, result: KernelBodyResult, id: string,
): ExactModelState {
  const source = exact.bodies.find(body => body.id === sourceId);
  if (!source || source.brep === result.brep || result.topology.solids !== 1 ||
      !Number.isFinite(result.volume) || result.volume <= 0 || !Number.isFinite(size) || size <= 0 ||
      exact.bodies.some(body => body.id === id)) {
    throw Error('Не удалось создать изменённое тело.');
  }
  const operation = kind === 'fillet' ? 'Скругление' : 'Фаска';
  const name = (operation + ' ' + size + ' мм · ' + source.name).slice(0, 200).replace(/[\uD800-\uDBFF]$/, '');
  return upsertExactBody({
    ...exact, bodies: exact.bodies.map(body => body === source ? {...body, visible: false} : body),
  }, {id, name, brep: result.brep, color: source.color, visible: true});
}
