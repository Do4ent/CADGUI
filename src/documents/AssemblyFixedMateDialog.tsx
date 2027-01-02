import type {AssemblyFaceHighlight,AssemblyViewportFacePick} from './assemblyViewportFacePick';
import type {CylinderFaceDescriptor,ExactBody,PlanarFaceInspection} from '../kernel/types';
import type {InspectPlanarFaces} from './assemblyFaceReferences';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,type RefObject} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import type {AssemblyGroup} from './assemblyHierarchy';
import type {AssemblyInstance} from './assemblyInstances';
import {drivenLocalPose,hingeAssemblyMateFromPoses,type CoaxialAssemblyMate,type HingeAssemblyMate,sliderAssemblyMateFromPoses,reverseMateAxis,type SliderAssemblyMate,type HingeAxis,validHingeAxis,validHingePivot,MAX_HINGE_AXIS_COMPONENT,fixedAssemblyMateFromPoses,type AssemblyWorldPose,MAX_HINGE_PIVOT_COORDINATE,MAX_MATE_ANGLE,MAX_MATE_DISTANCE,MAX_AXIAL_OFFSET,validAxialLimits,type AxialLimits,validAngularLimits,type AngularLimits,type AssemblyMate,type MateParameter} from './assemblyMates';
import {coaxialMateTransform} from './coaxialMateTransform';
import {validateNumber} from '../components/dialog/validation';
import {ParameterField} from '../components/dialog/ParameterField';
import {TechnicalIcon} from '../components/icons/TechnicalIcon';

type FixedMateCandidates = Pick<ReadonlyMap<AssemblyInstance, readonly AssemblyInstance[]>, 'size' | 'keys' | 'get'>;

export function fixedMateCandidates(
 instances: readonly AssemblyInstance[], availableSources: ReadonlySet<string>, mates: readonly AssemblyMate[],
): FixedMateCandidates {
 const available = instances.filter(instance=>availableSources.has(instance.sourceBodyId));
 const leadersByFollower = new Map(mates.map(mate=>[mate.followerId,mate.leaderId]));
 const roots = available.filter(instance=>!leadersByFollower.has(instance.id));
 const rootById = new Map<string, string>();
 const leaders = new Map<AssemblyInstance, string>();
 for(const leader of available){
  // Only the root of this validated mate chain can be an ancestor and a free follower.
  const path: string[] = [];
  let id = leader.id;
  while(!rootById.has(id)){
   const parent = leadersByFollower.get(id);
   if(parent===undefined)break;
   path.push(id);
   id = parent;
  }
  const root = rootById.get(id)??id;
  rootById.set(id,root);
  for(const member of path)rootById.set(member,root);
  if(roots.length>1||(roots.length===1&&roots[0].id!==root))leaders.set(leader,root);
 }
 return {
  size:leaders.size,
  keys:()=>leaders.keys(),
  get(leader){
   const root=leaders.get(leader);
   return root===undefined?undefined:roots.filter(instance=>instance.id!==root);
  },
 };
}

const format = (n:number) => (Number(n.toFixed(4)) || 0).toLocaleString('ru-RU',{maximumFractionDigits:4});

export function formatHingeAxis(axis:HingeAxis): string {
 return typeof axis==='string'?axis:`(${axis.map(value=>String(value).replace('.', ',')).join('; ')})`;
}

export function HingePreview({mate}:{mate:HingeAssemblyMate}) {
 const {offset} = drivenLocalPose(mate);
 return <div role="status" data-hinge-preview="" style={{border:'1px solid currentColor',padding:8}}>
  <strong>Положение ведомого в системе ведущего после поворота вокруг {formatHingeAxis(mate.hingeAxis)}</strong>
  <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
   {offset.toArray().map((v,i)=><span key={i}>{'XYZ'[i]} = {format(v)} мм</span>)}
  </div>
 </div>;
}

export function CoaxialDirection({axis}:{axis:NonNullable<CoaxialAssemblyMate['coaxialAxis']>}) {
 return <p>Направление оси ведущего ({axis.map(format).join('; ')})</p>;
}

export function CoaxialPreview({mate}:{mate:CoaxialAssemblyMate}) {
 const {offset} = drivenLocalPose(mate);
 return <div role="status" data-coaxial-preview="" style={{border:'1px solid currentColor',padding:8}}>
  <strong>Начало координат ведомого в системе ведущего</strong>
  <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
   {offset.toArray().map((v,i)=><span key={i}>{'XYZ'[i]} = {format(v)} мм</span>)}
  </div>
 </div>;
}

export function SliderPreview({mate}:{mate:SliderAssemblyMate}) {
 const {offset} = drivenLocalPose(mate);
 return <div role="status" data-slider-preview="" style={{border:'1px solid currentColor',padding:8}}>
  <strong>Положение ведомого в системе ведущего после смещения вдоль оси {formatHingeAxis(mate.sliderAxis)}</strong>
  <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
   {offset.toArray().map((v,i)=><span key={i}>{'XYZ'[i]} = {format(v)} мм</span>)}
  </div>
 </div>;
}

export function MateAxisDirectionToggle({kind,reversed,disabled,onToggle}:{
 kind:'slider'|'hinge'; reversed:boolean; disabled:boolean; onToggle:()=>void;
}) {
 return <button type="button" aria-pressed={reversed} disabled={disabled}
  title={kind==='hinge'?'Изменить направление оси, сохранив угол и его пределы':
   'Изменить направление оси, сохранив смещение и пределы хода'}
  style={{display:'inline-flex',alignItems:'center',gap:6,boxShadow:reversed?'inset 0 0 0 2px currentColor':undefined}}
  onClick={onToggle}>
  <span aria-hidden="true" style={{display:'flex',transform:reversed?'rotate(180deg)':undefined}}><TechnicalIcon kind="direction" size={18}/></span>
  Обратить направление
 </button>;
}

function FixedOffset({world,leader,follower}: {
 world: ReadonlyMap<string, AssemblyWorldPose>; leader: string; follower: string;
}) {
 const {translation,quaternion:[x,y,z,w]} = fixedAssemblyMateFromPoses(world,leader,follower);
 const angle = 2 * Math.atan2(Math.hypot(x,y,z), Math.abs(w)) * 180 / Math.PI;
 return <div role="status" data-fixed-offset="" style={{border:'1px solid currentColor',padding:8}}>
  <strong>В системе координат ведущего</strong>
  <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
   {translation.map((v,i)=><span key={i}>{'XYZ'[i]} = {format(v)} мм</span>)}
  </div>
  <div>Угол между ориентациями {format(angle)}°</div>
 </div>;
}

