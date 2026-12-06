import {useState} from 'react';
import {Dialog,ParameterField,validateNumber} from '../dialog';
import {PrimitivePreview} from './PrimitivePreview';
import type {CadItem} from '../../documents/documentModel';

import {PROTOTYPE_ROTATION_LIMIT,type PrototypeRotation} from '../../documents/prototypeRotation';

type Vector = CadItem['pos'];
export type PrimitiveEditTarget = CadItem & {kind:'box'|'cylinder'|'pipe'};
type PrimitiveEdit = Pick<CadItem,'pos'|'size'|'rotation'|'innerRadius'>;

export function PrimitiveEditDialog({item,stale,onConfirm,onCancel}:{
 item:PrimitiveEditTarget;
 stale:boolean;
 onConfirm:(edit:PrimitiveEdit)=>void;
 onCancel:()=>void;
}){
 const [position,setPosition]=useState(()=>item.pos.map(String));
 const [dimensions,setDimensions]=useState(()=>item.size.map(String));
 const [innerRadius,setInnerRadius]=useState(()=>item.innerRadius?.toString()??'');
 const [angles,setAngles]=useState(()=>(item.rotation??[0,0,0]).map(String));
 const [error,setError]=useState('');
 const box=item.kind==='box';
 const pipe=item.kind==='pipe';
 const labels=box?['Ширина','Высота','Глубина']:[pipe?'Внешний диаметр':'Диаметр','Высота'];
 const positionErrors=position.map(value=>validateNumber(value));
 const sizeErrors=labels.map((_,index)=>validateNumber(dimensions[index],{min:0,exclusiveMin:true}));
 const hasBore=pipe&&(item.innerRadius!==undefined||innerRadius.trim()!=='');
 const boreError=hasBore?(validateNumber(innerRadius,{min:0,exclusiveMin:true})||
  (!sizeErrors[0]&&Number(innerRadius)>=Number(dimensions[0])/2?'Внутренний радиус должен быть меньше внешнего.':undefined)):undefined;
 const angleErrors=angles.map(value=>validateNumber(value,{min:-PROTOTYPE_ROTATION_LIMIT,max:PROTOTYPE_ROTATION_LIMIT}));
 const disabled=stale||positionErrors.some(Boolean)||sizeErrors.some(Boolean)||angleErrors.some(Boolean)||!!boreError;
 const [width,height,depth]=dimensions.map(Number);
 const size:Vector=[width,height,box?depth:width===item.size[0]?item.size[2]:width];
 const rotation:PrototypeRotation=[Number(angles[0]),Number(angles[1]),Number(angles[2])];
 const edit:PrimitiveEdit={pos:[Number(position[0]),Number(position[1]),Number(position[2])],size,...(item.rotation||rotation.some(angle=>angle!==0)?{rotation}:{}),
   ...(hasBore?{innerRadius:Number(innerRadius)}:{})};
 const confirm=()=>{
  if(disabled)return;
  try{onConfirm(edit);}catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
 };
 return <Dialog open title="Параметры компонента" onCancel={onCancel} onConfirm={confirm} confirmDisabled={disabled}>
  <p>{item.name}</p>
  {stale&&<p role="alert">Документ изменился. Откройте редактирование заново.</p>}
  {error&&<p role="alert">{error}</p>}
  <fieldset><legend>Положение</legend>
   {['X','Y','Z'].map((axis,index)=><ParameterField key={axis} label={`Положение ${axis}`} icon="direction"
    unit="мм" value={position[index]} error={positionErrors[index]}
    onChange={value=>setPosition(previous=>previous.map((old,i)=>i===index?value:old))}/>)}
  </fieldset>
  <fieldset><legend>Поворот</legend>
   {['X','Y','Z'].map((axis,index)=><ParameterField key={axis} label={`Поворот ${axis}`} icon="direction"
    unit="°" value={angles[index]} error={angleErrors[index]}
    onChange={value=>setAngles(previous=>previous.map((old,i)=>i===index?value:old))}/>)}
  </fieldset>
  <fieldset><legend>Размеры</legend>
   {labels.map((label,index)=><ParameterField key={label} label={label} icon="length"
    unit="мм" value={dimensions[index]} error={sizeErrors[index]}
    onChange={value=>setDimensions(previous=>previous.map((old,i)=>i===index?value:old))}/>)}
   {pipe&&<ParameterField label="Внутренний радиус" icon="length" unit="мм" value={innerRadius} required={hasBore}
    error={boreError} onChange={setInnerRadius}
    help={item.innerRadius===undefined?'Пустое значение сохраняет исходную форму.':undefined}/>}
  </fieldset>
  <PrimitivePreview kind={item.kind} shape={disabled?undefined:edit}/>
 </Dialog>;
}
