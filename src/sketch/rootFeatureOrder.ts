import type {SketchExtrusion, SketchModelState, SketchRevolution} from './types';

export type SketchRootFeature =
  | {kind: 'extrusion'; feature: SketchExtrusion}
  | {kind: 'revolution'; feature: SketchRevolution};

/** Order sketch-only producers before the separate body-consumer schedule. */
export function orderedRootFeatures(state: SketchModelState): SketchRootFeature[] {
  const roots: SketchRootFeature[] = [
    ...state.extrusions.map(feature => ({kind: 'extrusion' as const, feature})),
    ...(state.revolutions ?? []).map(feature => ({kind: 'revolution' as const, feature})),
  ];
  if (!state.rootFeatureOrder) return roots;

  const priority = new Map(state.rootFeatureOrder.map((id, index) => [id, index]));
  return roots.sort((a, b) =>
    (priority.get(a.feature.id) ?? priority.size) - (priority.get(b.feature.id) ?? priority.size));
}

/** Retain surviving priorities and append new producers in the default order. */
export function updateRootFeatureOrder(state: SketchModelState): SketchModelState {
  if (!state.rootFeatureOrder) return state;
  return {...state, rootFeatureOrder: orderedRootFeatures(state).map(node => node.feature.id)};
}