type Props = {
 world: ReadonlyMap<string, AssemblyWorldPose>;
 candidates: FixedMateCandidates;
 groups: readonly AssemblyGroup[];
 paths: ReadonlyMap<string, readonly string[]>;
 bodies: readonly ExactBody[];
 inspectPlanarFaces: InspectPlanarFaces;
 onAttachFaceMate: (leaderId:string,followerId:string,leaderFaceIndex:number,followerFaceIndex:number,inspect:InspectPlanarFaces,signal:AbortSignal,kind?:'planar'|'coaxial',axialOffset?:number,coaxialAngle?:number,axialLimits?:AxialLimits,angularLimits?:AngularLimits,linkCylinders?:boolean)=>Promise<void>;
 onAttach: (leaderId: string, followerId: string, parameter?: MateParameter) => void;
 onClose: () => void;
 onViewportPick: (request:AssemblyViewportFacePick|null) => void;
 onFaceHighlights: (selection:readonly AssemblyFaceHighlight[]) => void;
};

export type MateAxisSource = 'manual'|'plane'|'cylinder';

export type FaceSelection = {sourceBodyId:string; brep:string; index:string};

export function useMateFaces(brep:string|undefined,inspect:InspectPlanarFaces) {
 const [inspection,setInspection] = useState<PlanarFaceInspection>();
 const [failure,setFailure] = useState<{brep:string;message:string}>();
 useEffect(()=>{
  setInspection(undefined);setFailure(undefined);
  if (!brep) return;
  let current = true;
  void inspect(brep).then(result=>{if(current)setInspection(result);},error=>{
   if(current)setFailure({brep,message:String(error)});
  });
  return ()=>{current=false;};
 },[brep,inspect]);
 const activeInspection=inspection?.brep===brep ? inspection : undefined;
 const error=failure?.brep===brep ? failure?.message : undefined;
 return {faces:activeInspection?.faces,cylinders:activeInspection?.cylinders,error,loading:!!brep&&!activeInspection&&!error};
}

export function useAssemblyViewportFacePick(onViewportPick:Props['onViewportPick']){
 const [pickSide,setPickSide]=useState<'leader'|'follower'>();
 const [pickError,setPickError]=useState('');
 const pickRequest=useRef<AssemblyViewportFacePick|null>(null);
 const pickInvoker=useRef<HTMLButtonElement|null>(null);
 const cancelPickButton=useRef<HTMLButtonElement>(null);
 useLayoutEffect(()=>()=>{if(pickRequest.current){pickRequest.current=null;onViewportPick(null);}},[onViewportPick]);
 useEffect(()=>{
  if(pickSide){cancelPickButton.current?.focus();return;}
  if(pickInvoker.current){
   const button=pickInvoker.current;
   pickInvoker.current=null;
   const frame=requestAnimationFrame(()=>button.focus());
   return ()=>cancelAnimationFrame(frame);
  }
 },[pickSide]);
 const endPick=useCallback(()=>{
  pickRequest.current=null;
  onViewportPick(null);
  setPickSide(undefined);
 },[onViewportPick]);
 useEffect(()=>{
  if(!pickSide)return;
  const cancelWithEscape=(event:KeyboardEvent)=>{
   if(event.key!=='Escape')return;
   event.preventDefault();
   event.stopImmediatePropagation();
   endPick();
  };
  window.addEventListener('keydown',cancelWithEscape,true);
  return ()=>window.removeEventListener('keydown',cancelWithEscape,true);
 },[pickSide,endPick]);
 const beginPick=(side:'leader'|'follower',button:HTMLButtonElement,occurrence:AssemblyInstance,body:ExactBody,
  surface:'plane'|'cylinder',available:readonly {faceIndex:number}[],onSelect:(selection:FaceSelection)=>void)=>{
  pickInvoker.current=button;
  setPickError('');
  setPickSide(side);
  const request:AssemblyViewportFacePick={
   occurrenceId:occurrence.id,sourceBodyId:body.id,brep:body.brep,
   surface,
   report:message=>{if(pickRequest.current===request)setPickError(message);},
   accept:faceIndex=>{
    if(pickRequest.current!==request)return;
    if(!available.some(face=>face.faceIndex===faceIndex)){
     setPickError('Грань недоступна в точном каталоге.');return;
    }
    onSelect({sourceBodyId:body.id,brep:body.brep,index:String(faceIndex)});
    endPick();
   },
  };
  pickRequest.current=request;
  onViewportPick(request);
 };
 return {pickSide,pickError,pickRequest,cancelPickButton,beginPick,endPick};
}

export function AssemblyFacePickOverlay({name,error,cancelButton,onCancel}:{
 name?:string; error:string; cancelButton:RefObject<HTMLButtonElement>; onCancel:()=>void;
}){
 return <aside className="bc-dialog assembly-face-pick" aria-label="Выбор грани в 3D">
  <div role="status">Выбор грани в 3D · {name}
   {error&&<div>{error}</div>}
  </div>
  <button type="button" ref={cancelButton} onClick={onCancel}>Отмена выбора грани</button>
 </aside>;
}

