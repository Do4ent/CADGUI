import type {AssemblyInstance} from '../documents/assemblyInstances';
import type {AssemblyWorldPose} from '../documents/assemblyMates';
import type {ExactBody,KernelMesh,KernelOutput} from '../kernel/types';
import {MAX_PROJECTED_SEGMENTS,projectAssemblyDrawingEdges,type AssemblyViewEdgeMode,type AssemblyViewOrientation} from './assemblyViewProjection';
import {MAX_OCCLUSION_TRIANGLES} from './assemblyHiddenEdges';
import {activeDrawingSheet,cloneDrawing,createTextEntity} from './model';
import type {DrawingDocument,DrawingEntity} from './types';
import {entityBounds} from './render/layout';

export type AssemblyDrawingSource={
  documentId:string;
  instances:readonly AssemblyInstance[];
  bodies:readonly ExactBody[];
  world:ReadonlyMap<string,AssemblyWorldPose>;
};
export const assemblyViewLabels:Record<AssemblyViewOrientation,string>={
  front:'Спереди',top:'Сверху',right:'Справа',
};

export function assemblyViewEdgeMode(view?:DrawingEntity['assemblyView']):AssemblyViewEdgeMode {
  return view?.hiddenPaths!==undefined?'dashed':view?.hideOccluded?'hide':'all';
}

export async function buildAssemblyDrawingView(
  drawing:DrawingDocument, source:AssemblyDrawingSource, orientation:AssemblyViewOrientation, scale:number,
  inspect:(brep:string)=>Promise<KernelOutput>, existing?:DrawingEntity,
  edgeMode=assemblyViewEdgeMode(existing?.assemblyView),
):Promise<{entity:DrawingEntity;skipped:number;exceedsSheet:boolean}> {
  const hideOccluded=edgeMode!=='all';
  const bodies=new Map(source.bodies.map(body=>[body.id,body]));
  const geometry=new Map<string,{lines:Float32Array;mesh?:KernelMesh}>();
  const occurrences=[];
  let skipped=0,segmentCount=0,triangleCount=0;
  for(const instance of source.instances){
    const body=bodies.get(instance.sourceBodyId);
    if(!body){skipped++;continue;}
    if(segmentCount>=MAX_PROJECTED_SEGMENTS)throw Error('Слишком много исходных рёбер для вида сборки');
    const pose=source.world.get(instance.id);
    if(!pose)throw Error('Не удалось вычислить положение вхождения сборки');
    if(hideOccluded&&triangleCount>=MAX_OCCLUSION_TRIANGLES)throw Error('Слишком много поверхностей для скрытия рёбер');
    let inspected=geometry.get(body.brep);
    if(!inspected){
      const result=await inspect(body.brep);
      if(typeof result==='string'||!(result.lines instanceof Float32Array)||!result.lines.length){
        throw Error('Точное тело не вернуло рёбра для чертежа');
      }
      inspected={lines:result.lines,mesh:hideOccluded?result.mesh:undefined};
      geometry.set(body.brep,inspected);
    }
    if(hideOccluded){
      const mesh=inspected.mesh;
      if(!mesh||!(mesh.positions instanceof Float32Array)||!(mesh.indices instanceof Uint32Array)||!mesh.indices.length){
        throw Error('Нет корректных поверхностей для скрытия рёбер');
      }
      triangleCount+=mesh.indices.length/3;
      if(triangleCount>MAX_OCCLUSION_TRIANGLES)throw Error('Слишком много поверхностей для скрытия рёбер');
    }
    segmentCount+=inspected.lines.length/6;
    if(segmentCount>MAX_PROJECTED_SEGMENTS)throw Error('Слишком много исходных рёбер для вида сборки');
    occurrences.push({...pose,...inspected});
  }
  if(!occurrences.length)throw Error('Нет доступных точных вхождений для вида сборки');
  const projected=projectAssemblyDrawingEdges(occurrences,orientation,scale,edgeMode==='dashed'?'dashed':hideOccluded);
  const sheet=activeDrawingSheet(drawing);
  const entity=existing?cloneDrawing(existing):createTextEntity('geometry','',drawing.styles[0].id);
  if(!existing){
    entity.x=Math.min(20,sheet.width/10);
    entity.y=Math.min(20,sheet.height/10);
    entity.name='Вид сборки · '+assemblyViewLabels[orientation];
    entity.overrides={anchor:'top-left',visible:true,printable:true};
  }
  if(existing?.assemblyView&&entity.name==='Вид сборки · '+assemblyViewLabels[existing.assemblyView.orientation]){
    entity.name='Вид сборки · '+assemblyViewLabels[orientation];
  }
  entity.width=projected.width;
  entity.height=projected.height;
  entity.assemblyView={orientation,scale,paths:projected.paths,sourceDocumentId:source.documentId,
    ...(edgeMode==='hide'?{hideOccluded:true}:edgeMode==='dashed'?{hiddenPaths:projected.hiddenPaths??[]}:{})};
  const bounds=entityBounds(entity,drawing);
  return {entity,skipped,exceedsSheet:bounds.x<0||bounds.y<0||bounds.right>sheet.width||bounds.bottom>sheet.height};
}
