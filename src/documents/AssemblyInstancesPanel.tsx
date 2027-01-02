import {updateCylinderMate} from './cylinderMateLinks';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import type {ExactBody,Vec3} from '../kernel/types';
import {reverseMateAxis,validHingeAxis,validHingePivot,type AssemblyMate,type AssemblyWorldPose,type CoaxialAssemblyMate,type HingeAssemblyMate,type MateParameter,type SliderAssemblyMate} from './assemblyMates';
import {MAX_ASSEMBLY_INSTANCES,validateAssemblyInstances,type AssemblyInstance} from './assemblyInstances';
import {rebaseAssemblyPose,type AssemblyGroup} from './assemblyHierarchy';
import {AssemblyFacePickOverlay,CoaxialAngleField,CoaxialAngularLimitsFields,CoaxialDirection,coaxialLimitsInput,CoaxialLimitsFields,CoaxialPreview,formatHingeAxis,hingeAxisInput,HingeAxisFields,HingeFaceInfo,HingePivotFields,HingePreview,MateParameterField,mateParameterDetails,parseCoaxialAngle,parseCoaxialAngularLimits,parseCoaxialLimits,parseHingeAxis,resolveHingePivot,parseMateParameter,MateAxisDirectionToggle,MateAxisFaceFields,SliderPreview,useAssemblyViewportFacePick,useMateFaces,type FaceSelection,type HingePivotValues,type MateAxisSource} from './AssemblyFixedMateDialog';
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
 onClearance?:()=>void;
 clearanceReason?:string;
 onInterference?:()=>void;
 interferenceReason?:string;
 onPattern?:()=>void;
 patternReason?:string;
 renderDrive?: (mate:AssemblyMate)=>React.ReactNode;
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