export function AssemblyFixedMateDialog({candidates,world,groups,paths,bodies,inspectPlanarFaces,onAttachFaceMate,onAttach,onClose,onViewportPick,onFaceHighlights}:Props){
 const [leaderId,setLeaderId]=useState('');
 const [followerId,setFollowerId]=useState('');
 const [kind,setKind]=useState<'fixed'|'planar'|MateParameter['kind']>('fixed');
 const [value,setValue]=useState('');
 const [coaxialAngleInput,setCoaxialAngleInput]=useState('0');
 const [linkCylinders,setLinkCylinders]=useState(false);
 const [axialLimitsInput,setAxialLimitsInput]=useState(()=>coaxialLimitsInput());
 const [angularLimitsInput,setAngularLimitsInput]=useState(()=>coaxialLimitsInput());
 const [axisSource,setAxisSource]=useState<MateAxisSource>('manual');
 const fromCylinder=axisSource==='cylinder';
 const hingeFromCylinder=kind==='hinge'&&fromCylinder;
 const sliderFromCylinder=kind==='slider'&&fromCylinder;
 const planeAxis=(kind==='slider'||kind==='hinge')&&axisSource==='plane';
 const cylinderMode=kind==='coaxial'||hingeFromCylinder||sliderFromCylinder;
 const useLeaderPlane=kind==='planar'||planeAxis;
 const faceMate=kind==='planar'||kind==='coaxial';
 const [axisInput,setAxisInput]=useState(()=>hingeAxisInput());
 const [sliderAxisInput,setSliderAxisInput]=useState(()=>hingeAxisInput('X'));
 const [axisReversed,setAxisReversed]=useState(false);
 const [pivotValues,setPivotValues]=useState<HingePivotValues>(['0','0','0']);
 const [pivotOffset,setPivotOffset]=useState<HingePivotValues>();
 const [error,setError]=useState('');
 const [leaderFace,setLeaderFace]=useState<FaceSelection>();
 const [followerFace,setFollowerFace]=useState<FaceSelection>();
 const [busy,setBusy]=useState(false);
 const {pickSide,pickError,pickRequest,cancelPickButton,beginPick:beginViewportPick,endPick}=useAssemblyViewportFacePick(onViewportPick);
 const returnFocus=useRef<HTMLElement|null>(null);
 useLayoutEffect(()=>{
  if(document.activeElement instanceof HTMLElement)returnFocus.current=document.activeElement;
 },[]);
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>pending.current?.abort(),[]);
 const groupNames = new Map(groups.map(group => [group.id, group.name]));
 const displayPath = (instance: AssemblyInstance) =>
  [...(paths.get(instance.id)?.slice(0,-1) ?? []).map(id => groupNames.get(id)), instance.name].join(' / ');
 const leaders=useMemo(()=>Array.from(candidates.keys()),[candidates]);
 const leader=leaders.find(instance=>instance.id===leaderId);
 const followers=useMemo(()=>leader?candidates.get(leader)??[]:[],[candidates,leader]);
 const followerValid=followers.some(instance=>instance.id===followerId);
 const follower=followers.find(instance=>instance.id===followerId);
 const leaderBody=bodies.find(body=>body.id===leader?.sourceBodyId);
 const followerBody=bodies.find(body=>body.id===follower?.sourceBodyId);
 const leaderCatalog=useMateFaces(useLeaderPlane||cylinderMode?leaderBody?.brep:undefined,inspectPlanarFaces);
 const followerCatalog=useMateFaces(faceMate?followerBody?.brep:undefined,inspectPlanarFaces);
 const target=kind==='fixed'||faceMate ? undefined : parseMateParameter(kind,value);
 const faceValue=(selection:FaceSelection|undefined,body:ExactBody|undefined)=>(
  selection&&body&&selection.sourceBodyId===body.id&&selection.brep===body.brep ? selection.index : ''
 );
 const leaderIndex=faceValue(leaderFace,leaderBody);
 const followerIndex=faceValue(followerFace,followerBody);
 const leaderPlane=leaderCatalog.faces?.find(face=>String(face.faceIndex)===leaderIndex);
 const cylinder=leaderCatalog.cylinders?.find(face=>String(face.faceIndex)===leaderIndex);
 const followerCylinder=followerCatalog.cylinders?.find(face=>String(face.faceIndex)===followerIndex);
 const axialOffset=kind==='coaxial'?parseMateParameter(kind,value):undefined;
 const coaxialAngle=kind==='coaxial'?parseCoaxialAngle(coaxialAngleInput):undefined;
 const axialLimits=kind==='coaxial'||kind==='slider'
  ?parseCoaxialLimits(axialLimitsInput,kind==='slider'?target:axialOffset):null;
 const rotationAngle=kind==='hinge'?target:coaxialAngle;
 const angularLimits=kind==='hinge'||kind==='coaxial'?parseCoaxialAngularLimits(angularLimitsInput,rotationAngle):null;
 const leaderPose=world.get(leaderId);
 const followerPose=world.get(followerId);
 let coaxialPreview:CoaxialAssemblyMate|undefined;
 let coaxialError='';
 if(kind==='coaxial'&&leaderPose&&followerPose&&cylinder&&followerCylinder&&axialOffset!==undefined&&coaxialAngle!==undefined&&axialLimits!==undefined&&angularLimits!==undefined){
  try{
   if(!validHingePivot(cylinder.origin))throw new Error('Координаты точки оси ведущего цилиндра должны быть в пределах ±1 000 000 мм.');
   const transform=coaxialMateTransform(leaderPose,followerPose,cylinder,followerCylinder);
   coaxialPreview={...transform,leaderId,followerId,coaxial:true,coaxialAxis:[...cylinder.direction],axialOffset,coaxialPivot:[...cylinder.origin],coaxialAngle,
    ...(axialLimits?{axialLimits}:{}),...(angularLimits?{angularLimits}:{})};
  }catch(e){coaxialError=String(e);}
 }
 const planeCenter=kind==='hinge'&&planeAxis?leaderPlane?.origin:undefined;
 const pivot=hingeFromCylinder?(validHingePivot(cylinder?.origin)?cylinder.origin:undefined):
  resolveHingePivot(pivotValues,pivotOffset,planeCenter);
 const faceDirection=fromCylinder?cylinder?.direction:leaderPlane?.normal;
 const baseAxis=kind!=='hinge'&&kind!=='slider'?undefined:axisSource==='manual'
  ?parseHingeAxis(kind==='hinge'?axisInput:sliderAxisInput)
  :validHingeAxis(faceDirection)?faceDirection:undefined;
 const effectiveAxis=axisReversed&&baseAxis!==undefined?reverseMateAxis(baseAxis):baseAxis;
 useLayoutEffect(()=>{
  if(leaderFace&&(leaderFace.sourceBodyId!==leaderBody?.id||leaderFace.brep!==leaderBody.brep)){setLeaderFace(undefined);setPivotOffset(undefined);if(kind==='hinge')setAxisReversed(false);}
  if(followerFace&&(followerFace.sourceBodyId!==followerBody?.id||followerFace.brep!==followerBody.brep))setFollowerFace(undefined);
 },[leaderFace,leaderBody,followerFace,followerBody,kind]);
 useLayoutEffect(()=>{
  const highlights:AssemblyFaceHighlight[]=[];
  if(cylinderMode&&leaderBody&&cylinder){
   highlights.push({occurrenceId:leaderId,sourceBodyId:leaderBody.id,brep:leaderBody.brep,role:'leader',surface:'cylinder',faceIndex:cylinder.faceIndex});
  }
  if(kind==='coaxial'&&follower&&followerBody&&followerCylinder){
   highlights.push({occurrenceId:follower.id,sourceBodyId:followerBody.id,brep:followerBody.brep,role:'follower',surface:'cylinder',faceIndex:followerCylinder.faceIndex});
  }
  if(useLeaderPlane&&leaderBody&&leaderPlane){
   highlights.push({occurrenceId:leaderId,sourceBodyId:leaderBody.id,brep:leaderBody.brep,role:'leader',faceIndex:leaderPlane.faceIndex});
  }
  if(kind==='planar'&&follower&&followerBody&&followerIndex!==''&&followerCatalog.faces?.some(face=>String(face.faceIndex)===followerIndex)){
   highlights.push({occurrenceId:follower.id,sourceBodyId:followerBody.id,brep:followerBody.brep,role:'follower',faceIndex:Number(followerIndex)});
  }
  onFaceHighlights(highlights);
 },[kind,cylinderMode,cylinder,useLeaderPlane,leaderId,leaderBody,leaderPlane,follower?.id,followerBody,followerIndex,followerCatalog.faces,followerCylinder,onFaceHighlights]);
 useLayoutEffect(()=>()=>onFaceHighlights([]),[onFaceHighlights]);
 const selectedFaces = leaderPlane &&
  followerCatalog.faces?.some(face=>String(face.faceIndex)===followerIndex);
 const sliderPreview=kind==='slider'&&followerValid&&leaderPose&&followerPose
  &&target!==undefined&&effectiveAxis!==undefined&&axialLimits!==undefined
  ?sliderAssemblyMateFromPoses(world,leaderId,followerId,target,effectiveAxis,axialLimits??undefined):undefined;
 const hingeValid=target!==undefined&&effectiveAxis!==undefined&&pivot!==undefined&&angularLimits!==undefined;
 const canConfirm=!busy&&followerValid&&(kind==='coaxial'?!!coaxialPreview:kind==='planar'?selectedFaces:
  kind==='hinge'?hingeValid:kind==='slider'?!!sliderPreview:kind==='fixed'||target!==undefined);
 const title=kind==='fixed'?'Фиксированное сопряжение':kind==='planar'?'Совмещение плоских граней':mateParameterDetails[kind].title;
 const close=()=>{pending.current?.abort();onClose();};
 useLayoutEffect(()=>{
  const request=pickRequest.current;
  if(!request||!pickSide)return;
  const selected=pickSide==='leader'?leader:follower;
  const body=pickSide==='leader'?leaderBody:followerBody;
  if(selected?.id!==request.occurrenceId||body?.id!==request.sourceBodyId||body.brep!==request.brep){
   endPick();
   setError('Исходная геометрия изменилась. Выберите грань заново.');
  }
 },[pickSide,leader,follower,leaderBody,followerBody,endPick]);
 const beginPick=(side:'leader'|'follower',button:HTMLButtonElement)=>{
  const occurrence=side==='leader'?leader:follower;
  const body=side==='leader'?leaderBody:followerBody;
  const catalog=side==='leader'?leaderCatalog:followerCatalog;
  const available=cylinderMode?catalog.cylinders:catalog.faces;
  if(!occurrence||!body||!available?.length||busy)return;
  beginViewportPick(side,button,occurrence,body,cylinderMode?'cylinder':'plane',available,selection=>{
   if(side==='leader'){
    if(kind==='hinge'&&leaderIndex!==selection.index)setAxisReversed(false);
    setLeaderFace(selection);
   }else setFollowerFace(selection);
   setError('');
  });
 };
 return <><Dialog open={!pickSide} returnFocus={returnFocus} title={title} confirmDisabled={!canConfirm} onCancel={close} onConfirm={()=>{
  if(!canConfirm||pending.current)return;
  if(faceMate){
   const controller=new AbortController();
   pending.current=controller;setBusy(true);setError('');
   void onAttachFaceMate(leaderId,followerId,Number(leaderIndex),Number(followerIndex),inspectPlanarFaces,controller.signal,
    kind,axialOffset,coaxialAngle,axialLimits??undefined,angularLimits??undefined,
    ...(kind==='coaxial'&&linkCylinders?[true] as const:[]))
    .then(()=>{if(!controller.signal.aborted)onClose();})
    .catch(error=>{if(!controller.signal.aborted)setError(String(error));})
    .finally(()=>{if(!controller.signal.aborted){pending.current=null;setBusy(false);}});
   return;
  }
  const parameter:MateParameter|undefined=kind==='fixed'||faceMate||target===undefined?undefined:
   kind==='hinge'?{kind,value:target,axis:effectiveAxis,pivot,angularLimits}:
   kind==='slider'?{kind,value:target,axis:sliderPreview?.sliderAxis,axialLimits}:{kind,value:target};
  try{onAttach(leaderId,followerId,parameter);onClose();}catch(e){setError(String(e));}
 }}>
  <label>Тип сопряжения <select aria-label="Тип сопряжения" disabled={busy} value={kind} onChange={event=>{
   const next=event.target.value;
   if(next==='fixed'||next==='angular'||next==='distance'||next==='planar'||next==='coaxial'||next==='hinge'||next==='slider'){setKind(next);setLinkCylinders(false);setPivotOffset(undefined);setAxisSource('manual');setAxisReversed(false);setValue(next==='coaxial'||next==='slider'?'0':'');setCoaxialAngleInput('0');setAxialLimitsInput(coaxialLimitsInput());setAngularLimitsInput(coaxialLimitsInput());setError('');setLeaderFace(undefined);setFollowerFace(undefined);}
  }}>
   <option value="fixed">Фиксированное</option>
   <option value="distance">По расстоянию</option>
   <option value="angular">Угловое</option>
   <option value="hinge">Шарнир</option>
   <option value="slider">Ползун</option>
   <option value="planar">Совмещение плоских граней</option>
   <option value="coaxial">Соосность</option>
  </select></label>
  <label>Ведущее вхождение <select aria-label="Ведущее вхождение" disabled={busy} value={leader?.id??''} onChange={event=>{
   setLeaderId(event.target.value);setPivotOffset(undefined);setAxisReversed(false);setFollowerId('');setLeaderFace(undefined);setFollowerFace(undefined);setError('');
  }}>
   <option value="">Выберите вхождение</option>
   {leaders.map(instance=><option key={instance.id} value={instance.id}>{displayPath(instance)}</option>)}
  </select></label>
  <label>Ведомое вхождение <select aria-label="Ведомое вхождение" value={followerValid?followerId:''} disabled={busy||!leader} onChange={event=>{
   setFollowerId(event.target.value);setFollowerFace(undefined);setError('');
  }}>
   <option value="">Выберите вхождение</option>
   {followers.map(instance=><option key={instance.id} value={instance.id}>{displayPath(instance)}</option>)}
  </select></label>
  {(kind==='slider'||kind==='hinge')&&<MateAxisFaceFields source={axisSource} index={leaderIndex} catalog={leaderCatalog} disabled={busy}
   onSource={source=>{setAxisSource(source);setPivotOffset(undefined);setAxisReversed(false);setLeaderFace(undefined);setError('');}}
   onSelect={index=>{
    if(kind==='hinge'&&index!==leaderIndex)setAxisReversed(false);
    if(!index)setPivotOffset(undefined);
    setLeaderFace(leaderBody&&{sourceBodyId:leaderBody.id,brep:leaderBody.brep,index});setError('');
   }}
   onPick={button=>beginPick('leader',button)}/>}
  {kind==='hinge'&&axisSource!=='manual'&&<HingeFaceInfo source={axisSource}
   cylinder={cylinder} planeSelected={!!leaderPlane} direction={effectiveAxis}/>}
  {kind==='planar'&&<PlanarFaceField label="Ведущая грань" value={leaderIndex} catalog={leaderCatalog} disabled={busy}
   onSelect={index=>{setLeaderFace(leaderBody&&{sourceBodyId:leaderBody.id,brep:leaderBody.brep,index});setError('');}}
   onPick={button=>beginPick('leader',button)} pickLabel="Выбрать ведущую грань в 3D"/>}
  {kind==='planar'&&<PlanarFaceField label="Ведомая грань" value={followerIndex} catalog={followerCatalog} disabled={busy} onSelect={index=>setFollowerFace(followerBody&&{sourceBodyId:followerBody.id,brep:followerBody.brep,index})} onPick={button=>beginPick('follower',button)} pickLabel="Выбрать ведомую грань в 3D"/>}
  {cylinderMode&&<>
   {kind==='coaxial'&&<CylinderFaceField label="Цилиндрическая грань ведущего" value={leaderIndex} catalog={leaderCatalog} disabled={busy}
    onSelect={index=>{setLeaderFace(leaderBody&&{sourceBodyId:leaderBody.id,brep:leaderBody.brep,index});setError('');}}
    onPick={button=>beginPick('leader',button)} pickLabel="Выбрать цилиндрическую грань ведущего в 3D"
    emptyMessage="У ведущего вхождения нет цилиндрических граней."/>}
   {sliderFromCylinder&&<>
    {cylinder&&(effectiveAxis===undefined?<p role="alert">У выбранной грани некорректное направление оси.</p>:
     <p>Направление оси {formatHingeAxis(effectiveAxis)}</p>)}
    <p>{axisReversed?'Обратное направление оси цилиндра сохраняется на момент создания сопряжения.':
     'Направление оси цилиндра сохраняется на момент создания сопряжения.'}</p>
   </>}
  </>}
  {kind==='coaxial'&&<>
   <CylinderFaceField label="Цилиндрическая грань ведомого" value={followerIndex} catalog={followerCatalog}
    disabled={busy} onSelect={index=>setFollowerFace(followerBody&&{sourceBodyId:followerBody.id,brep:followerBody.brep,index})}
    onPick={button=>beginPick('follower',button)} pickLabel="Выбрать цилиндрическую грань ведомого в 3D"
    emptyMessage="У ведомого вхождения нет цилиндрических граней."/>
   <label style={{display:'flex',alignItems:'center',gap:6}}>
    <span aria-hidden="true"><TechnicalIcon kind="direction" size={18}/></span>
    <input type="checkbox" checked={linkCylinders} disabled={busy}
     onChange={event=>{setLinkCylinders(event.target.checked);setError('');}}/>
    Привязать ось к граням
   </label>
   <p>{linkCylinders
    ?'При перестроении ось обновляется по привязанным граням. Для потерянной опорной грани потребуется выбрать замену.'
    :'Ось сохраняется в положении на момент создания сопряжения. Изменения граней не обновляют сохранённую ось.'}</p>
   <fieldset disabled={busy} style={{border:0,padding:0,margin:0,minInlineSize:0}}>
    <MateParameterField kind={kind} value={value} onChange={value=>{setValue(value);setError('');}}/>
    <CoaxialAngleField value={coaxialAngleInput} onChange={value=>{setCoaxialAngleInput(value);setError('');}}/>
    <CoaxialLimitsFields input={axialLimitsInput} offset={axialOffset} onChange={input=>{setAxialLimitsInput(input);setError('');}}/>
    <CoaxialAngularLimitsFields input={angularLimitsInput} angle={coaxialAngle} onChange={input=>{setAngularLimitsInput(input);setError('');}}/>
   </fieldset>
   {cylinder&&<CoaxialDirection axis={cylinder.direction}/>}
   {coaxialPreview&&<CoaxialPreview mate={coaxialPreview}/>}
   {coaxialError&&<p role="alert">{coaxialError}</p>}
  </>}
  {kind==='hinge'&&axisSource==='manual'&&<HingeAxisFields input={axisInput} onChange={input=>{if(input.mode!==axisInput.mode)setAxisReversed(false);setAxisInput(input);setError('');}}/>}
  {kind==='hinge'&&!cylinderMode&&<HingePivotFields values={pivotValues}
   center={planeCenter} offset={pivotOffset}
   onOffset={planeAxis?offset=>{setPivotOffset(offset);setError('');}:undefined}
   onChange={values=>{setPivotOffset(undefined);setPivotValues(values);setError('');}}/>}
  {kind==='slider'&&axisSource==='manual'&&<HingeAxisFields label="Ось ползуна" input={sliderAxisInput} onChange={input=>{setSliderAxisInput(input);setError('');}}/>}
  {kind==='slider'&&planeAxis&&<>
   {leaderPlane&&effectiveAxis===undefined&&<p role="alert">У выбранной грани некорректная нормаль.</p>}
   <p>{axisReversed?'Направление оси сохраняется против нормали грани на момент создания сопряжения.':
    'Направление оси сохраняется по нормали грани на момент создания сопряжения.'}</p>
  </>}
  {(kind==='slider'||kind==='hinge')&&<MateAxisDirectionToggle kind={kind} reversed={axisReversed}
   disabled={busy||baseAxis===undefined}
   onToggle={()=>{setAxisReversed(reversed=>!reversed);setError('');}}/>}
  {kind!=='fixed'&&!faceMate&&<MateParameterField kind={kind} value={value} onChange={value=>{setValue(value);setError('');}}/>}
  {kind==='slider'&&<CoaxialLimitsFields input={axialLimitsInput} offset={target} onChange={input=>{setAxialLimitsInput(input);setError('');}}/>}
  {sliderPreview&&<SliderPreview mate={sliderPreview}/>}
  {kind==='hinge'&&<CoaxialAngularLimitsFields input={angularLimitsInput} angle={target} onChange={input=>{setAngularLimitsInput(input);setError('');}}/>}
  {kind==='hinge'&&hingeValid&&leader&&follower&&
   <HingePreview mate={hingeAssemblyMateFromPoses(world,leader.id,follower.id,target,effectiveAxis,pivot)}/>}
  {kind==='fixed'&&leader&&follower&&<FixedOffset world={world} leader={leader.id} follower={follower.id}/>}
  {kind==='fixed'&&<p>Ведомое вхождение сохранит текущее положение относительно ведущего при перемещении ведущего или его подсборки.</p>}
  {kind==='angular'&&<p>Угол задаётся от оси +X ведущего до проекции оси +X ведомого на плоскость XY ведущего. Положение, наклон и крен ведомого сохраняются относительно ведущего.</p>}
  {kind==='planar'&&<p>Плоскости совмещаются, а внешние нормали направляются навстречу друг другу.</p>}
  {kind==='coaxial'&&<p>Нулевое смещение сохраняет осевое положение середины ведомого цилиндра при совмещении осей. Положительное смещение направлено вдоль оси ведущего цилиндра. При 0° сохраняется ориентация после совмещения осей.</p>}
  {kind==='distance'&&<p>Расстояние измеряется между началами координат вхождений. Сопряжение сохраняет направление и относительный поворот. Для совпадающих начал используется ось +X ведущего вхождения.</p>}
  {kind==='slider'&&<p>Текущее положение ведомого соответствует смещению 0 мм. Направление оси задано в системе ведущего вхождения.</p>}
  {kind==='hinge'&&<p>Текущее положение ведомого соответствует углу 0°. Точка и направление оси шарнира заданы в системе ведущего вхождения.</p>}
  {error&&<p role="alert">{error}</p>}
 </Dialog>
 {pickSide&&<AssemblyFacePickOverlay name={pickSide==='leader'?leader?.name:follower?.name} error={pickError}
  cancelButton={cancelPickButton} onCancel={endPick}/>}
 </>;
}


