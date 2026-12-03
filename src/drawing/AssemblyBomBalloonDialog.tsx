import {useState} from 'react';
import {Dialog} from '../components/dialog';
import {assemblyBomRowName,BOM_BALLOON_RELINK_TITLE,BOM_BALLOON_SELECT_TITLE,BOM_BALLOON_TITLE,type BomPositionSelectionScope} from './assemblyBomBalloon';
import type {DrawingEntity} from './types';

type RelinkMode={kind:'relink';sheetName:string;stale:boolean;reference:NonNullable<DrawingEntity['bomPosition']>};
type SelectMode={kind:'select';stale:boolean;onChoose:(scope:BomPositionSelectionScope)=>void};
type Props={
  tables: readonly DrawingEntity[];
  selectedTableId?: string;
  onCancel: ()=>void;
}&(
  | {mode?:RelinkMode;onChoose:(reference:NonNullable<DrawingEntity['bomPosition']>)=>void}
  | {mode:SelectMode;onChoose?:never}
);

export function AssemblyBomBalloonDialog({tables,selectedTableId,mode,onCancel,onChoose}:Props) {
  const relink=mode?.kind==='relink'?mode:undefined;
  const selecting=mode?.kind==='select'?mode:undefined;
  const [tableId,setTableId]=useState(()=>{
    const previousTable=tables.find(table=>table.id===relink?.reference.tableId);
    return previousTable?.id??selectedTableId??tables[0]?.id??'';
  });
  const [rowValue,setRowValue]=useState(()=>{
    const reference=relink?.reference;
    const currentTable=tables.find(table=>table.id===reference?.tableId);
    return reference&&currentTable?.bom?.rows.some(row=>row.sourceBodyId===reference.sourceBodyId)?reference.sourceBodyId:'';
  });
  const table=tables.find(candidate=>candidate.id===tableId);
  const options=table?.bom?.rows.map((row,index)=>({row,index,value:selecting?`row:${index}`:row.sourceBodyId}))??[];
  const row=options.find(option=>option.value===rowValue)?.row;
  const allRows=!!selecting&&rowValue==='all'&&options.length>0;
  const confirm=()=>{
    if(mode?.stale)return;
    if(allRows)selecting?.onChoose({kind:'all',tableId});
    else if(row){
      const reference={tableId,sourceBodyId:row.sourceBodyId};
      if(selecting)selecting.onChoose({kind:'row',...reference});
      else onChoose?.(reference);
    }
  };
  return <Dialog open title={relink?BOM_BALLOON_RELINK_TITLE:selecting?BOM_BALLOON_SELECT_TITLE:BOM_BALLOON_TITLE} onCancel={onCancel}
    confirmLabel={relink?'Применить':selecting?'Выбрать':'Выбрать на листе'} confirmDisabled={(!row&&!allRows)||!!mode?.stale}
    onConfirm={confirm}>
    {relink&&<p>Лист позиции: {relink.sheetName}</p>}
    {mode?.stale&&<p role="alert">Чертёж изменился. Откройте выбор строки заново.</p>}
    {tables.length>1&&<label>Таблица спецификации <select aria-label="Таблица спецификации"
      value={tableId} onChange={event=>{setTableId(event.target.value);setRowValue('');}}>
      {tables.map((item,index)=><option key={item.id} value={item.id}>{item.name} · {index+1}</option>)}
    </select></label>}
    <label>Строка спецификации <select aria-label="Строка спецификации" value={rowValue}
      onChange={event=>setRowValue(event.target.value)}>
      <option value="">Выберите позицию</option>
      {selecting&&options.length>0&&<option value="all">Все строки</option>}
      {table&&options.map(({row,index,value})=><option key={row.sourceBodyId} value={value}>
        {row.position} · {assemblyBomRowName(table,index)}
      </option>)}
    </select></label>
  </Dialog>;
}
