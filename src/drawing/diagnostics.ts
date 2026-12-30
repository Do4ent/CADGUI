import {evaluateDimension} from './dimensions/engine';
import type {Diagnostic,DrawingContext,DrawingDocument,DrawingEntity,DrawingSheetModel} from './types';
import {emptyContext,resolveField,resolveStyle,plainText,resolveDrawingBomPosition} from './model';
import {layoutText} from './layout';
export const BROKEN_ASSEMBLY_EDGE_DIMENSION='broken-assembly-edge-dimension';
export const BROKEN_BOM_POSITION='broken-bom-position';

export function isDrawingAssemblyLinkDiagnostic(item:Diagnostic):boolean {
 return item.code===BROKEN_ASSEMBLY_EDGE_DIMENSION||item.code===BROKEN_BOM_POSITION;
}

export function diagnoseBomPosition(doc:DrawingDocument,entity:DrawingEntity,sheet:DrawingSheetModel):Diagnostic|undefined {
 if(!entity.bomPosition||resolveDrawingBomPosition(entity,doc,sheet))return;
 return {code:BROKEN_BOM_POSITION,severity:'error',entityId:entity.id,sheetId:sheet.id,
  message:`Позиция спецификации: ${entity.name} — строка связанной спецификации недоступна`};
}

export function diagnoseAssemblyEdgeDimension(doc:DrawingDocument,entity:DrawingEntity,sheetId:string):Diagnostic|undefined {
 const definition=entity.dimension;
 if(!definition?.assemblyEdge||definition.frozen)return;
 try{evaluateDimension(definition,doc,sheetId);}
 catch(error){
  const reason=error instanceof Error?error.message:String(error);
  return {code:BROKEN_ASSEMBLY_EDGE_DIMENSION,severity:'error',entityId:entity.id,sheetId,message:`Размер ребра сборки: ${entity.name} — ${reason}`};
 }
}
export function diagnoseDrawingAssemblyLinks(doc:DrawingDocument):Diagnostic[]{
 const issues:Diagnostic[]=[];
 for(const sheet of doc.sheets)for(const entity of sheet.entities){
  const issue=diagnoseAssemblyEdgeDimension(doc,entity,sheet.id)??diagnoseBomPosition(doc,entity,sheet);
  if(issue)issues.push(issue);
 }
 return issues;
}
export function diagnoseDrawing(doc:DrawingDocument,context:DrawingContext=emptyContext,scope:'all'|'references'='all'):Diagnostic[]{
 const result:Diagnostic[]=[];
 const all=doc.sheets.flatMap(s=>s.entities),ids=new Set(all.map(e=>e.id)),modelIds=new Set(context.modelItems.map(i=>i.id));
 for(const sheet of doc.sheets)for(const entity of sheet.entities){
  const add=(code:string,message:string,severity:Diagnostic['severity']='warning')=>result.push({code,message,severity,entityId:entity.id,sheetId:sheet.id});
  const style=resolveStyle(doc,entity);
  if(entity.dimension){
   if(entity.dimension.assemblyEdge){
    const issue=diagnoseAssemblyEdgeDimension(doc,entity,sheet.id);
    if(issue)result.push(issue);
   }else{
    try{evaluateDimension(entity.dimension,doc);}catch(error){add('dimension-source',error instanceof Error?error.message:String(error),'error');}
   }
   if(entity.dimension.manualText!==undefined)add('dimension-manual-override','Текст размера заменён вручную; надпись может отличаться от измерения');
   if(entity.dimension.frozen)add('dimension-frozen','Значение размера зафиксировано и не обновляется по источнику');
   if(entity.dimension.refs.some(ref=>ref.point!==undefined))add('dimension-manual-reference','Ручная точка размера не связана с геометрией','info');
  }
  if(scope==='all'){
   try{if(layoutText(entity,doc,{...context,sheetId:sheet.id}).overflow)add('text-overflow','Текст выходит за границы контейнера (приближённые метрики)');}catch(error){add('layout-error',String(error),'error');}
   if(style.height*(style.scaleMode==='model'?sheet.scale:1)<2)add('small-print-height','Высота текста на бумаге меньше 2 мм');
   if(style.direction==='rtl'||style.writingMode==='vertical')add('shaping-required','Направление/сложные глифы требуют проверки shaping-движком');
  }
  const paragraphs=[...entity.paragraphs,...(entity.rows??[]).flatMap(row=>row.flat())];
  for(const p of paragraphs)for(const run of p.runs)if(run.field&&resolveField(run.field,doc,{...context,sheetId:sheet.id}).broken)add('broken-field','Источник поля недоступен: '+run.field.key,'error');
  for(const leader of entity.leaders??[]){if(leader.attachment?.entityId&&!ids.has(leader.attachment.entityId)||leader.attachment?.modelItemId&&!modelIds.has(leader.attachment.modelItemId))add('broken-leader','Опора выноски недоступна','error');if(leader.shape==='spline')add('spline-backend','Сплайновая выноска требует геометрического backend');}
  if(entity.reference){const ref=entity.reference;const valid=ref.kind==='model'?modelIds.has(ref.targetId):ref.kind==='sheet'?doc.sheets.some(s=>s.id===ref.targetId):ids.has(ref.targetId);if(!valid)add('broken-reference','Цель ссылки недоступна','error');}
  const bomIssue=diagnoseBomPosition(doc,entity,sheet);
  if(bomIssue)result.push(bomIssue);
  if((!entity.dimension?.assemblyEdge||entity.dimension.frozen)&&entity.annotation?.sourceId&&!ids.has(entity.annotation.sourceId)&&!modelIds.has(entity.annotation.sourceId))add('broken-annotation-source',entity.dimension?.frozen?'Исходный объект снимка недоступен; используется явно зафиксированное значение':'Источник обозначения недоступен',entity.dimension?.frozen?'info':'error');
  if(scope==='references')continue;
  if(entity.annotation&&['hole','thread','bend'].includes(entity.annotation.type)&&entity.annotation.fields.mode!=='manual')add('unsupported-derived-annotation','Нет данных точного CAD-элемента для вычисленного обозначения','error');
  if(plainText(entity,doc,context).includes('\ufffd'))add('replacement-character','Найден символ замены Unicode; проверьте кодировку');
  if(entity.x<0||entity.y<0||entity.x+entity.width>sheet.width||entity.y+entity.height>sheet.height)add('outside-sheet','Контейнер выходит за границы листа');
 }
 if(scope==='references')return result;
 for(const sheet of doc.sheets){const visible=sheet.entities.filter(e=>resolveStyle(doc,e).visible);for(let i=0;i<visible.length;i++)for(let j=i+1;j<visible.length;j++){const a=visible[i],b=visible[j];if(a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y)result.push({severity:'warning',code:'overlap',message:`Пересечение контейнеров: ${a.name} / ${b.name}; поворот не учитывается`,entityId:a.id,sheetId:sheet.id});}}
 return result;
}