export function HingeFaceInfo({source,cylinder,planeSelected,direction}:{
 source:'plane'|'cylinder';
 planeSelected:boolean;
 cylinder?:CylinderFaceDescriptor;
 direction:HingeAxis|undefined;
}){
 if(source==='plane')return <>
  {planeSelected&&(direction===undefined?<p role="alert">У выбранной грани некорректная нормаль.</p>:
   <p>Направление оси {formatHingeAxis(direction)}</p>)}
  <p>Нормаль задаёт направление. Ось проходит через указанную точку. При изменении грани ось не обновляется.</p>
 </>;
 return <>
   {cylinder&&(direction!==undefined&&validHingePivot(cylinder.origin)?
    <p>Точка оси (мм) {formatHingeAxis(cylinder.origin)} · Направление {formatHingeAxis(direction)}</p>:
    <p role="alert">У выбранной грани некорректная точка или направление оси.</p>)}
   <p>Сохраняются точка и направление оси. При изменении грани ось не обновляется.</p>
 </>;
}

export function MateAxisFaceFields({source,index,catalog,disabled=false,onSource,onSelect,onPick}:{
 source:MateAxisSource;
 index:string;
 catalog:ReturnType<typeof useMateFaces>;
 disabled?:boolean;
 onSource:(source:MateAxisSource)=>void;
 onSelect:(index:string)=>void;
 onPick:(button:HTMLButtonElement)=>void;
}){
 return <>
  <label><input type="checkbox" checked={source==='plane'} disabled={disabled}
   onChange={event=>onSource(event.target.checked?'plane':'manual')}/>Ось по нормали к грани</label>
  <label><input type="checkbox" checked={source==='cylinder'} disabled={disabled}
   onChange={event=>onSource(event.target.checked?'cylinder':'manual')}/>Ось по цилиндрической грани</label>
  {source==='plane'&&<PlanarFaceField label="Ведущая грань" value={index} catalog={catalog} disabled={disabled}
   onSelect={onSelect} onPick={onPick} pickLabel="Выбрать ведущую грань в 3D"/>}
  {source==='cylinder'&&<CylinderFaceField label="Цилиндрическая грань ведущего" value={index} catalog={catalog} disabled={disabled}
   onSelect={onSelect} onPick={onPick} pickLabel="Выбрать цилиндрическую грань в 3D"
   emptyMessage="Цилиндрических граней нет. Задайте ось вручную."/>}
 </>;
}

