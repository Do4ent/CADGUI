import {resolveDraft} from './draft';
import {resolveShell} from './shell';
import {resolveModifier, stageModifiedBody} from './edgeModifier';
import type {ChainRow} from './booleanChain';
import type {KernelClient} from '../kernel/client';
import {orderedRebuildFeatures} from './cutGraph';
import {sketchCutTool} from './cutTool';
import {suppressedOutputIds} from './suppressionValidation';
import {sketchRegion} from './region';
import {kernelClient} from '../kernel/client';
import {validateExactModelState,upsertExactBody} from '../kernel/model';
import type {ExactModelState,KernelRequest,KernelOutput,PlanarFaceInspection} from '../kernel/types';
import {mixedProfile,curvedProfile,profilePoints,validateSketchModelState,ownedSketchBodyIds} from './model';
import type {SketchModelState} from './types';
function derivedBodyName(name:string,operation:string){const suffix=` · ${operation}`;const prefix=name.trim().slice(0,200-suffix.length).replace(/[\uD800-\uDBFF]$/,'').trimEnd();return prefix+suffix;}
export type SketchExecutor=(request:KernelRequest)=>Promise<KernelOutput>;
type InspectPlanarFaces = (brep: string) => Promise<PlanarFaceInspection>;

/** Build into a detached result and let the document hook atomically commit
 * the linked features and every BREP, or neither. */
export async function rebuildSketchBodies(
  source: SketchModelState,
  base: ExactModelState,
  execute: SketchExecutor = request => kernelClient.execute(request),
  inspectPlanarFaces: InspectPlanarFaces = brep => kernelClient.inspectPlanarFaces(brep),
  inspectBooleanTopology: KernelClient['inspectBooleanTopology'] = request => kernelClient.inspectBooleanTopology(request),
): Promise<ExactModelState> {
 const state=validateSketchModelState(source);let exact=validateExactModelState(base);
 const suppressed=suppressedOutputIds(state);
 exact={...exact,bodies:exact.bodies.filter(body=>!suppressed.has(body.id))};
 const owned=new Set(ownedSketchBodyIds(state)),available=new Set(exact.bodies.map(b=>b.id));
 for(const feature of state.cuts??[])if(!owned.has(feature.targetBodyId)&&!available.has(feature.targetBodyId))throw Error('Исходное тело вырезания отсутствует');
 for(const feature of [...(state.fusions??[]),...(state.bodyBooleans??[])])for(const operand of [feature.aBodyId,feature.bBodyId])if(!owned.has(operand)&&!available.has(operand))throw Error('Исходное тело объединения отсутствует');
 for (const node of orderedRebuildFeatures(state)) {
  if (suppressed.has(node.feature.bodyId)) continue;
  if (node.kind === 'extrusion' || node.kind === 'revolution') {
   const {feature} = node;
   const sketch = state.sketches.find(item => item.id === feature.sketchId)!;
   let request: KernelRequest;
   if (node.kind === 'extrusion') {
    const mixed = mixedProfile(sketch), curve = curvedProfile(sketch);
    const {depth} = node.feature;
    const placement = {plane: sketch.plane, origin: sketch.origin, depth};
    request = sketch.holes?.length
     ? {op: 'extrude-region', region: sketchRegion(state, sketch.id), ...placement}
     : mixed ? {op: 'extrude-mixed', edges: mixed, ...placement}
     : curve ? {op: 'extrude-curve', profile: curve, ...placement}
     : {op: 'extrude-sketch', points: profilePoints(sketch), ...placement};
   } else {
    const {axis, offset, angle} = node.feature;
    request = {op: 'revolve-region', region: sketchRegion(state, sketch.id),
     plane: sketch.plane, origin: sketch.origin, axis, offset, angle};
   }
   const result = await execute(request);
   const operation = node.kind === 'extrusion' ? 'выдавливание' : 'вращение';
   if (typeof result === 'string' || !result.brep || result.topology.solids !== 1 ||
       !Number.isFinite(result.volume) || result.volume <= 0) {
    throw Error(node.kind === 'extrusion'
     ? 'Ядро не вернуло корректное тело выдавливания'
     : 'Ядро не вернуло корректное тело вращения');
   }
   const previous = exact.bodies.find(body => body.id === feature.bodyId);
   exact = upsertExactBody(exact, {
    id: feature.bodyId, name: previous?.name ?? derivedBodyName(sketch.name, operation),
    color: previous?.color ?? '#2378e8', visible: previous?.visible ?? true, brep: result.brep,
   });
  } else if (node.kind === 'cut') {
   const feature = node.feature;
   const target = exact.bodies.find(b => b.id === feature.targetBodyId);
   if (!target) throw Error('Не удалось восстановить исходное тело вырезания');
   const tool = await sketchCutTool(state, exact, feature, inspectPlanarFaces);
   const result = await execute({...tool, target: target.brep});
   if (typeof result === 'string' || !result.brep || !Number.isInteger(result.topology.solids) ||
       result.topology.solids < 1 || result.topology.solids > 100 || !Number.isFinite(result.volume) || result.volume <= 0) {
    throw Error('Ядро не вернуло корректный результат вырезания');
   }
   const previous = exact.bodies.find(b => b.id === feature.bodyId);
   exact = upsertExactBody(exact, {
    id: feature.bodyId, name: previous?.name ?? derivedBodyName(target.name, 'вырезание'),
    color: previous?.color ?? target.color, visible: previous?.visible ?? true, brep: result.brep,
   });
  } else {
   const feature=node.feature,a=exact.bodies.find(b=>b.id===feature.aBodyId),b=exact.bodies.find(b=>b.id===feature.bBodyId);if(!a||!b)throw Error('Не удалось восстановить операнды объединения');const result=await execute(node.kind==='body-boolean'?{op:'body-boolean',kind:node.feature.operation,a:a.brep,b:b.brep}:{op:'boolean',kind:'fuse',a:a.brep,b:b.brep});if(typeof result==='string'||!result.brep||!Number.isInteger(result.topology.solids)||result.topology.solids<1||result.topology.solids>100||!Number.isFinite(result.volume)||result.volume<=0)throw Error('Ядро не вернуло корректный результат булевой операции');const previous=exact.bodies.find(body=>body.id===feature.bodyId);exact=upsertExactBody(exact,{id:feature.bodyId,name:previous?.name??derivedBodyName(a.name,node.kind==='body-boolean'?(node.feature.operation==='common'?'пересечение':'вычитание'):'объединение'),color:previous?.color??a.color,visible:previous?.visible??true,brep:result.brep});
  }
 }
 const cache = new Map<string, ChainRow[]>();
 for (const feature of state.edgeModifiers ?? []) {
  const result = await resolveModifier(state, exact, feature, {execute, inspectPlanarFaces, inspectBooleanTopology}, cache);
  exact = stageModifiedBody(exact, feature, result);
 }
 for (const feature of state.shellFeatures ?? []) {
  const result = await resolveShell(state, exact, feature, {execute, inspectPlanarFaces});
  exact = stageModifiedBody(exact, feature, result);
 }
 for (const feature of state.draftFeatures ?? []) {
  const result = await resolveDraft(state, exact, feature, {execute, inspectPlanarFaces});
  exact = stageModifiedBody(exact, feature, result);
 }
 return validateExactModelState(exact);
}
