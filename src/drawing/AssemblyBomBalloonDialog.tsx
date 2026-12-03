import {useState} from 'react';
import {Dialog} from '../components/dialog';
import {assemblyBomRowName,BOM_BALLOON_RELINK_TITLE,BOM_BALLOON_SELECT_TITLE,BOM_BALLOON_TITLE} from './assemblyBomBalloon';
import type {DrawingEntity} from './types';

type PickerMode=
  | {kind:'relink';sheetName:string;stale:boolean;reference:NonNullable<DrawingEntity['bomPosition']>}
  | {kind:'select';stale:boolean};

type Props={
  tables: readonly DrawingEntity[];
  selectedTableId?: string;
  mode?:PickerMode;
  onCancel: ()=>void;
  onChoose: (reference: NonNullable<DrawingEntity['bomPosition']>)=>void;
};

export function AssemblyBomBalloonDialog({tables,selectedTableId,mode,onCancel,onChoose}:Props) {
  const relink=mode?.kind==='relink'?mode:undefined;
  const selecting=mode?.kind==='select';
  const [tableId,setTableId]=useState(()=>{
    const previousTable=tables.find(table=>table.id===relink?.reference.tableId);
    return previousTable?.id??selectedTableId??tables[0]?.id??'';
  });
  const [sourceBodyId,setSourceBodyId]=useState(()=>{
    const reference=relink?.reference;
    const currentTable=tables.find(table=>table.id===reference?.tableId);
    return reference&&currentTable?.bom?.rows.some(row=>row.sourceBodyId===reference.sourceBodyId)?reference.sourceBodyId:'';
  });
  const table=tables.find(candidate=>candidate.id===tableId);
  const supported=table?.bom?.rows.some(row=>row.sourceBodyId===sourceBodyId);
  return <Dialog open title={relink?BOM_BALLOON_RELINK_TITLE:selecting?BOM_BALLOON_SELECT_TITLE:BOM_BALLOON_TITLE} onCancel={onCancel}
    confirmLabel={relink?'Применить':selecting?'Выбрать':'Выбрать на листе'} confirmDisabled={!supported||!!mode?.stale}
    onConfirm={()=>{if(supported&&!mode?.stale)onChoose({tableId,sourceBodyId});}}>
    {relink&&<p>Лист позиции: {relink.sheetName}</p>}
    {mode?.stale&&<p role="alert">Чертёж изменился. Откройте выбор строки заново.</p>}
    {tables.length>1&&<label>Таблица спецификации <select aria-label="Таблица спецификации"
      value={tableId} onChange={event=>{setTableId(event.target.value);setSourceBodyId('');}}>
      {tables.map((item,index)=><option key={item.id} value={item.id}>{item.name} · {index+1}</option>)}
    </select></label>}
    <label>Строка спецификации <select aria-label="Строка спецификации" value={sourceBodyId}
      onChange={event=>setSourceBodyId(event.target.value)}>
      <option value="">Выберите позицию</option>
      {table?.bom?.rows.map((row,index)=><option key={row.sourceBodyId} value={row.sourceBodyId}>
        {row.position} · {assemblyBomRowName(table,index)}
      </option>)}
    </select></label>
  </Dialog>;
}
