import {updateRootFeatureOrder} from './rootFeatureOrder';
import type {SketchCut,SketchFusion,SketchModelState,BodyBooleanFeature} from './types';
export type SketchBodyFeature={kind:'cut';feature:SketchCut}|{kind:'fusion';feature:SketchFusion}|{kind:'body-boolean';feature:BodyBooleanFeature};
/** Sort ready operations by the saved preference or historical category order. */
export function orderedSketchBodyFeatures(state:SketchModelState):SketchBodyFeature[] {
  const nodes:SketchBodyFeature[] = [
    ...(state.cuts??[]).map(feature=>({kind:'cut' as const,feature})),
    ...(state.fusions??[]).map(feature=>({kind:'fusion' as const,feature})),
    ...(state.bodyBooleans??[]).map(feature=>({kind:'body-boolean' as const,feature})),
  ];
  if (state.derivedFeatureOrder) {
    const priority = new Map(state.derivedFeatureOrder.map((id,index)=>[id,index]));
    nodes.sort((a,b)=>(priority.get(a.feature.id)??priority.size)-(priority.get(b.feature.id)??priority.size));
  }
  const outputs=new Map(nodes.map(node=>[node.feature.bodyId,node.feature.id]));
  const done=new Set<string>();
  const result:SketchBodyFeature[]=[];
  while(result.length<nodes.length){
    const next=nodes.find(node=>!done.has(node.feature.id)&&inputs(node).every(id=>!outputs.has(id)||done.has(outputs.get(id)!)));
    if(!next)throw Error('Эскиз: циклические зависимости булевых операций');
    done.add(next.feature.id);
    result.push(next.kind==='cut'?{kind:next.kind,feature:{...next.feature}}:
      next.kind==='fusion'?{kind:next.kind,feature:{...next.feature}}:{kind:next.kind,feature:{...next.feature}});
  }
  return result;
}

/** Refresh an existing preference after changing feature membership or operands. */
export function updateDerivedFeatureOrder(state:SketchModelState):SketchModelState {
  if (state.derivedFeatureOrder===undefined) return state;
  return {...state,derivedFeatureOrder:orderedSketchBodyFeatures(state).map(node=>node.feature.id)};
}
function inputs(n:SketchBodyFeature):string[]{return n.kind==='cut'?[n.feature.targetBodyId]:[n.feature.aBodyId,n.feature.bBodyId];}
export function orderedSketchCuts(state:SketchModelState):SketchCut[]{return orderedSketchBodyFeatures(state).filter((n):n is Extract<SketchBodyFeature,{kind:'cut'}>=>n.kind==='cut').map(n=>n.feature);}
export function ownedSketchBodyIds(state:SketchModelState):string[]{return[...state.extrusions.map(e=>e.bodyId),...(state.revolutions??[]).map(e=>e.bodyId),...(state.cuts??[]).map(c=>c.bodyId),...(state.fusions??[]).map(f=>f.bodyId),...(state.bodyBooleans??[]).map(f=>f.bodyId)];}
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
 };
 return updateRootFeatureOrder(updateDerivedFeatureOrder(pruned));
}