export function AssemblyInstancesPanel({onClearance,clearanceReason,onInterference,interferenceReason,onPattern,patternReason,renderDrive,instances,displayInstances,groups,paths,world,mates,bodies,inspectPlanarFaces,onViewportPick,onFaceHighlights,creationPickActive,canCreateMate,onCreateMate,onDetach,onEditParameter,onChange,onGroupsChange}:Props) {
 const [draft,setDraft]=useState<{id:string;sourceBodyId:string;name:string;designation?:string;parentId:string;values:string[]}|null>(null);
 const [verified,setVerified]=useState<AssemblyMate|null>(null);
 const [checking,setChecking]=useState<AssemblyMate|null>(null);
 const verification=useRef(0);
 useEffect(()=>()=>{verification.current++;},[mates,instances,bodies]);
 const refresh=async(mate:CoaxialAssemblyMate)=>{
  const ticket=++verification.current;
  setChecking(mate);setVerified(null);setError('');
  const sources={instances,bodies};
  try{
   await updateCylinderMate(mate,sources,sources,inspectPlanarFaces);
   if(ticket===verification.current)setVerified(mate);
  }catch(issue){
   if(ticket===verification.current)setError(issue instanceof Error?issue.message:String(issue));
  }finally{setChecking(previous=>previous===mate?null:previous);}
 };
 const [removing,setRemoving]=useState<AssemblyInstance|null>(null);
 const [bomOpen,setBomOpen]=useState(false);
 const [error,setError]=useState('');
 const [detaching,setDetaching]=useState<AssemblyInstance|null>(null);
 const [editingParameter,setEditingParameter]=useState<{
  id:string; kind:MateParameter['kind']; value:string; coaxialAngleInput?:string;
  axialLimitsInput:ReturnType<typeof coaxialLimitsInput>; angularLimitsInput:ReturnType<typeof coaxialLimitsInput>;
  axisInput:ReturnType<typeof hingeAxisInput>; pivotValues:HingePivotValues; axisReversed:boolean;
  axisSource:MateAxisSource; axisFace?:FaceSelection; pivotOffset?:HingePivotValues;
 }|null>(null);
 const {pickSide,pickError,pickRequest,cancelPickButton,beginPick,endPick}=useAssemblyViewportFacePick(onViewportPick);
 const editInvoker=useRef<HTMLButtonElement|null>(null);
 const panelControls=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  if(panelControls.current)panelControls.current.inert=creationPickActive||!!pickSide;
 },[creationPickActive,pickSide]);
 const instanceById=useMemo(()=>new Map(instances.map(item=>[item.id,item])),[instances]);
 const bodyById=useMemo(()=>new Map(bodies.map(body=>[body.id,body])),[bodies]);
 const followers=new Map(mates.map(mate=>[mate.followerId,mate]));
 const editedMate=editingParameter?followers.get(editingParameter.id):undefined;
 const axisLeader=editedMate&&(isSlider(editedMate)||isHinge(editedMate))?instanceById.get(editedMate.leaderId):undefined;
 const axisBody=axisLeader?bodyById.get(axisLeader.sourceBodyId):undefined;
 const axisSource=editingParameter?.axisSource??'manual';
 const axisCatalog=useMateFaces(axisSource==='manual'?undefined:axisBody?.brep,inspectPlanarFaces);
 const axisSelection=editingParameter?.axisFace;
 const axisIndex=axisSelection&&axisBody&&axisSelection.sourceBodyId===axisBody.id&&axisSelection.brep===axisBody.brep
  ?axisSelection.index:'';
 const axisPlane=axisSource==='plane'?axisCatalog.faces?.find(face=>String(face.faceIndex)===axisIndex):undefined;
 const axisCylinder=axisSource==='cylinder'?axisCatalog.cylinders?.find(face=>String(face.faceIndex)===axisIndex):undefined;
 const faceDirection=axisPlane?.normal??axisCylinder?.direction;
 const axisFaceIndex=axisPlane?.faceIndex??axisCylinder?.faceIndex;
 useLayoutEffect(()=>{
  const request=pickRequest.current;
  if(request&&(!axisLeader||!axisBody||!matchesFacePickSource(request,axisLeader.id,axisBody)||request.surface!==axisSource)){
   endPick();
   if(editingParameter)setError('Исходная геометрия изменилась. Выберите грань заново.');
  }
 },[editingParameter,axisLeader,axisBody,axisSource,pickRequest,endPick]);
 useLayoutEffect(()=>{
  if(!axisLeader||!axisBody||axisFaceIndex===undefined||axisSource==='manual')return;
  onFaceHighlights([{occurrenceId:axisLeader.id,sourceBodyId:axisBody.id,brep:axisBody.brep,
   role:'leader',surface:axisSource,faceIndex:axisFaceIndex}]);
  return ()=>onFaceHighlights([]);
 },[axisLeader,axisBody,axisFaceIndex,axisSource,onFaceHighlights]);
 const selectAxisFace=(axisFace:FaceSelection|undefined)=>{
  setEditingParameter(current=>current&&(current.kind==='hinge'||current.kind==='slider')?{
   ...current,axisFace,pivotOffset:axisFace?current.pivotOffset:undefined,
   axisReversed:current.kind==='hinge'&&current.axisFace?.index!==axisFace?.index?false:current.axisReversed,
  }:current);
  setError('');
 };
 const selectAxisIndex=(index:string)=>{
  selectAxisFace(index&&axisBody?{sourceBodyId:axisBody.id,brep:axisBody.brep,index}:undefined);
 };
 const changeAxisSource=(axisSource:MateAxisSource)=>{
  setEditingParameter(current=>current&&{...current,axisSource,axisFace:undefined,pivotOffset:undefined,axisReversed:false});
  setError('');
 };
 const pickAxisFace=(button:HTMLButtonElement)=>{
  if(axisSource==='manual'||!axisLeader||!axisBody)return;
  const available=axisSource==='plane'?axisCatalog.faces:axisCatalog.cylinders;
  if(!available?.length)return;
  beginPick('leader',button,axisLeader,axisBody,axisSource,available,selectAxisFace);
 };
 const targetValue=editingParameter?parseMateParameter(editingParameter.kind,editingParameter.value):undefined;
 const editingHinge=editingParameter?.kind==='hinge';
 const editingSlider=editingParameter?.kind==='slider';
 const editingAxis=editingHinge||editingSlider;
 const editingAxialLimits=editingParameter?.kind==='coaxial'||editingSlider;
 const cylinderPivot=axisCylinder?.origin;
 const targetPivot=editingHinge
  ?axisSource!=='cylinder'?resolveHingePivot(editingParameter.pivotValues,editingParameter.pivotOffset,axisPlane?.origin)
   :validHingePivot(cylinderPivot)?cylinderPivot:undefined
  :undefined;
 const baseAxis=editingAxis
  ?axisSource==='manual'?parseHingeAxis(editingParameter.axisInput):validHingeAxis(faceDirection)?faceDirection:undefined
  :undefined;
 const targetAxis=editingAxis&&editingParameter.axisReversed&&baseAxis!==undefined?reverseMateAxis(baseAxis):baseAxis;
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
  const candidate:AssemblyInstance={id:draft.id,sourceBodyId:draft.sourceBodyId,name:draft.name.trim(),...(draft.designation?.trim()?{designation:draft.designation.trim()}:{}),...(draft.parentId?{parentId:draft.parentId}:{}),position:draft.values.slice(0,3).map(Number) as Vec3,rotation:draft.values.slice(3).map(Number) as Vec3};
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
  <button type="button" disabled={!bodies.length||instances.length>=MAX_ASSEMBLY_INSTANCES} onClick={()=>open()}>Добавить вхождение</button>
  {onClearance&&<button type="button" disabled={!!clearanceReason} title={clearanceReason} onClick={onClearance}>Проверка зазоров</button>}
  {onInterference&&<button type="button" disabled={!!interferenceReason} title={interferenceReason} onClick={onInterference}>Проверка пересечений</button>}
  {onPattern&&<button type="button" disabled={!!patternReason} title={patternReason} onClick={onPattern}>Линейный массив</button>}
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
   const leader=mate&&instanceById.get(mate.leaderId);
   const source=bodyById.get(instance.sourceBodyId);
   const path=paths.get(instance.id)??[instance.id];
   return <li key={instance.id} data-assembly-occurrence={instance.id} data-assembly-path={JSON.stringify(path)} data-assembly-world-position={JSON.stringify(instance.position)}>
    <strong>{[...path.slice(0,-1).map(id=>groupNames.get(id)),instance.name].join(' / ')}</strong>{instance.designation && ' · '+instance.designation} · {source?.name??'Исходное тело подавлено'}
    <p>{instance.position.map(value=>Number(value.toFixed(6))).join(' / ')} мм · {instance.rotation.map(value=>Number(value.toFixed(6))).join(' / ')}°</p>
    <button type="button" disabled={!source||!!leader} onClick={()=>open(instanceById.get(instance.id))}>Изменить вхождение</button>
    {leader&&mate&&<>
     <p>{'coaxial' in mate ? mateParameterDetails.coaxial.title : details&&parameter ? `${details.title}${parameter.axis ? ` · ось ${formatHingeAxis(parameter.axis)}` : ''} · ${parameter.value} ${details.unit}` : 'leaderFace' in mate ? 'Совмещение плоских граней' : 'Фиксированное сопряжение'} · {leader.name}</p>
     {'coaxial' in mate&&mate.cylinderFaces&&<>
      <p>Ось привязана к граням №{mate.cylinderFaces.leader.faceIndex+1} и №{mate.cylinderFaces.follower.faceIndex+1}</p>
      <button type="button" disabled={!!checking} onClick={()=>void refresh(mate)}>Обновить привязку</button>
      {verified===mate&&<p role="status">Привязка проверена</p>}
     </>}
     {renderDrive?.(mate)}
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
       axisInput:hingeAxisInput(parameter.axis),pivotValues:[String(x),String(y),String(z)],axisReversed:false,axisSource:'manual',pivotOffset:undefined});
     }}>{parameter.coaxialAngle===undefined?details.editLabel:'Изменить смещение и угол'}</button>}
     <button type="button" onClick={()=>{setError('');setDetaching(instance);}}>Отсоединить сопряжение</button></>}
    <button type="button" onClick={()=>setRemoving(instance)}>Удалить вхождение</button>
   </li>;
  })}</ul>
  {error&&!draft&&!detaching&&!editingParameter&&<p role="alert">{error}</p>}
  {draft&&<Dialog open title="Вхождение детали" confirmDisabled={!current()} onConfirm={submit} onCancel={()=>setDraft(null)}>
   <label>Имя вхождения<input value={draft.name} maxLength={200} onChange={event=>setDraft({...draft,name:event.target.value})}/></label>
   <label>Обозначение<input value={draft.designation??''} maxLength={200} onChange={event=>setDraft({...draft,designation:event.target.value})}/></label>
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
   {editingAxis&&<MateAxisFaceFields source={axisSource} index={axisIndex} catalog={axisCatalog}
    onSource={changeAxisSource} onSelect={selectAxisIndex} onPick={pickAxisFace}/>}
   {editingHinge&&axisSource!=='manual'&&<HingeFaceInfo source={axisSource} cylinder={axisCylinder}
    planeSelected={!!axisPlane} direction={targetAxis}/>}
   {editingSlider&&faceDirection!==undefined&&(targetAxis===undefined?<p role="alert">
    {axisSource==='plane'?'У выбранной грани некорректная нормаль.':'У выбранной грани некорректное направление оси.'}
   </p>:<p>Направление оси {formatHingeAxis(targetAxis)}</p>)}
   {editingAxis&&axisSource==='manual'&&<HingeAxisFields label={editingSlider?'Ось ползуна':undefined} input={editingParameter.axisInput} onChange={axisInput=>{
    setEditingParameter({...editingParameter,axisInput,
     axisReversed:editingHinge&&axisInput.mode!==editingParameter.axisInput.mode?false:editingParameter.axisReversed});
    setError('');
   }}/>}
   {editingAxis&&<MateAxisDirectionToggle kind={editingHinge?'hinge':'slider'} reversed={editingParameter.axisReversed} disabled={baseAxis===undefined}
    onToggle={()=>{setEditingParameter({...editingParameter,axisReversed:!editingParameter.axisReversed});setError('');}}/>}
   {editingHinge&&axisSource!=='cylinder'&&<HingePivotFields values={editingParameter.pivotValues}
    center={axisPlane?.origin} offset={editingParameter.pivotOffset}
    onOffset={axisSource==='plane'?pivotOffset=>{setEditingParameter({...editingParameter,pivotOffset});setError('');}:undefined}
    onChange={pivotValues=>{
     setEditingParameter({...editingParameter,pivotValues,pivotOffset:undefined});setError('');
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
 {pickSide&&<AssemblyFacePickOverlay name={axisLeader?.name} error={pickError} cancelButton={cancelPickButton} onCancel={endPick}/>}
 </>;
}
