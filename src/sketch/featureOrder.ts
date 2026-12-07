import {orderedSketchBodyFeatures, type SketchBodyFeature} from './cutGraph';
import type {SketchModelState} from './types';

function operands(node: SketchBodyFeature): string[] {
  return node.kind === 'cut'
    ? [node.feature.targetBodyId]
    : [node.feature.aBodyId, node.feature.bBodyId];
}

/** Swap adjacent independent operations without moving any other operation. */
export function planSiblingFeatureMove(
  state: SketchModelState, featureId: string, direction: -1 | 1,
): SketchModelState | null {
  const order = orderedSketchBodyFeatures(state);
  const index = order.findIndex(node => node.feature.id === featureId);
  const neighborIndex = index + direction;
  const current = order[index];
  const neighbor = order[neighborIndex];
  if (!current || !neighbor) return null;

  const currentInputs = operands(current);
  const neighborInputs = operands(neighbor);
  if (currentInputs.includes(neighbor.feature.bodyId) ||
      neighborInputs.includes(current.feature.bodyId)) return null;
  if (state.suppressedFeatures?.some(record =>
    record.featureId === featureId || record.featureId === neighbor.feature.id)) return null;

  const swap = <T extends {id: string}>(features: readonly T[]) => {
    const first = features.find(feature => feature.id === featureId)!;
    const second = features.find(feature => feature.id === neighbor.feature.id)!;
    return features.map(feature => feature === first ? second : feature === second ? first : feature);
  };
  const expected = order.map(node => node.feature.id);
  [expected[index], expected[neighborIndex]] = [expected[neighborIndex], expected[index]];
  const next = current.kind !== neighbor.kind ? state
    : current.kind === 'cut' ? {...state, cuts: swap(state.cuts ?? [])}
    : current.kind === 'fusion' ? {...state, fusions: swap(state.fusions ?? [])}
    : {...state, bodyBooleans: swap(state.bodyBooleans ?? [])};
  const candidate = current.kind !== neighbor.kind || state.derivedFeatureOrder
    ? {...next,derivedFeatureOrder:expected} : next;
  return orderedSketchBodyFeatures(candidate).every((node, i) => node.feature.id === expected[i])
    ? candidate
    : null;
}

/** Restore the historical priority while keeping every suppressed feature in place. */
export function planResetDerivedFeatureOrder(state: SketchModelState): SketchModelState | null {
  const {derivedFeatureOrder, ...defaultState} = state;
  if (!derivedFeatureOrder) return null;

  const oldPositions = new Map(derivedFeatureOrder.map((id, index) => [id, index]));
  const defaultOrder = orderedSketchBodyFeatures(defaultState).map(node => node.feature.id);
  const defaultPositions = new Map(defaultOrder.map((id, index) => [id, index]));
  for (const {featureId} of state.suppressedFeatures ?? []) {
    const oldIndex = oldPositions.get(featureId);
    if (oldIndex === undefined) continue;
    const defaultIndex = defaultPositions.get(featureId)!;
    const crossed = defaultOrder.some((id, index) => (oldPositions.get(id)! < oldIndex) !== (index < defaultIndex));
    if (crossed) return null;
  }
  return defaultState;
}
