import type {AssemblyInstance} from '../documents/assemblyInstances';
import type {AssemblyWorldPose} from '../documents/assemblyMates';
import type {ExactBody,KernelOutput} from '../kernel/types';
import {MAX_PROJECTED_SEGMENTS,projectAssemblyDrawingEdges,type AssemblyViewOrientation} from './assemblyViewProjection';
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

export async function buildAssemblyDrawingView(
  drawing:DrawingDocument, source:AssemblyDrawingSource, orientation:AssemblyViewOrientation, scale:number,
  inspect:(brep:string)=>Promise<KernelOutput>, existing?:DrawingEntity,
):Promise<{entity:DrawingEntity;skipped:number;exceedsSheet:boolean}> {
  const bodies=new Map(source.bodies.map(body=>[body.id,body]));
  const edges=new Map<string,Float32Array>();
  const occurrences=[];
  let skipped=0,segmentCount=0;
  for(const instance of source.instances){
    const body=bodies.get(instance.sourceBodyId);
    if(!body){skipped++;continue;}
    if(segmentCount>=MAX_PROJECTED_SEGMENTS)throw Error('Слишком много исходных рёбер для вида сборки');
    const pose=source.world.get(instance.id);
    if(!pose)throw Error('Не удалось вычислить положение вхождения сборки');
    let lines=edges.get(body.brep);
    if(!lines){
      const result=await inspect(body.brep);
      if(typeof result==='string'||!(result.lines instanceof Float32Array)||!result.lines.length){
        throw Error('Точное тело не вернуло рёбра для чертежа');
      }
      lines=result.lines;
      edges.set(body.brep,lines);
    }
    segmentCount+=lines.length/6;
    if(segmentCount>MAX_PROJECTED_SEGMENTS)throw Error('Слишком много исходных рёбер для вида сборки');
    occurrences.push({...pose,lines});
  }
  if(!occurrences.length)throw Error('Нет доступных точных вхождений для вида сборки');
  const projected=projectAssemblyDrawingEdges(occurrences,orientation,scale);
  const sheet=activeDrawingSheet(drawing);
  const entity=existing?cloneDrawing(existing):createTextEntity('geometry','',drawing.styles[0].id);
  if(!existing){
    entity.x=Math.min(20,sheet.width/10);
    entity.y=Math.min(20,sheet.height/10);
    entity.name='Вид сборки · '+assemblyViewLabels[orientation];
    entity.overrides={anchor:'top-left',visible:true,printable:true};
  }
  entity.width=projected.width;
  entity.height=projected.height;
  entity.assemblyView={orientation,scale,paths:projected.paths,sourceDocumentId:source.documentId};
  const bounds=entityBounds(entity,drawing);
  return {entity,skipped,exceedsSheet:bounds.x<0||bounds.y<0||bounds.right>sheet.width||bounds.bottom>sheet.height};
}
