import {useState} from 'react';
import {Dialog,ParameterField,validateNumber} from '../dialog';
import type {CadItem} from '../../documents/documentModel';

type Vector = CadItem['pos'];
export type PrimitiveEditTarget = CadItem & {kind:'box'|'cylinder'|'pipe'};
type PrimitiveEdit = Pick<CadItem,'pos'|'size'>;

export function PrimitiveEditDialog({item,stale,onConfirm,onCancel}:{
 item:PrimitiveEditTarget;
 stale:boolean;
 onConfirm:(edit:PrimitiveEdit)=>void;
 onCancel:()=>void;
}){
 const [position,setPosition]=useState(()=>item.pos.map(String));
 const [dimensions,setDimensions]=useState(()=>item.size.map(String));
 const [error,setError]=useState('');
 const box=item.kind==='box';
 const labels=box?['Ширина','Высота','Глубина']:[item.kind==='pipe'?'Внешний диаметр':'Диаметр','Высота'];
 const positionErrors=position.map(value=>validateNumber(value));
 const sizeErrors=labels.map((_,index)=>validateNumber(dimensions[index],{min:0,exclusiveMin:true}));
 const disabled=stale||positionErrors.some(Boolean)||sizeErrors.some(Boolean);
 const confirm=()=>{
  if(disabled)return;
  const [width,height,depth]=dimensions.map(Number);
  const size:Vector=[width,height,box?depth:width===item.size[0]?item.size[2]:width];
  const pos:Vector=[Number(position[0]),Number(position[1]),Number(position[2])];
  try{onConfirm({pos,size});}catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
 };
 return <Dialog open title="Параметры компонента" onCancel={onCancel} onConfirm={confirm} confirmDisabled={disabled}>
  <p>{item.name}</p>
  {stale&&<p role="alert">Документ изменился. Откройте редактирование заново.</p>}
  {error&&<p role="alert">{error}</p>}
  {item.kind==='pipe'&&<p>Для демонстрационной трубы доступны внешний диаметр и высота.</p>}
  <fieldset><legend>Положение</legend>
   {['X','Y','Z'].map((axis,index)=><ParameterField key={axis} label={`Положение ${axis}`} icon="direction"
    unit="мм" value={position[index]} error={positionErrors[index]}
    onChange={value=>setPosition(previous=>previous.map((old,i)=>i===index?value:old))}/>)}
  </fieldset>
  <fieldset><legend>Размеры</legend>
   {labels.map((label,index)=><ParameterField key={label} label={label} icon="length"
    unit="мм" value={dimensions[index]} error={sizeErrors[index]}
    onChange={value=>setDimensions(previous=>previous.map((old,i)=>i===index?value:old))}/>)}
  </fieldset>
 </Dialog>;
}
