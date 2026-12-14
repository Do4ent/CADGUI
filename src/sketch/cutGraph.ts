import {Graph} from '@dagrejs/graphlib';
import TinyQueue from 'tinyqueue';
import {orderedRootFeatures, updateRootFeatureOrder, type SketchRootFeature} from './rootFeatureOrder';
import type {SketchCut,SketchFusion,SketchModelState,BodyBooleanFeature} from './types';
export type SketchBodyFeature={kind:'cut';feature:SketchCut}|{kind:'fusion';feature:SketchFusion}|{kind:'body-boolean';feature:BodyBooleanFeature};
export type RebuildFeature = SketchRootFeature | SketchBodyFeature;

export function featureInputs(node: RebuildFeature): string[] {
  switch (node.kind) {
    case 'extrusion':
    case 'revolution': return [];
    case 'cut': return [node.feature.targetBodyId];
    default: return [node.feature.aBodyId, node.feature.bBodyId];
  }
}

// Graph nodes use local indices so arbitrary document IDs remain opaque.
// Only ready operations compete for priority. A newly ready operation can
// precede another that has been waiting longer if the saved order says so.
function schedule<T extends RebuildFeature>(nodes: T[], preference?: string[]): T[] {
  if (nodes.length === 0) return [];
  const graph = new Graph();
  const producers = new Map<string, string>();
  const priority = new Map(preference?.map((id, rank) => [id, rank]));
  const ranks = nodes.map(({feature}, index) => {
    const key = String(index);
    graph.setNode(key);
    producers.set(feature.bodyId, key);
    return priority.get(feature.id) ?? priority.size + index;
  });
  const remaining = nodes.map((node, index) => {
    for (const bodyId of featureInputs(node)) {
      const producer = producers.get(bodyId);
      if (producer !== undefined) graph.setEdge(producer, String(index));
    }
    return graph.predecessors(String(index))!.length;
  });
  const ready = new TinyQueue(graph.sources(), (a, b) => ranks[+a] - ranks[+b]);
  const result: T[] = [];
  while (ready.length) {
    const key = ready.pop()!;
    result.push(nodes[+key]);
    for (const next of graph.successors(key)!) {
      if (--remaining[+next] === 0) ready.push(next);
    }
  }
  if (result.length !== nodes.length) throw Error('Эскиз: циклические зависимости булевых операций');
  return result;
}

function derivedNodes(state: SketchModelState): SketchBodyFeature[] {
  return [
    ...(state.cuts ?? []).map(feature => ({kind: 'cut' as const, feature: {...feature}})),
    ...(state.fusions ?? []).map(feature => ({kind: 'fusion' as const, feature: {...feature}})),
    ...(state.bodyBooleans ?? []).map(feature => ({kind: 'body-boolean' as const, feature: {...feature}})),
  ];
}

export function orderedSketchBodyFeatures(state: SketchModelState): SketchBodyFeature[] {
  return schedule(derivedNodes(state), state.featureRebuildOrder ?? state.derivedFeatureOrder);
}

export function orderedRebuildFeatures(state: SketchModelState): RebuildFeature[] {
  const roots = orderedRootFeatures(state);
  return state.featureRebuildOrder
    ? schedule([...roots, ...derivedNodes(state)], state.featureRebuildOrder)
    : [...roots, ...orderedSketchBodyFeatures(state)];
}

export function updateRebuildOrder(state: SketchModelState): SketchModelState {
  if (!state.featureRebuildOrder) return state;
  return {...state, featureRebuildOrder: orderedRebuildFeatures(state).map(node => node.feature.id)};
}

export function updateDerivedFeatureOrder(state: SketchModelState): SketchModelState {
  return updateRebuildOrder(state.derivedFeatureOrder
    ? {...state, derivedFeatureOrder: schedule(derivedNodes(state), state.derivedFeatureOrder).map(node => node.feature.id)}
    : state);
}
export function orderedSketchCuts(state:SketchModelState):SketchCut[]{return orderedSketchBodyFeatures(state).filter((n):n is Extract<SketchBodyFeature,{kind:'cut'}>=>n.kind==='cut').map(n=>n.feature);}
/** Terminal operations consume bodies without participating in reorder or suppression. */
export function terminalModifiers(state: SketchModelState) {
  return [...(state.edgeModifiers ?? []), ...(state.shellFeatures ?? []), ...(state.draftFeatures ?? [])];
}

export function ownedSketchBodyIds(state: SketchModelState): string[] {
  return [
    ...state.extrusions, ...(state.revolutions ?? []), ...(state.cuts ?? []),
    ...(state.fusions ?? []), ...(state.bodyBooleans ?? []), ...terminalModifiers(state),
  ].map(feature => feature.bodyId);
}
/** Deleting either operand invalidates its derived output and all descendants.
 * Operand records are retained when only a boolean feature is removed. */
export function pruneDerivedCuts(state:SketchModelState,removedIds:readonly string[]):SketchModelState{const removed=new Set(removedIds);let cuts=(state.cuts??[]).map(c=>({...c})),fusions=(state.fusions??[]).map(f=>({...f})),bodyBooleans=(state.bodyBooleans??[]).map(f=>({...f})),changed=true;while(changed){changed=false;cuts=cuts.filter(c=>{if(removed.has(c.bodyId)||removed.has(c.targetBodyId)){removed.add(c.bodyId);changed=true;return false;}return true;});fusions=fusions.filter(f=>{if([f.bodyId,f.aBodyId,f.bBodyId].some(id=>removed.has(id))){removed.add(f.bodyId);changed=true;return false;}return true;});bodyBooleans=bodyBooleans.filter(f=>{if([f.bodyId,f.aBodyId,f.bBodyId].some(id=>removed.has(id))){removed.add(f.bodyId);changed=true;return false;}return true;});}const survivingFeatures=new Set([...state.extrusions,...(state.revolutions??[]),...cuts,...fusions,...bodyBooleans].filter(feature=>!removed.has(feature.bodyId)).map(feature=>feature.id));const pruned={
  ...state,
  ...(state.suppressedFeatures?{suppressedFeatures:state.suppressedFeatures.filter(item=>survivingFeatures.has(item.featureId))}:{}),
  extrusions:state.extrusions.filter(e=>!removed.has(e.bodyId)),
  ...(state.revolutions!==undefined?{revolutions:state.revolutions.filter(e=>!removed.has(e.bodyId))}:{}),
  ...(state.cuts!==undefined?{cuts}:{}),
  ...(state.fusions!==undefined?{fusions}:{}),
  ...(state.bodyBooleans!==undefined?{bodyBooleans}:{}),
  ...(state.draftFeatures !== undefined ? {
    draftFeatures: state.draftFeatures
      .filter(feature => !removed.has(feature.bodyId) && !removed.has(feature.sourceBodyId))
      .map(feature => ({...feature})),
  } : {}),
  ...(state.shellFeatures !== undefined ? {
    shellFeatures: state.shellFeatures
      .filter(feature => !removed.has(feature.bodyId) && !removed.has(feature.sourceBodyId))
      .map(feature => ({...feature})),
  } : {}),
  ...(state.edgeModifiers !== undefined ? {
    edgeModifiers: state.edgeModifiers
      .filter(feature => !removed.has(feature.bodyId) && !removed.has(feature.sourceBodyId))
      .map(feature => ({...feature})),
  } : {}),
 };
 return updateRootFeatureOrder(updateDerivedFeatureOrder(pruned));
}
