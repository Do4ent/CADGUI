import {useState} from 'react';
import {Dialog,ParameterField,validateNumber} from '../components/dialog';
import {assemblyViewLabels} from './assemblyDrawingView';
import type {AssemblyViewOrientation} from './assemblyViewProjection';

export function AssemblyDrawingViewDialog({onCancel,onConfirm}:{
 onCancel:()=>void;onConfirm:(orientation:AssemblyViewOrientation,scale:number,hideOccluded:boolean)=>void;
}){
 const [orientation,setOrientation]=useState<AssemblyViewOrientation>('front');
 const [hideOccluded,setHideOccluded]=useState(false);
 const [scale,setScale]=useState('1');
 const numeric=scale.replace(',','.');
 const error=validateNumber(numeric,{min:.001,max:100});
 return <Dialog open title="Вид сборки" onCancel={onCancel}
  confirmLabel="Вставить" confirmDisabled={!!error} onConfirm={()=>{if(!error)onConfirm(orientation,Number(numeric),hideOccluded);}}>
  <label>Проекция <select aria-label="Проекция" value={orientation}
   onChange={event=>setOrientation(event.target.value as AssemblyViewOrientation)}>
   {Object.entries(assemblyViewLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
  </select></label>
  <ParameterField label="Масштаб" value={scale} onChange={setScale} icon="length" unit="×" error={error}/>
  <label><input type="checkbox" checked={hideOccluded} onChange={event=>setHideOccluded(event.target.checked)}/> Скрывать перекрытые рёбра</label>
  <p>Скрытие рассчитывается по сетке поверхностей ядра. Для пересчёта после изменения сборки выберите вид и обновите его.</p>
 </Dialog>;
}