function PlanarFaceField({label,value,catalog,disabled,onSelect,onPick,pickLabel}:{
 label:string;
 value:string;
 catalog:ReturnType<typeof useMateFaces>;
 disabled:boolean;
 onSelect:(value:string)=>void;
 onPick:(button:HTMLButtonElement)=>void;
 pickLabel:string;
}) {
 const {faces,error,loading}=catalog;
 return <>
  <label>{label} <select aria-label={label} value={value} disabled={disabled||!faces?.length} onChange={event=>onSelect(event.target.value)}>
   <option value="">Выберите плоскую грань</option>
   {faces?.map(face=><option key={face.faceIndex} value={String(face.faceIndex)}>
    №{face.faceIndex+1} · n({face.normal.map(axis=>axis.toFixed(3)).join(', ')}) · p({face.origin.map(axis=>axis.toFixed(3)).join(', ')})
   </option>)}
  </select></label>
  <button type="button" disabled={disabled||!faces?.length} onClick={event=>onPick(event.currentTarget)}>{pickLabel}</button>
  {error&&<p role="alert">{error}</p>}
  {loading&&<p role="status">Загрузка плоских граней…</p>}
  {faces?.length===0&&<p>Плоских граней нет.</p>}
 </>;
}


function CylinderFaceField({label,value,catalog,disabled,onSelect,onPick,pickLabel,emptyMessage}:{
 label:string;
 value:string;
 catalog:ReturnType<typeof useMateFaces>;
 disabled:boolean;
 onSelect:(value:string)=>void;
 onPick:(button:HTMLButtonElement)=>void;
 pickLabel:string;
 emptyMessage:string;
}) {
 const {cylinders,error,loading}=catalog;
 return <>
  <label>{label} <select aria-label={label} value={value} disabled={disabled||!cylinders?.length} onChange={event=>onSelect(event.target.value)}>
   <option value="">Выберите цилиндрическую грань</option>
   {cylinders?.map(face=><option key={face.faceIndex} value={String(face.faceIndex)}>
    Грань {face.faceIndex+1} · Ø{format(2*face.radius)} мм
   </option>)}
  </select></label>
  <button type="button" disabled={disabled||!cylinders?.length} onClick={event=>onPick(event.currentTarget)}>{pickLabel}</button>
  {loading&&<p role="status">Поиск цилиндрических граней…</p>}
  {error&&<p role="alert">{error}</p>}
  {cylinders?.length===0&&<p role="status">{emptyMessage}</p>}
 </>;
}


