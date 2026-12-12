import {resolveExtrusionCapReference} from './extrusionCapReferences';
import {suppressedOutputIds} from './suppressionValidation';
import {sketchRegion} from './region';
import {kernelClient} from '../kernel/client';
import {validateExactModelState,upsertExactBody} from '../kernel/model';
import type {ExactModelState,KernelBodyResult,KernelRequest,KernelOutput,PlanarFaceInspection,Vec3} from '../kernel/types';
import {mixedProfile,curvedProfile,profilePoints,validateSketchModelState,orderedSketchBodyFeatures,ownedSketchBodyIds,sketchNormal} from './model';
import type {Sketch,SketchCut,SketchModelState} from './types';
function derivedBodyName(name:string,operation:string){const suffix=` · ${operation}`;const prefix=name.trim().slice(0,200-suffix.length).replace(/[\uD800-\uDBFF]$/,'').trimEnd();return prefix+suffix;}
export type SketchExecutor=(request:KernelRequest)=>Promise<KernelOutput>;
type InspectPlanarFaces = (brep: string) => Promise<PlanarFaceInspection>;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

async function resolveCutPlacement(
  state: SketchModelState,
  exact: ExactModelState,
  feature: SketchCut,
  sketch: Sketch,
  inspectPlanarFaces: InspectPlanarFaces,
): Promise<{origin: Vec3; depth: number}> {
  if (!feature.targetCap) return {origin: sketch.origin, depth: feature.depth};

  const resolved = await resolveExtrusionCapReference(state, exact, feature.targetCap, inspectPlanarFaces);
  if (resolved.status === 'unresolved') {
    throw new Error(`Не удалось разрешить опорную грань вырезания «${feature.id}» (${resolved.reason})`);
  }
  if (resolved.bodyId !== feature.targetBodyId) {
    throw new Error('Опорная грань не принадлежит исходному телу вырезания');
  }

  const normal = sketchNormal(sketch.plane);
  const offset = dot(normal, resolved.face.origin) - dot(normal, sketch.origin);
  const origin: Vec3 = [
    sketch.origin[0] + normal[0] * offset,
    sketch.origin[1] + normal[1] * offset,
    sketch.origin[2] + normal[2] * offset,
  ];
  // The cap normal points out of the solid. A supported cut extends inward.
  const depth = -Math.sign(dot(normal, resolved.face.normal)) * feature.depth;
  return {origin, depth};
}

/** Build into a detached result and let the document hook atomically commit
 * the linked features and every BREP, or neither. */
export async function rebuildSketchBodies(
  source: SketchModelState,
  base: ExactModelState,
  execute: SketchExecutor = request => kernelClient.execute(request),
  inspectPlanarFaces: InspectPlanarFaces = brep => kernelClient.inspectPlanarFaces(brep),
): Promise<ExactModelState> {
 const state=validateSketchModelState(source);let exact=validateExactModelState(base);
 const suppressed=suppressedOutputIds(state);
 exact={...exact,bodies:exact.bodies.filter(body=>!suppressed.has(body.id))};
 const owned=new Set(ownedSketchBodyIds(state)),available=new Set(exact.bodies.map(b=>b.id));
 for(const feature of state.cuts??[])if(!owned.has(feature.targetBodyId)&&!available.has(feature.targetBodyId))throw Error('Исходное тело вырезания отсутствует');
 for(const feature of [...(state.fusions??[]),...(state.bodyBooleans??[])])for(const operand of [feature.aBodyId,feature.bBodyId])if(!owned.has(operand)&&!available.has(operand))throw Error('Исходное тело объединения отсутствует');
 for(const feature of state.extrusions){
  if(suppressed.has(feature.bodyId))continue;
  const sketch=state.sketches.find(sketch=>sketch.id===feature.sketchId)!;
  const mixed=mixedProfile(sketch),curve=curvedProfile(sketch);
  const result=await execute(sketch.holes?.length?{op:'extrude-region',region:sketchRegion(state,sketch.id),plane:sketch.plane,origin:sketch.origin,depth:feature.depth}:mixed?{op:'extrude-mixed',edges:mixed,plane:sketch.plane,origin:sketch.origin,depth:feature.depth}:curve?{op:'extrude-curve',profile:curve,plane:sketch.plane,origin:sketch.origin,depth:feature.depth}:{op:'extrude-sketch',points:profilePoints(sketch),plane:sketch.plane,origin:sketch.origin,depth:feature.depth});
  if(typeof result==='string'||!result.brep||result.topology.solids!==1||!Number.isFinite(result.volume)||result.volume<=0)throw Error('Ядро не вернуло корректное тело выдавливания');
  const previous=exact.bodies.find(body=>body.id===feature.bodyId);
  exact=upsertExactBody(exact,{id:feature.bodyId,name:previous?.name??derivedBodyName(sketch.name,'выдавливание'),color:previous?.color??'#2378e8',visible:previous?.visible??true,brep:(result as KernelBodyResult).brep});
 }
 for(const feature of state.revolutions??[]){
  if(suppressed.has(feature.bodyId))continue;
  const sketch=state.sketches.find(s=>s.id===feature.sketchId)!;
  const result=await execute({op:'revolve-region',region:sketchRegion(state,sketch.id),plane:sketch.plane,origin:sketch.origin,axis:feature.axis,offset:feature.offset,angle:feature.angle});
  if(typeof result==='string'||!result.brep||result.topology.solids!==1||!Number.isFinite(result.volume)||result.volume<=0)throw Error('Ядро не вернуло корректное тело вращения');
  const previous=exact.bodies.find(b=>b.id===feature.bodyId);
  exact=upsertExactBody(exact,{id:feature.bodyId,name:previous?.name??derivedBodyName(sketch.name,'вращение'),color:previous?.color??'#2378e8',visible:previous?.visible??true,brep:result.brep});
 }
 for (const node of orderedSketchBodyFeatures(state)) {
  if (suppressed.has(node.feature.bodyId)) continue;
  if (node.kind === 'cut') {
   const feature = node.feature;
   const sketch = state.sketches.find(s => s.id === feature.sketchId)!;
   const target = exact.bodies.find(b => b.id === feature.targetBodyId);
   if (!target) throw Error('Не удалось восстановить исходное тело вырезания');
   const placement = await resolveCutPlacement(state, exact, feature, sketch, inspectPlanarFaces);
   const result = await execute({
    op: 'cut-region', target: target.brep, region: sketchRegion(state, sketch.id), plane: sketch.plane, ...placement,
   });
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
 return validateExactModelState(exact);
}
