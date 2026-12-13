import {orderedRebuildFeatures, orderedSketchBodyFeatures, type SketchBodyFeature} from './cutGraph';
import {orderedRootFeatures, type SketchRootFeature} from './rootFeatureOrder';
import type {SketchModelState} from './types';

type FeatureMove = {direction: -1 | 1} | {anchorId: string; position: 'before' | 'after'};

function anchoredPosition(from: number, anchor: number, position: 'before' | 'after'): number {
  if (from < 0 || anchor < 0 || from === anchor) return -1;
  const insertion = anchor + (position === 'after' ? 1 : 0);
  return insertion - (from < insertion ? 1 : 0);
}

function crossesSuppressedFeature(
  state: SketchModelState, order: readonly string[], from: number, through: number,
): boolean {
  const affected = order.slice(Math.min(from, through), Math.max(from, through) + 1);
  return state.suppressedFeatures?.some(record => affected.includes(record.featureId)) ?? false;
}

function moveRootFeature(
  state: SketchModelState, roots: SketchRootFeature[], from: number,
  move: FeatureMove,
): SketchModelState | null {
  const order = roots.map(node => node.feature.id);
  const anchor = 'direction' in move ? from + move.direction : order.indexOf(move.anchorId);
  const to = 'direction' in move ? anchor : anchoredPosition(from, anchor, move.position);
  if (to < 0 || to >= order.length || from === to || crossesSuppressedFeature(state, order, from, anchor)) {
    return null;
  }

  const family = roots[from].kind;
  const staysInFamily = family === roots[anchor].kind;
  const [moved] = roots.splice(from, 1);
  roots.splice(to, 0, moved);
  if (state.rootFeatureOrder || !staysInFamily) {
    return {...state, rootFeatureOrder: roots.map(node => node.feature.id)};
  }
  return family === 'extrusion'
    ? {...state, extrusions: roots.filter(node => node.kind === 'extrusion').map(node => node.feature)}
    : {...state, revolutions: roots.filter(node => node.kind === 'revolution').map(node => node.feature)};
}

function moveRebuildFeature(state: SketchModelState, featureId: string, move: FeatureMove): SketchModelState | null {
  const order = orderedRebuildFeatures(state).map(node => node.feature.id);
  const from = order.indexOf(featureId);
  if (from < 0) return null;

  const anchor = 'direction' in move ? from + move.direction : order.indexOf(move.anchorId);
  const to = 'direction' in move ? anchor : anchoredPosition(from, anchor, move.position);
  if (to < 0 || to >= order.length || from === to || crossesSuppressedFeature(state, order, from, anchor)) {
    return null;
  }

  order.splice(from, 1);
  order.splice(to, 0, featureId);
  const candidate = {...state, featureRebuildOrder: order};
  const rebuiltOrder = orderedRebuildFeatures(candidate);
  return rebuiltOrder.length === order.length && rebuiltOrder.every((node, index) => node.feature.id === order[index])
    ? candidate
    : null;
}

function operands(node: SketchBodyFeature): string[] {
  return node.kind === 'cut'
    ? [node.feature.targetBodyId]
    : [node.feature.aBodyId, node.feature.bBodyId];
}

/** Swap adjacent independent operations without moving any other operation. */
export function planSiblingFeatureMove(
  state: SketchModelState, featureId: string, direction: -1 | 1,
): SketchModelState | null {
  if (state.featureRebuildOrder) return moveRebuildFeature(state, featureId, {direction});

  const roots = orderedRootFeatures(state);
  const rootIndex = roots.findIndex(node => node.feature.id === featureId);
  if (rootIndex !== -1) {
    return roots[rootIndex + direction]
      ? moveRootFeature(state, roots, rootIndex, {direction})
      : moveRebuildFeature(state, featureId, {direction});
  }

  const order = orderedSketchBodyFeatures(state);
  const index = order.findIndex(node => node.feature.id === featureId);
  const neighborIndex = index + direction;
  const current = order[index];
  const neighbor = order[neighborIndex];
  if (!current) return null;
  if (!neighbor) return moveRebuildFeature(state, featureId, {direction});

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

/** Move one operation relative to another in the same rebuild transaction. */
export function planAnchoredFeatureMove(
  state: SketchModelState, featureId: string, anchorId: string, position: 'before' | 'after',
): SketchModelState | null {
  const move = {anchorId, position};
  if (state.featureRebuildOrder) return moveRebuildFeature(state, featureId, move);

  const roots = orderedRootFeatures(state);
  const rootIndex = roots.findIndex(node => node.feature.id === featureId);
  const anchorRootIndex = roots.findIndex(node => node.feature.id === anchorId);
  if (rootIndex !== -1 && anchorRootIndex !== -1) return moveRootFeature(state, roots, rootIndex, move);
  if (rootIndex !== -1 || anchorRootIndex !== -1) return moveRebuildFeature(state, featureId, move);

  const order = orderedSketchBodyFeatures(state).map(node => node.feature.id);
  const from = order.indexOf(featureId);
  const anchor = order.indexOf(anchorId);
  const to = anchoredPosition(from, anchor, position);
  if (to < 0 || from === to || crossesSuppressedFeature(state, order, from, anchor)) return null;

  order.splice(from, 1);
  order.splice(to, 0, featureId);
  const candidate = {...state, derivedFeatureOrder: order};
  return orderedSketchBodyFeatures(candidate).every((node, index) => node.feature.id === order[index])
    ? candidate
    : null;
}

function preservesSuppressedPositions(
  state: SketchModelState, oldOrder: readonly string[], defaultOrder: readonly string[],
): boolean {
  const oldPositions = new Map(oldOrder.map((id, index) => [id, index]));
  const defaultPositions = new Map(defaultOrder.map((id, index) => [id, index]));
  for (const {featureId} of state.suppressedFeatures ?? []) {
    const oldIndex = oldPositions.get(featureId);
    const defaultIndex = defaultPositions.get(featureId);
    if (oldIndex === undefined || defaultIndex === undefined) continue;
    if (defaultOrder.some((id, index) => (oldPositions.get(id)! < oldIndex) !== (index < defaultIndex))) {
      return false;
    }
  }
  return true;
}

/** Restore the legacy root and derived orders while preserving suppressed features' relative positions. */
export function planResetRebuildOrder(state: SketchModelState): SketchModelState | null {
  const {featureRebuildOrder, ...defaultState} = state;
  if (!featureRebuildOrder) return null;

  const oldOrder = orderedRebuildFeatures(state).map(node => node.feature.id);
  const defaultOrder = orderedRebuildFeatures(defaultState).map(node => node.feature.id);
  return preservesSuppressedPositions(state, oldOrder, defaultOrder) ? defaultState : null;
}

/** Restore the historical priority while keeping every suppressed feature in place. */
export function planResetDerivedFeatureOrder(state: SketchModelState): SketchModelState | null {
  const {derivedFeatureOrder, ...defaultState} = state;
  if (!derivedFeatureOrder || state.featureRebuildOrder) return null;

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

/** Drop the explicit root priority when every suppressed root keeps its relative position. */
export function planResetRootFeatureOrder(state: SketchModelState): SketchModelState | null {
  const {rootFeatureOrder, ...defaultState} = state;
  if (!rootFeatureOrder || state.featureRebuildOrder) return null;

  const oldOrder = orderedRootFeatures(state).map(node => node.feature.id);
  const defaultOrder = orderedRootFeatures(defaultState).map(node => node.feature.id);
  return preservesSuppressedPositions(state, oldOrder, defaultOrder) ? defaultState : null;
}