export const mateParameterDetails = {
 distance: {title:'Сопряжение по расстоянию', editTitle:'Расстояние сопряжения', editLabel:'Изменить расстояние', label:'Расстояние (мм)', icon:'length', unit:'мм', min:0, max:MAX_MATE_DISTANCE},
 angular: {title:'Угловое сопряжение', editTitle:'Угол сопряжения', editLabel:'Изменить угол', label:'Угол (°)', icon:'angle', unit:'°', min:-MAX_MATE_ANGLE, max:MAX_MATE_ANGLE},
 hinge: {title:'Шарнир', editTitle:'Угол шарнира', editLabel:'Изменить угол шарнира', label:'Угол шарнира (°)', icon:'angle', unit:'°', min:-MAX_MATE_ANGLE, max:MAX_MATE_ANGLE},
 slider: {title:'Ползун', editTitle:'Смещение ползуна', editLabel:'Изменить смещение ползуна', label:'Осевое смещение (мм)', icon:'length', unit:'мм', min:-MAX_AXIAL_OFFSET, max:MAX_AXIAL_OFFSET},
 coaxial: {title:'Соосность', editTitle:'Осевое смещение сопряжения', editLabel:'Изменить осевое смещение', label:'Осевое смещение (мм)', icon:'length', unit:'мм', min:-MAX_AXIAL_OFFSET, max:MAX_AXIAL_OFFSET},
} as const;

