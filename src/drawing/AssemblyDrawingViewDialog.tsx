import {useState} from 'react';
import {Dialog,ParameterField,validateNumber} from '../components/dialog';
import {assemblyViewEdgeMode,assemblyViewLabels} from './assemblyDrawingView';
import type {AssemblyViewEdgeMode,AssemblyViewOrientation} from './assemblyViewProjection';

import type {DrawingEntity} from './types';

export function AssemblyDrawingViewDialog({existing,onCancel,onConfirm}:{
 existing?:DrawingEntity['assemblyView'];
 onCancel:()=>void;onConfirm:(orientation:AssemblyViewOrientation,scale:number,edgeMode:AssemblyViewEdgeMode)=>void;
}){
 const [orientation,setOrientation]=useState<AssemblyViewOrientation>(existing?.orientation??'front');
 const [edgeMode,setEdgeMode]=useState(()=>assemblyViewEdgeMode(existing));
 const [scale,setScale]=useState(String(existing?.scale??1));
 const numeric=scale.replace(',','.');
 const error=validateNumber(numeric,{min:.001,max:100});
 return <Dialog open title="Вид сборки" onCancel={onCancel}
  confirmLabel={existing?'Применить':'Вставить'} confirmDisabled={!!error} onConfirm={()=>{if(!error)onConfirm(orientation,Number(numeric),edgeMode);}}>
  <label>Проекция <select aria-label="Проекция" value={orientation}
   onChange={event=>setOrientation(event.target.value as AssemblyViewOrientation)}>
   {Object.entries(assemblyViewLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
  </select></label>
  <ParameterField label="Масштаб" value={scale} onChange={setScale} icon="length" unit="×" error={error}/>
  <label><input type="checkbox" checked={edgeMode==='hide'} onChange={event=>setEdgeMode(event.target.checked?'hide':'all')}/> Скрывать перекрытые рёбра</label>
  <label><input type="checkbox" checked={edgeMode==='dashed'} onChange={event=>setEdgeMode(event.target.checked?'dashed':'all')}/> Показывать скрытые рёбра штрихом</label>
  <p>Скрытие рассчитывается по сетке поверхностей ядра. Для пересчёта после изменения сборки выберите вид и обновите его.</p>
 </Dialog>;
}
