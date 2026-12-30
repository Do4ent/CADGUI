import {buildAssemblyDrawingView,type AssemblyDrawingSource} from './assemblyDrawingView';
import {cloneDrawing} from './model';
import type {DrawingDocument,Diagnostic} from './types';
import type {KernelOutput} from '../kernel/types';

export function linkedViewCount(doc:DrawingDocument,documentId:string){
 return doc.sheets.reduce((count,sheet)=>count+sheet.entities.filter(entity=>
  !entity.locked&&entity.assemblyView?.sourceDocumentId===documentId).length,0);
}

/** Build on a detached draft. Keep dimension endpoint keys intact even when geometry disappears. */
export async function refreshAssemblyViews(doc:DrawingDocument,source:AssemblyDrawingSource,
 inspect:(brep:string)=>Promise<KernelOutput>,verify:()=>void){
 const draft=cloneDrawing(doc);
 const cache=new Map<string,Promise<KernelOutput>>();
 const warnings:Diagnostic[]=[];
 let count=0,skipped=0;
 for(const sheet of draft.sheets){
  for(const [index,entity] of sheet.entities.entries()){
   const view=entity.assemblyView;
   if(!view)continue;
   if(entity.locked||view.sourceDocumentId!==source.documentId){skipped++;continue;}
   verify();
   const result=await buildAssemblyDrawingView({...draft,activeSheetId:sheet.id},source,
    view.orientation,view.scale,brep=>{
     verify();
     let pending=cache.get(brep);
     if(!pending){pending=inspect(brep);cache.set(brep,pending);}
     return pending;
    },entity);
   verify();
   if(result.skipped)throw Error('Для части вхождений нет точных тел. Связанные виды не обновлены.');
   sheet.entities[index]=result.entity;
   count++;
   if(result.exceedsSheet)warnings.push({severity:'warning',code:'assembly-view-overflow',
    sheetId:sheet.id,entityId:entity.id,message:'Вид сборки выходит за границы листа · '+sheet.name});
  }
 }
 if(!count)throw Error('Нет доступных связанных видов сборки.');
 return {document:draft,count,skipped,warnings};
}
