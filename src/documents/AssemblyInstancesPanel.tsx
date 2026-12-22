import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import type {ExactBody,Vec3} from '../kernel/types';
import {reverseSliderAxis,validHingeAxis,type AssemblyMate,type AssemblyWorldPose,type CoaxialAssemblyMate,type HingeAssemblyMate,type MateParameter,type SliderAssemblyMate} from './assemblyMates';
import {validateAssemblyInstances,type AssemblyInstance} from './assemblyInstances';
import {rebaseAssemblyPose,type AssemblyGroup} from './assemblyHierarchy';
import {AssemblyFacePickOverlay,CoaxialAngleField,CoaxialAngularLimitsFields,CoaxialDirection,coaxialLimitsInput,CoaxialLimitsFields,CoaxialPreview,formatHingeAxis,hingeAxisInput,HingeAxisFields,HingePivotFields,HingePreview,MateParameterField,mateParameterDetails,parseCoaxialAngle,parseCoaxialAngularLimits,parseCoaxialLimits,parseHingeAxis,parseHingePivot,parseMateParameter,SliderDirectionToggle,SliderFaceFields,SliderPreview,useAssemblyViewportFacePick,useMateFaces,type FaceSelection,type HingePivotValues,type SliderAxisSource} from './AssemblyFixedMateDialog';
import {AssemblyGroupsEditor,AssemblyParentField,AssemblyPoseFields} from './AssemblyGroupsEditor';
import {AssemblyBomDialog} from './AssemblyBomDialog';
import type {InspectPlanarFaces} from './assemblyFaceReferences';
import {matchesFacePickSource,type AssemblyFaceHighlight,type AssemblyViewportFacePick} from './assemblyViewportFacePick';

function isHinge(mate: AssemblyMate): mate is HingeAssemblyMate {
 return 'hingeAngle' in mate && 'hingeAxis' in mate;
}

function isSlider(mate: AssemblyMate): mate is SliderAssemblyMate {
 return 'sliderAxis' in mate && 'sliderOffset' in mate;
}

function isDrivenCoaxial(mate: AssemblyMate): mate is CoaxialAssemblyMate & Required<Pick<CoaxialAssemblyMate,'coaxialAxis'|'axialOffset'>> {
 return 'coaxial' in mate && mate.coaxialAxis !== undefined && mate.axialOffset !== undefined;
}

type Props = {
 instances: readonly AssemblyInstance[];
 displayInstances: readonly AssemblyInstance[];
 groups: readonly AssemblyGroup[];
 paths: ReadonlyMap<string,readonly string[]>;
 world: ReadonlyMap<string,AssemblyWorldPose>;
 mates: readonly AssemblyMate[];
 bodies: readonly ExactBody[];
 inspectPlanarFaces: InspectPlanarFaces;
 onViewportPick: (request:AssemblyViewportFacePick|null) => void;
 onFaceHighlights: (selection:readonly AssemblyFaceHighlight[]) => void;
 canCreateMate: boolean;
 creationPickActive: boolean;
 onCreateMate: () => void;
 onDetach: (followerId: string) => void;
 onEditParameter: (followerId: string,parameter: MateParameter) => void;
 onChange: (next: AssemblyInstance[]) => void;
 onGroupsChange: (next: AssemblyGroup[]) => void;
};