export function parseMateParameter(kind: MateParameter['kind'], value: string): number | undefined {
 const normalized = value.replace(',', '.');
 return validateNumber(normalized,mateParameterDetails[kind]) ? undefined : Number(normalized);
}

export function MateParameterField({kind,value,onChange}:{kind:MateParameter['kind']; value:string; onChange:(value:string)=>void}) {
 const details = mateParameterDetails[kind];
 return <ParameterField label={details.label} icon={details.icon} value={value} onChange={onChange}
  error={value||kind==='coaxial'||kind==='slider' ? validateNumber(value.replace(',', '.'),details) : undefined}/>;
}

export function parseCoaxialAngle(value: string): number | undefined {
 return parseMateParameter('angular',value);
}

export function CoaxialAngleField({value,onChange}:{value:string; onChange:(value:string)=>void}) {
 return <ParameterField label="Угол поворота (°)" icon="angle" value={value} onChange={onChange}
  error={validateNumber(value.replace(',', '.'),mateParameterDetails.angular)}
  help="Положительный угол задаёт поворот вокруг оси ведущего цилиндра по правилу правой руки."/>;
}

type CoaxialLimitsInput = {enabled:boolean; min:string; max:string};

export function coaxialLimitsInput(limits?:readonly [number,number]|null): CoaxialLimitsInput {
 return {enabled:!!limits,min:limits?String(limits[0]):'',max:limits?String(limits[1]):''};
}

export function parseCoaxialLimits({enabled,min,max}:CoaxialLimitsInput,offset:number|undefined): AxialLimits|null|undefined {
 if(!enabled)return null;
 const limits=[parseMateParameter('coaxial',min),parseMateParameter('coaxial',max)];
 return validAxialLimits(limits,offset)?limits:undefined;
}

export function CoaxialLimitsFields({input,offset,onChange}:{
 input:CoaxialLimitsInput; offset:number|undefined; onChange:(input:CoaxialLimitsInput)=>void;
}) {
 return <CoaxialRangeFields kind="coaxial" input={input} value={offset} onChange={onChange}/>;
}

export function parseCoaxialAngularLimits({enabled,min,max}:CoaxialLimitsInput,angle:number|undefined): AngularLimits|null|undefined {
 if(!enabled)return null;
 const limits=[parseCoaxialAngle(min),parseCoaxialAngle(max)];
 return validAngularLimits(limits,angle)?limits:undefined;
}

export function CoaxialAngularLimitsFields({input,angle,onChange}:{
 input:CoaxialLimitsInput; angle:number|undefined; onChange:(input:CoaxialLimitsInput)=>void;
}) {
 return <CoaxialRangeFields kind="angular" input={input} value={angle} onChange={onChange}/>;
}

function CoaxialRangeFields({kind,input,value,onChange}:{
 kind:'coaxial'|'angular'; input:CoaxialLimitsInput; value:number|undefined; onChange:(input:CoaxialLimitsInput)=>void;
}) {
 const {enabled,min,max}=input;
 const {icon,unit}=mateParameterDetails[kind];
 const angular=kind==='angular';
 const minimum=parseMateParameter(kind,min);
 const maximum=parseMateParameter(kind,max);
 const rangeError=minimum!==undefined&&maximum!==undefined
  ? minimum>maximum ? 'Минимум не может превышать максимум.'
   : value!==undefined&&(value<minimum||value>maximum)
    ? (angular?'Угол поворота должен быть в пределах диапазона поворота.':'Осевое смещение должно быть в пределах осевого хода.')
    : undefined
  : undefined;
 return <>
  <label style={{display:'flex',alignItems:'center',gap:6}}><span aria-hidden="true"><TechnicalIcon kind={icon} size={18}/></span>
   <input type="checkbox" style={{margin:0,padding:0}} checked={enabled} onChange={event=>onChange({...input,enabled:event.target.checked})}/>
   {angular?'Ограничить угол поворота':'Ограничить осевой ход'}
  </label>
  {enabled&&<>
   <ParameterField label={`Минимум (${unit})`} icon={icon} value={min}
    error={validateNumber(min.replace(',', '.'),mateParameterDetails[kind])} onChange={min=>onChange({...input,min})}/>
   <ParameterField label={`Максимум (${unit})`} icon={icon} value={max}
    error={validateNumber(max.replace(',', '.'),mateParameterDetails[kind])} onChange={max=>onChange({...input,max})}/>
   {rangeError&&<p role="alert">{rangeError}</p>}
  </>}
 </>;
}

