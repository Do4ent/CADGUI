import {useState} from 'react';
import {Dialog} from '../components/dialog';
import {assemblyBomRowName,BOM_BALLOON_TITLE} from './assemblyBomBalloon';
import type {DrawingEntity} from './types';

type Props={
  tables: readonly DrawingEntity[];
  selectedTableId?: string;
  onCancel: ()=>void;
  onChoose: (reference: NonNullable<DrawingEntity['bomPosition']>)=>void;
};

export function AssemblyBomBalloonDialog({tables,selectedTableId,onCancel,onChoose}:Props) {
  const [tableId,setTableId]=useState(selectedTableId??tables[0]?.id??'');
  const [sourceBodyId,setSourceBodyId]=useState('');
  const table=tables.find(candidate=>candidate.id===tableId);
  const supported=table?.bom?.rows.some(row=>row.sourceBodyId===sourceBodyId);
  return <Dialog open title={BOM_BALLOON_TITLE} onCancel={onCancel}
    confirmLabel="Выбрать на листе" confirmDisabled={!supported}
    onConfirm={()=>{if(supported)onChoose({tableId,sourceBodyId});}}>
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