export function AssemblyInstancesPanel({instances,displayInstances,groups,paths,world,mates,bodies,inspectPlanarFaces,onViewportPick,onFaceHighlights,creationPickActive,canCreateMate,onCreateMate,onDetach,onEditParameter,onChange,onGroupsChange}:Props) {
 const [draft,setDraft]=useState<{id:string;sourceBodyId:string;name:string;parentId:string;values:string[]}|null>(null);
 const [removing,setRemoving]=useState<AssemblyInstance|null>(null);
 const [bomOpen,setBomOpen]=useState(false);
 const [error,setError]=useState('');
 const [detaching,setDetaching]=useState<AssemblyInstance|null>(null);
 const [editingParameter,setEditingParameter]=useState<{
  id:string; kind:MateParameter['kind']; value:string; coaxialAngleInput?:string;
  axialLimitsInput:ReturnType<typeof coaxialLimitsInput>; angularLimitsInput:ReturnType<typeof coaxialLimitsInput>;
  axisInput:ReturnType<typeof hingeAxisInput>; pivotValues:HingePivotValues; sliderReversed:boolean;
  sliderAxisSource:SliderAxisSource; sliderFace?:FaceSelection;
 }|null>(null);
 const {pickSide,pickError,pickRequest,cancelPickButton,beginPick,endPick}=useAssemblyViewportFacePick(onViewportPick);
 const editInvoker=useRef<HTMLButtonElement|null>(null);
 const panelControls=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  if(panelControls.current)panelControls.current.inert=creationPickActive||!!pickSide;
 },[creationPickActive,pickSide]);
 const followers=new Map(mates.map(mate=>[mate.followerId,mate]));
 const editedMate=editingParameter?followers.get(editingParameter.id):undefined;
 const sliderLeader=editedMate&&isSlider(editedMate)?instances.find(instance=>instance.id===editedMate.leaderId):undefined;
 const sliderBody=bodies.find(body=>body.id===sliderLeader?.sourceBodyId);
 const sliderSource=editingParameter?.sliderAxisSource??'manual';
 const sliderCatalog=useMateFaces(sliderSource==='manual'?undefined:sliderBody?.brep,inspectPlanarFaces);
 const sliderSelection=editingParameter?.sliderFace;
 const sliderIndex=sliderSelection&&sliderBody&&sliderSelection.sourceBodyId===sliderBody.id&&sliderSelection.brep===sliderBody.brep
  ?sliderSelection.index:'';
 const sliderPlane=sliderSource==='plane'?sliderCatalog.faces?.find(face=>String(face.faceIndex)===sliderIndex):undefined;
 const sliderCylinder=sliderSource==='cylinder'?sliderCatalog.cylinders?.find(face=>String(face.faceIndex)===sliderIndex):undefined;
 const sliderFaceDirection=sliderPlane?.normal??sliderCylinder?.direction;
 const sliderFaceIndex=sliderPlane?.faceIndex??sliderCylinder?.faceIndex;
 useLayoutEffect(()=>{
  const request=pickRequest.current;
  if(request&&(!sliderLeader||!sliderBody||!matchesFacePickSource(request,sliderLeader.id,sliderBody)||request.surface!==sliderSource)){
   endPick();
   if(editingParameter)setError('Исходная геометрия изменилась. Выберите грань заново.');
  }
 },[editingParameter,sliderLeader,sliderBody,sliderSource,pickRequest,endPick]);
 useLayoutEffect(()=>{
  if(!sliderLeader||!sliderBody||sliderFaceIndex===undefined||sliderSource==='manual')return;
  onFaceHighlights([{occurrenceId:sliderLeader.id,sourceBodyId:sliderBody.id,brep:sliderBody.brep,
   role:'leader',surface:sliderSource,faceIndex:sliderFaceIndex}]);
  return ()=>onFaceHighlights([]);
 },[sliderLeader,sliderBody,sliderFaceIndex,sliderSource,onFaceHighlights]);
 const selectSliderFace=(sliderFace:FaceSelection|undefined)=>{
  setEditingParameter(current=>current?.kind==='slider'?{...current,sliderFace}:current);
  setError('');
 };
 const pickSliderFace=(button:HTMLButtonElement)=>{
  if(sliderSource==='manual'||!sliderLeader||!sliderBody)return;
  const available=sliderSource==='plane'?sliderCatalog.faces:sliderCatalog.cylinders;
  if(!available?.length)return;
  beginPick('leader',button,sliderLeader,sliderBody,sliderSource,available,selectSliderFace);
 };
 const targetValue=editingParameter?parseMateParameter(editingParameter.kind,editingParameter.value):undefined;
 const editingHinge=editingParameter?.kind==='hinge';
 const editingSlider=editingParameter?.kind==='slider';
 const editingAxis=editingHinge||editingSlider;
 const editingAxialLimits=editingParameter?.kind==='coaxial'||editingSlider;
 const targetPivot=editingHinge?parseHingePivot(editingParameter.pivotValues):undefined;
 const baseAxis=editingSlider&&sliderSource!=='manual'
  ?validHingeAxis(sliderFaceDirection)?sliderFaceDirection:undefined
  :editingAxis?parseHingeAxis(editingParameter.axisInput):undefined;
 const targetAxis=editingSlider&&editingParameter.sliderReversed&&baseAxis!==undefined?reverseSliderAxis(baseAxis):baseAxis;
 const coaxialAngleInput=editingParameter?.coaxialAngleInput;
 const targetCoaxialAngle=coaxialAngleInput===undefined?undefined:parseCoaxialAngle(coaxialAngleInput);
 const targetAxialLimits=editingAxialLimits?parseCoaxialLimits(editingParameter.axialLimitsInput,targetValue):null;
 const hasRotation=editingHinge||coaxialAngleInput!==undefined;
 const targetRotationAngle=editingHinge?targetValue:targetCoaxialAngle;
 const targetAngularLimits=editingParameter&&hasRotation
  ?parseCoaxialAngularLimits(editingParameter.angularLimitsInput,targetRotationAngle):null;
 const canEditParameter=targetValue!==undefined&&(!editingAxis||targetAxis!==undefined)&&(!editingHinge||targetPivot!==undefined)
  &&(coaxialAngleInput===undefined||targetCoaxialAngle!==undefined)&&targetAxialLimits!==undefined&&targetAngularLimits!==undefined;
 let hingePreview:HingeAssemblyMate|undefined;
 if(editedMate&&isHinge(editedMate)&&canEditParameter&&targetValue!==undefined&&targetAxis&&targetPivot){
  const {angularLimits:previousAngularLimits,...mate}=editedMate;
  hingePreview={...mate,hingeAngle:targetValue,hingeAxis:targetAxis,hingePivot:targetPivot,
   ...(targetAngularLimits?{angularLimits:targetAngularLimits}:{})};
 }
 let sliderPreview:SliderAssemblyMate|undefined;
 if(editedMate&&isSlider(editedMate)&&canEditParameter&&targetValue!==undefined&&targetAxis){
  const {axialLimits:previousAxialLimits,...mate}=editedMate;
  sliderPreview={...mate,sliderAxis:targetAxis,sliderOffset:targetValue,...(targetAxialLimits?{axialLimits:targetAxialLimits}:{})};
 }
 let coaxialPreview:CoaxialAssemblyMate|undefined;
 if(editedMate&&isDrivenCoaxial(editedMate)&&canEditParameter&&targetValue!==undefined){
  const {axialLimits:previousAxialLimits,angularLimits:previousAngularLimits,...mate}=editedMate;
  coaxialPreview={...mate,axialOffset:targetValue,...(targetAxialLimits?{axialLimits:targetAxialLimits}:{}),
   ...(targetAngularLimits?{angularLimits:targetAngularLimits}:{}),
   ...(targetCoaxialAngle===undefined?{}:{coaxialAngle:targetCoaxialAngle})};
 }
 const mated=new Set(mates.flatMap(mate=>[mate.leaderId,mate.followerId]));
 const groupNames=new Map(groups.map(group=>[group.id,group.name]));
 useEffect(()=>{setDraft(null);setRemoving(null);setDetaching(null);setEditingParameter(null);setError('');},[instances,bodies,mates,groups]);
 const open=(instance?:AssemblyInstance)=>{
  if(!instance&&!bodies[0])return;
  setError('');
  setDraft(instance ? {...instance,parentId:instance.parentId??'',values:[...instance.position,...instance.rotation].map(String)} :
   {id:crypto.randomUUID(),sourceBodyId:bodies[0].id,name:'Вхождение '+(instances.length+1),parentId:'',values:Array(6).fill('0')});
 };
 const current=()=>{
  if(!draft||draft.values.some(value=>!value.trim()))return null;
  const candidate:AssemblyInstance={id:draft.id,sourceBodyId:draft.sourceBodyId,name:draft.name.trim(),...(draft.parentId?{parentId:draft.parentId}:{}),position:draft.values.slice(0,3).map(Number) as Vec3,rotation:draft.values.slice(3).map(Number) as Vec3};
  try{return validateAssemblyInstances([candidate],new Set(bodies.map(body=>body.id)))[0];}catch{return null;}
 };
 const submit=()=>{
  const candidate=current();if(!candidate)return;
  try{
   onChange(instances.some(instance=>instance.id===candidate.id)?instances.map(instance=>instance.id===candidate.id?candidate:instance):[...instances,candidate]);
   setDraft(null);
  }catch(e){setError(String(e));}
 };
 const changeParent=(parentId:string)=>{
  if(!draft)return;
  try{
   const values=instances.some(instance=>instance.id===draft.id)?rebaseAssemblyPose(draft.values,world.get(draft.parentId),world.get(parentId)):draft.values;
   setDraft({...draft,parentId,values});setError('');
  }catch(e){setError(String(e));}
 };
 return <><div ref={panelControls}><AssemblyGroupsEditor groups={groups} instances={instances} paths={paths} world={world} onChange={onGroupsChange}/><section aria-label="Вхождения деталей">
  <h3>Вхождения деталей</h3>
  <button type="button" disabled={!bodies.length||instances.length>=100} onClick={()=>open()}>Добавить вхождение</button>
  <button type="button" disabled={!canCreateMate} onClick={onCreateMate}>Создать сопряжение</button>
  <button type="button" onClick={()=>setBomOpen(true)}>Спецификация сборки</button>
  {bomOpen&&<AssemblyBomDialog instances={instances} groups={groups} bodies={bodies} onClose={()=>setBomOpen(false)}/>}
  <ul>{displayInstances.map(instance=>{
   const mate=followers.get(instance.id);
   const parameter:MateParameter|undefined=mate&&(isHinge(mate) ? {kind:'hinge',value:mate.hingeAngle,axis:mate.hingeAxis,pivot:mate.hingePivot,angularLimits:mate.angularLimits}
     : isSlider(mate) ? {kind:'slider',value:mate.sliderOffset,axis:mate.sliderAxis,axialLimits:mate.axialLimits}
     : 'angle' in mate ? {kind:'angular',value:mate.angle}
     : 'distance' in mate ? {kind:'distance',value:mate.distance}
     : isDrivenCoaxial(mate) ? {kind:'coaxial',value:mate.axialOffset,coaxialAngle:mate.coaxialPivot&&mate.coaxialAngle,
      axialLimits:mate.axialLimits,angularLimits:mate.angularLimits} : undefined);
   const details=parameter&&mateParameterDetails[parameter.kind];
   const leader=mate&&instances.find(item=>item.id===mate.leaderId);
   const source=bodies.find(body=>body.id===instance.sourceBodyId);
   const path=paths.get(instance.id)??[instance.id];
   return <li key={instance.id} data-assembly-occurrence={instance.id} data-assembly-path={JSON.stringify(path)} data-assembly-world-position={JSON.stringify(instance.position)}>
    <strong>{[...path.slice(0,-1).map(id=>groupNames.get(id)),instance.name].join(' / ')}</strong> · {source?.name??'Исходное тело подавлено'}
    <p>{instance.position.map(value=>Number(value.toFixed(6))).join(' / ')} мм · {instance.rotation.map(value=>Number(value.toFixed(6))).join(' / ')}°</p>
    <button type="button" disabled={!source||!!leader} onClick={()=>open(instances.find(item=>item.id===instance.id))}>Изменить вхождение</button>
    {leader&&mate&&<>
     <p>{'coaxial' in mate ? mateParameterDetails.coaxial.title : details&&parameter ? `${details.title}${parameter.axis ? ` · ось ${formatHingeAxis(parameter.axis)}` : ''} · ${parameter.value} ${details.unit}` : 'leaderFace' in mate ? 'Совмещение плоских граней' : 'Фиксированное сопряжение'} · {leader.name}</p>
     {parameter?.kind==='coaxial'&&<p>Осевое смещение {String(parameter.value).replace('.', ',')} мм</p>}
     {parameter?.axialLimits&&<p>Осевой ход от {String(parameter.axialLimits[0]).replace('.', ',')} до {String(parameter.axialLimits[1]).replace('.', ',')} мм</p>}
     {parameter?.coaxialAngle!==undefined&&<p>Угол поворота {String(parameter.coaxialAngle).replace('.', ',')}°</p>}
     {parameter?.angularLimits&&<p>Диапазон поворота от {String(parameter.angularLimits[0]).replace('.', ',')}° до {String(parameter.angularLimits[1]).replace('.', ',')}°</p>}
     {details&&parameter&&<button type="button" onClick={event=>{
      editInvoker.current=event.currentTarget;
      const [x,y,z]=parameter.pivot??[0,0,0];
      setError('');
      setEditingParameter({id:instance.id,kind:parameter.kind,value:String(parameter.value),
       coaxialAngleInput:parameter.coaxialAngle===undefined?undefined:String(parameter.coaxialAngle),
       axialLimitsInput:coaxialLimitsInput(parameter.axialLimits),angularLimitsInput:coaxialLimitsInput(parameter.angularLimits),
       axisInput:hingeAxisInput(parameter.axis),pivotValues:[String(x),String(y),String(z)],sliderReversed:false,sliderAxisSource:'manual'});
     }}>{parameter.coaxialAngle===undefined?details.editLabel:'Изменить смещение и угол'}</button>}
     <button type="button" onClick={()=>{setError('');setDetaching(instance);}}>Отсоединить сопряжение</button></>}
    <button type="button" onClick={()=>setRemoving(instance)}>Удалить вхождение</button>
   </li>;
  })}</ul>
  {error&&!draft&&!detaching&&!editingParameter&&<p role="alert">{error}</p>}
  {draft&&<Dialog open title="Вхождение детали" confirmDisabled={!current()} onConfirm={submit} onCancel={()=>setDraft(null)}>
   <label>Имя вхождения<input value={draft.name} maxLength={200} onChange={event=>setDraft({...draft,name:event.target.value})}/></label>
   <label>Исходное тело<select aria-label="Исходное тело" value={draft.sourceBodyId} onChange={event=>setDraft({...draft,sourceBodyId:event.target.value})}>
    {bodies.map(body=><option key={body.id} value={body.id}>{body.name}</option>)}
   </select></label>
   <AssemblyParentField groups={groups} paths={paths} value={draft.parentId} disabled={mated.has(draft.id)} onChange={changeParent}/>
   <AssemblyPoseFields values={draft.values} onChange={values=>setDraft({...draft,values})}/>
   <p>Смещение и повороты XYZ заданы в системе координат родительской подсборки. Для переноса вхождения с сопряжением сначала отсоедините сопряжение.</p>
   {!current()&&<p role="status">Введите имя и конечные значения в пределах ±1 000 000 мм и ±360°.</p>}
   {error&&<p role="alert">{error}</p>}
  </Dialog>}
  {editingParameter&&<Dialog open={!pickSide} returnFocus={editInvoker} title={coaxialAngleInput===undefined?mateParameterDetails[editingParameter.kind].editTitle:'Осевое смещение и угол поворота сопряжения'} confirmDisabled={!canEditParameter} onCancel={()=>{setEditingParameter(null);setError('');}} onConfirm={()=>{
   if(pickSide||!canEditParameter||targetValue===undefined)return;
   const kind=editingParameter.kind;
   const parameter:MateParameter=kind==='hinge'?{kind,value:targetValue,axis:targetAxis,pivot:targetPivot,angularLimits:targetAngularLimits}
    :kind==='slider'?{kind,value:targetValue,axis:targetAxis,axialLimits:targetAxialLimits}
    :kind==='coaxial'?{kind,value:targetValue,axialLimits:targetAxialLimits,
     ...(targetCoaxialAngle===undefined?{}:{coaxialAngle:targetCoaxialAngle,angularLimits:targetAngularLimits})}
    :{kind,value:targetValue};
   try{onEditParameter(editingParameter.id,parameter);setEditingParameter(null);}catch(e){setError(String(e));}
  }}>
   <MateParameterField kind={editingParameter.kind} value={editingParameter.value} onChange={value=>{setEditingParameter({...editingParameter,value});setError('');}}/>
   {coaxialAngleInput!==undefined&&<CoaxialAngleField value={coaxialAngleInput} onChange={value=>{
    setEditingParameter({...editingParameter,coaxialAngleInput:value});setError('');
   }}/>}
   {editingAxialLimits&&<CoaxialLimitsFields input={editingParameter.axialLimitsInput} offset={targetValue} onChange={axialLimitsInput=>{
    setEditingParameter({...editingParameter,axialLimitsInput});setError('');
   }}/>}
   {hasRotation&&<CoaxialAngularLimitsFields input={editingParameter.angularLimitsInput} angle={targetRotationAngle} onChange={angularLimitsInput=>{
    setEditingParameter({...editingParameter,angularLimitsInput});setError('');
   }}/>}
   {editingSlider&&<SliderFaceFields source={sliderSource} index={sliderIndex} catalog={sliderCatalog}
    onSource={sliderAxisSource=>{
     setEditingParameter({...editingParameter,sliderAxisSource,sliderFace:undefined,sliderReversed:false});setError('');
    }}
    onSelect={index=>selectSliderFace(index&&sliderBody?{sourceBodyId:sliderBody.id,brep:sliderBody.brep,index}:undefined)}
    onPick={pickSliderFace}/>}
   {sliderFaceDirection!==undefined&&(targetAxis===undefined?<p role="alert">
    {sliderSource==='plane'?'У выбранной грани некорректная нормаль.':'У выбранной грани некорректное направление оси.'}
   </p>:<p>Направление оси {formatHingeAxis(targetAxis)}</p>)}
   {editingAxis&&sliderSource==='manual'&&<HingeAxisFields label={editingSlider?'Ось ползуна':undefined} input={editingParameter.axisInput} onChange={axisInput=>{
    setEditingParameter({...editingParameter,axisInput});setError('');
   }}/>}
   {editingSlider&&<SliderDirectionToggle reversed={editingParameter.sliderReversed} disabled={baseAxis===undefined}
    onToggle={()=>{setEditingParameter({...editingParameter,sliderReversed:!editingParameter.sliderReversed});setError('');}}/>}
   {editingHinge&&<HingePivotFields values={editingParameter.pivotValues} onChange={pivotValues=>{
     setEditingParameter({...editingParameter,pivotValues});setError('');
   }}/>}
   {sliderPreview&&<SliderPreview mate={sliderPreview}/>}
   {hingePreview&&<HingePreview mate={hingePreview}/>}
   {editedMate&&isDrivenCoaxial(editedMate)&&<>
    <CoaxialDirection axis={editedMate.coaxialAxis}/>
    {coaxialPreview&&<CoaxialPreview mate={coaxialPreview}/>}
   </>}
   {error&&<p role="alert">{error}</p>}
  </Dialog>}
  {detaching&&<Dialog open title="Отсоединить сопряжение" onCancel={()=>setDetaching(null)} onConfirm={()=>{
   try{onDetach(detaching.id);setDetaching(null);}catch(e){setError(String(e));}
  }}><p>Вхождение «{detaching.name}» сохранит текущее положение.</p>{error&&<p role="alert">{error}</p>}</Dialog>}
  {removing&&<Dialog open title="Удаление вхождения" confirmLabel="Удалить" onCancel={()=>setRemoving(null)} onConfirm={()=>{
   try{onChange(instances.filter(instance=>instance.id!==removing.id));setRemoving(null);}catch(e){setError(String(e));}
  }}><p>Удалить вхождение «{removing.name}»?</p></Dialog>}
 </section></div>
 {pickSide&&<AssemblyFacePickOverlay name={sliderLeader?.name} error={pickError} cancelButton={cancelPickButton} onCancel={endPick}/>}
 </>;
}
