import {useMemo,useState} from 'react';
import {Dialog} from '../components/dialog';
import {preflightDrawingDxf} from './exchange/vector';
import {findLostReferences} from './lostReferences';
import {activeDrawingSheet} from './model';
import type {DrawingDocument,DrawingContext} from './types';

export const reviewTitles={links:'Найти потерянные привязки',dxf:'Проверить потери при экспорте DXF'};
export type ReviewKind=keyof typeof reviewTitles;
type Props={
 kind:ReviewKind;
 doc:DrawingDocument;
 context:DrawingContext;
 available?:boolean;
 close:()=>void;
 locate:(sheetId:string,id:string)=>void;
};

export function DrawingReviewDialog({kind,doc,context,available,close,locate}:Props){
 const [mode,setMode]=useState<'editable'|'compatible'>('editable');
 const report=useMemo(()=>{
  try{
   if(kind==='links'){
    const links=findLostReferences(doc,context,available);
    return {summary:'Потерянные привязки на всех листах: '+links.length,
     rows:links.map(link=>({...link,loss:'reference'}))};
   }
   const result=preflightDrawingDxf(doc,context,mode);
   const rows=(['omitted','degraded'] as const).flatMap(loss=>result[loss].map(item=>({
    ...item,loss,message:(loss==='omitted'?'Не экспортируется. ':'Упрощение. ')+item.reasons.join(' '),
   })));
   return {summary:`Лист «${activeDrawingSheet(doc).name}». Пропущено: ${result.omitted.length}. Упрощено: ${result.degraded.length}.`,rows};
  }catch(error){return {error:error instanceof Error?error.message:String(error)};}
 },[kind,doc,context,available,mode]);
 const names=useMemo(()=>new Map(doc.sheets.map(sheet=>[sheet.id,{
  sheet:sheet.name,entities:new Map(sheet.entities.map(entity=>[entity.id,entity.name])),
 }])),[doc]);
 return <Dialog open title={reviewTitles[kind]} onCancel={close} cancelLabel="Закрыть">
  {kind==='dxf'&&<label>Режим экспорта DXF
   <select value={mode} onChange={event=>setMode(event.target.value==='editable'?'editable':'compatible')}>
    <option value="editable">Редактируемый</option>
    <option value="compatible">Совместимый</option>
   </select>
  </label>}
  {report.error&&<p role="alert">{report.error}</p>}
  {report.rows&&<>
   <p role="status">{report.summary}</p>
   {report.rows.length>0&&<><p>Выберите строку, чтобы перейти к объекту на листе.</p>
    <ul style={{padding:0,listStyle:'none'}}>
     {report.rows.map((item,index)=>{
      const name=names.get(item.sheetId);
      return <li key={index} data-entity-id={item.entityId} data-loss={item.loss}>
       <button type="button" style={{whiteSpace:'normal',textAlign:'left',height:'auto',width:'100%'}}
        onClick={()=>locate(item.sheetId,item.entityId)}>
        {name?.sheet} · {name?.entities.get(item.entityId)||item.entityId} — {item.message}
       </button>
      </li>;
     })}
    </ul></>}
  </>}
 </Dialog>;
}
