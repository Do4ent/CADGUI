import {upsertExactBody} from '../kernel/model';
import type {ExactModelState, KernelBodyResult} from '../kernel/types';
import {traceBooleanChain, type ChainRow} from './booleanChain';
import type {DraftFeature, EdgeModifierFeature, ShellFeature, SketchModelState} from './types';
import type {KernelClient} from '../kernel/client';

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

export function modifierTitle(feature: EdgeModifierFeature | ShellFeature | DraftFeature) {
  if ('angle' in feature) return 'Уклон ' + feature.angle + '°';
  if ('thickness' in feature) {
    return 'Оболочка ' + feature.thickness + ' мм ' + (feature.direction === 'inward' ? 'внутрь' : 'наружу');
  }
  return (feature.kind === 'fillet' ? 'Скругление' : 'Фаска') + ' ' + feature.size + ' мм';
}

type Client = Pick<KernelClient, 'inspectBooleanTopology' | 'inspectPlanarFaces' | 'execute'>;

/** Re-resolve the semantic key against the current source, never a saved ordinal. */
export async function resolveModifier(
  state: SketchModelState, exact: ExactModelState, feature: EdgeModifierFeature, client: Client,
  cache = new Map<string, ChainRow[]>(),
): Promise<KernelBodyResult> {
  const {sourceBodyId, edgeKey, kind, size} = feature;
  const owner = [...(state.cuts ?? []), ...(state.fusions ?? []), ...(state.bodyBooleans ?? [])]
    .find(item => item.bodyId === sourceBodyId);
  const source = exact.bodies.find(item => item.id === sourceBodyId);
  if (!owner || !source) throw Error('Исходное тело обработки ребра отсутствует.');
  let rows = cache.get(sourceBodyId);
  if (!rows) {
    rows = await traceBooleanChain(state, exact, owner.id, client);
    cache.set(sourceBodyId, rows);
  }
  const row = rows.find(item => item.key === edgeKey);
  const edgeIndex = row && modifierEdge(rows, row);
  if (edgeIndex === undefined) throw Error(modifierTitle(feature) + ' — исходное ребро исчезло или неоднозначно.');
  const result = await client.execute({op: 'edge-modifier', kind, brep: source.brep, edgeIndex, size});
  if (typeof result === 'string') throw Error('Ядро не вернуло тело.');
  return result;
}

export function stageModifiedBody(
  exact: ExactModelState, feature: EdgeModifierFeature | ShellFeature | DraftFeature, result: KernelBodyResult, creating = false,
): ExactModelState {
  const source = exact.bodies.find(body => body.id === feature.sourceBodyId);
  const previous = exact.bodies.find(body => body.id === feature.bodyId);
  if (!source || source.brep === result.brep || result.topology.solids !== 1 ||
      !Number.isFinite(result.volume) || result.volume <= 0 || (creating && previous)) {
    throw Error('Не удалось создать изменённое тело.');
  }
  const name = (modifierTitle(feature) + ' · ' + source.name).slice(0, 200).replace(/[\uD800-\uDBFF]$/, '');
  return upsertExactBody(creating ? {
    ...exact, bodies: exact.bodies.map(body => body === source ? {...body, visible: false} : body),
  } : exact, {id: feature.bodyId, name, brep: result.brep,
    color: previous?.color ?? source.color, visible: previous?.visible ?? true});
}