type HingeAxisValues = [string,string,string];
type HingeAxisInput = {mode: 'X'|'Y'|'Z'|'custom'; values:HingeAxisValues};

export function hingeAxisInput(axis:HingeAxis='Z'): HingeAxisInput {
 if(typeof axis==='string')return {mode:axis,values:['0','0','1']};
 const [x,y,z]=axis;
 return {mode:'custom',values:[String(x),String(y),String(z)]};
}

const hingeAxisRules = {min:-MAX_HINGE_AXIS_COMPONENT,max:MAX_HINGE_AXIS_COMPONENT};

function hingeAxisComponentError(value:string) {
 return validateNumber(value.replace(',', '.'),hingeAxisRules);
}

export function parseHingeAxis({mode,values}:HingeAxisInput): HingeAxis|undefined {
 if(mode!=='custom')return mode;
 if(values.some(hingeAxisComponentError))return undefined;
 const direction=values.map(value=>Number(value.replace(',', '.')));
 return validHingeAxis(direction)?direction:undefined;
}

export function HingeAxisFields({input,onChange,label='Ось шарнира'}:{input:HingeAxisInput;onChange:(input:HingeAxisInput)=>void;label?:string}) {
 const {mode,values}=input;
 const zeroDirection=mode==='custom'&&!values.some(hingeAxisComponentError)&&parseHingeAxis(input)===undefined;
 return <>
  <label><span aria-hidden="true"><TechnicalIcon kind="direction" size={18}/></span>{label} <select aria-label={label} value={mode} onChange={event=>{
   const mode=event.target.value;
   if(mode==='X'||mode==='Y'||mode==='Z'||mode==='custom')onChange({...input,mode});
  }}>
   <option value="X">X</option>
   <option value="Y">Y</option>
   <option value="Z">Z</option>
   <option value="custom">Произвольное направление</option>
  </select></label>
  {mode==='custom'&&<div role="group" aria-label="Направление оси в системе координат ведущего">
   {values.map((value,index)=><ParameterField key={index} label={`Направление ${'XYZ'[index]}`} icon="direction"
    value={value} error={hingeAxisComponentError(value)} onChange={value=>{
     const next:HingeAxisValues=[...values];
     next[index]=value;
     onChange({...input,values:next});
    }}/>)}
   {zeroDirection&&<p role="alert">Задайте ненулевое направление оси.</p>}
  </div>}
 </>;
}

export type HingePivotValues = [string,string,string];

const hingePivotRules = {min:-MAX_HINGE_PIVOT_COORDINATE,max:MAX_HINGE_PIVOT_COORDINATE};

export function parseHingePivot(values: HingePivotValues): MateParameter['pivot'] {
 const [x,y,z] = values.map(value=>value.replace(',', '.'));
 if ([x,y,z].some(value=>validateNumber(value,hingePivotRules))) return undefined;
 return [Number(x),Number(y),Number(z)];
}

/** The inspected plane origin is its OCCT area centroid in the leader frame. */
export function resolveHingePivot(manual:HingePivotValues,offset:HingePivotValues|undefined,center:MateParameter['pivot']):MateParameter['pivot'] {
 if(!offset)return parseHingePivot(manual);
 const delta=parseHingePivot(offset);
 if(!delta||!validHingePivot(center))return undefined;
 const point=center.map((coordinate,i)=>coordinate+delta[i]);
 return validHingePivot(point)?point:undefined;
}

export function HingePivotFields({values,onChange,center,offset,onOffset}:{
 values:HingePivotValues;
 onChange:(values:HingePivotValues)=>void;
 center?:MateParameter['pivot'];
 offset?:HingePivotValues;
 onOffset?:(offset:HingePivotValues|undefined)=>void;
}) {
 const point=resolveHingePivot(values,offset,center);
 const displayed:HingePivotValues|undefined=!offset?values:point
  ?[String(point[0]),String(point[1]),String(point[2])]:undefined;
 return <div role="group" aria-label="Точка оси в системе координат ведущего">
  {onOffset&&<label title="Выберите центр площади грани или измените координаты вручную">
   <span aria-hidden="true"><TechnicalIcon kind="profile" size={18}/></span>
   <input type="checkbox" checked={!!offset} disabled={!validHingePivot(center)}
    onChange={event=>onOffset(event.target.checked?['0','0','0']:undefined)}/>Точка оси в центре грани
  </label>}
  {offset&&onOffset&&<>
   <p>Смещение задано по осям ведущего вхождения. Центр площади может лежать в отверстии или вне контура.</p>
   {offset.map((value,index)=><ParameterField key={index} label={`Смещение от центра ${'XYZ'[index]} (мм)`} icon="length"
    value={value} error={validateNumber(value.replace(',', '.'),hingePivotRules)} onChange={value=>{
     const next:HingePivotValues=[...offset];
     next[index]=value;
     onOffset(next);
    }}/>)}
   {!point&&parseHingePivot(offset)&&<p role="alert">Координаты точки оси с учётом смещения должны быть в пределах ±1 000 000 мм.</p>}
   {point&&<p>Измените итоговую координату для перехода к ручному вводу.</p>}
  </>}
  <p>Координаты точки оси заданы в системе ведущего вхождения.</p>
  {displayed?.map((value,index)=><ParameterField key={index} label={`Точка оси ${'XYZ'[index]} (мм)`} icon="length"
   value={value} error={validateNumber(value.replace(',', '.'),hingePivotRules)} onChange={value=>{
    const next:HingePivotValues = [...displayed];
    next[index] = value;
    onChange(next);
   }}/>)}
 </div>;
}
