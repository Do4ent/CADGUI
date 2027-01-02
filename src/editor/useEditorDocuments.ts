import {cylinderReference} from '../documents/cylinderMateLinks';
import {verifyParametricBodies} from '../kernel/verifyParametricBodies';
import {terminalModifiers} from '../sketch/cutGraph';
import type {ChooseSplitFace} from '../documents/rebuildPlanarMates';
import {assertAssemblyPlanarFaceSource,captureAssemblyPlanarFaceReference,resolveAssemblyPlanarFaceReference,type InspectPlanarFaces} from '../documents/assemblyFaceReferences';
import {verifyImportedPlanarMates} from '../documents/assemblyPlanarMateImport';
import {coaxialMateTransform} from '../documents/coaxialMateTransform';
import {planarMateTransform} from '../documents/planarMateTransform';
import {sliderAssemblyMateFromPoses,validAngularLimits,type AngularLimits,validAxialLimits,type AxialLimits,validMateAngle,validAxialOffset,hingeAssemblyMateFromPoses,angularAssemblyMateFromPoses,distanceAssemblyMateFromPoses,fixedAssemblyMateFromPoses,validateAssemblyMates,type AssemblyMate,type MateParameter} from '../documents/assemblyMates';
import {validateAssemblyInstances,type AssemblyInstance} from '../documents/assemblyInstances';
import {detachAssemblyInstance,pruneAssemblyMates,resolveAssemblyHierarchy,validateAssemblyGroups,type AssemblyGroup} from '../documents/assemblyHierarchy';
import {WorkspacePersistence} from './workspacePersistence';
import {createSketchModelState,validateSketchModelState,validateSketchReferences,pruneSketchExtrusions,ownedSketchBodyIds} from '../sketch/model';
import type {SketchModelState} from '../sketch/types';
import {LEGACY_EXACT_KERNEL_VERSION,createExactModelState,validateExactModelState,type ExactModelState} from '../kernel/model';
import {useEffect,useState,useRef,type Dispatch,type SetStateAction} from 'react';
import {sceneSchema,createDocument,parseDocument,serializeDocument,validateDocument,validateItems,validateSceneAnnotationReferences,type CadDocument,type CadItem} from '../documents/documentModel';
import {validateModelAnnotationState,type ModelAnnotationState} from '../modelAnnotations/model';
import {validateDrawingDocument} from '../drawing/model';
import {type DrawingDocument} from '../drawing/types';
import {type SelectionState} from '../selection/selectionModel';

type SceneSnapshot=Pick<CadDocument,'assemblyGroups'|'assemblyFixedMates'|'assemblyInstances'|'items'|'modelAnnotations'|'exactModel'|'sketchModel'>;
type EditorTab={document:CadDocument;saved:string|null;history:SceneSnapshot[];future:SceneSnapshot[];selection:SelectionState;drawingHistory:DrawingDocument[];drawingFuture:DrawingDocument[];drawingSelection:string[]};
type Workspace={tabs:EditorTab[];activeId:string;recoveryError:string|null;recoveryCanResume:boolean;recoveryPending:boolean};
const fingerprint=(doc:CadDocument)=>JSON.stringify([doc.name,doc.items,doc.drawing,doc.modelAnnotations,doc.exactModel,doc.sketchModel,...(doc.assemblyInstances===undefined?[]:[doc.assemblyInstances]),...(doc.assemblyFixedMates===undefined?[]:[{assemblyFixedMates:doc.assemblyFixedMates}]),...(doc.assemblyGroups===undefined?[]:[{assemblyGroups:doc.assemblyGroups}])]);
const makeTab=(document:CadDocument,saved:string|null=null):EditorTab=>({document,saved,history:[],future:[],drawingHistory:[],drawingFuture:[],drawingSelection:[],selection:{selectedIds:[],anchorId:null}});
const isDirty=(tab:EditorTab)=>tab.saved!==fingerprint(tab.document);

function needsFeatureRebuild({document}:EditorTab):boolean{
 const {cuts,suppressedFeatures}=document.sketchModel;
 if(document.assemblyFixedMates?.some(m=>'coaxial' in m&&m.cylinderFaces))return true;
 if(document.exactModel.bodies.some(body=>body.tube||body.sheetMetal||body.sheetZ||body.sheetStrip||body.surface||body.tubeRoute))return true;
 if(terminalModifiers(document.sketchModel).length)return true;
 return cuts?.some(cut=>cut.targetCap!==undefined&&!suppressedFeatures?.some(record=>record.featureId===cut.id))??false;
}

/** Rebuild a detached snapshot before making any restored geometry current. */
async function rebuildRecoveredTabs(source:Workspace):Promise<EditorTab[]>{
 const {rebuildSketchBodies}=await import('../sketch/rebuild');
 const {kernelClient}=await import('../kernel/client');
 const tabs:EditorTab[]=[];
 for(const tab of source.tabs){
  if(!needsFeatureRebuild(tab)){tabs.push(tab);continue;}
  await verifyParametricBodies(tab.document.exactModel,request=>kernelClient.execute(request));
  const exactModel=await rebuildSketchBodies(tab.document.sketchModel,tab.document.exactModel);
  const document=validateDocument({...tab.document,exactModel});
  await verifyImportedPlanarMates(document,brep=>kernelClient.inspectPlanarFaces(brep));
  tabs.push({...tab,document,saved:isDirty(tab)?tab.saved:fingerprint(document)});
 }
 return tabs;
}

/** Upgrade old clean fingerprints while leaving old dirty tabs dirty. */
function restoreTab(raw:unknown,saved:unknown):EditorTab{
 const document=parseDocument(JSON.stringify(raw));
 let migratedSaved=typeof saved==='string'?saved:null;
 const version=(raw as {schemaVersion?:unknown})?.schemaVersion;
 const oldLength=version===1?2:version===2?3:version===3?4:version===4?5:undefined;
 if(typeof saved==='string'&&(oldLength!==undefined||saved.includes(LEGACY_EXACT_KERNEL_VERSION))){
  try{
   const old=JSON.parse(saved);
   if(Array.isArray(old)){
    let changed=false;
    if(old[4]?.kernelVersion===LEGACY_EXACT_KERNEL_VERSION){
     old[4]=validateExactModelState(old[4]);
     changed=true;
    }
    if(oldLength!==undefined&&old.length===oldLength){
     if(version===1)old.push(document.drawing);
     if(version===1||version===2)old.push(document.modelAnnotations);
     if(version!==4)old.push(createExactModelState());
     old.push(createSketchModelState());
     changed=true;
    }
    if(changed)migratedSaved=JSON.stringify(old);
   }
  }catch{/* Corrupt saved marker remains dirty. */}
 }
 return makeTab(document,migratedSaved);
}
function decodeWorkspace(raw:string):Workspace{
 const data=JSON.parse(raw);
 if(data.version!==1||!Array.isArray(data.tabs)||!data.tabs.length)throw Error('Unsupported workspace');
 const tabs:EditorTab[]=data.tabs.map((tab:{document:unknown;saved:unknown})=>restoreTab(tab.document,tab.saved));
 if(new Set(tabs.map(t=>t.document.id)).size!==tabs.length)throw Error('Duplicate document identifiers');
 return {tabs,activeId:tabs.some(t=>t.document.id===data.activeId)?data.activeId:tabs[0].document.id,recoveryError:null,recoveryCanResume:false,recoveryPending:false};
}
function encodeWorkspace(workspace: Workspace) {
 return JSON.stringify({version:1,activeId:workspace.activeId,tabs:workspace.tabs.map(t=>({document:t.document,saved:t.saved}))});
}
function loadWorkspace(initial:()=>CadItem[], persistence: WorkspacePersistence):Workspace{
 const loaded=restoreWorkspace(initial,persistence);
 if(persistence.interrupted&&(!loaded.recoveryError||loaded.recoveryCanResume)){
  return {...loaded,recoveryCanResume:true,recoveryError:'Перенос вкладок в IndexedDB не завершён. Проверьте локальные данные перед возобновлением автосохранения.'};
 }
 return persistence.unavailable?{...loaded,recoveryCanResume:false,
  recoveryError:'Хранилище IndexedDB недоступно или запись отсутствует. Открыта локальная копия, если она доступна. Автосохранение отключено. Экспортируйте документы в JSON.'}:loaded;
}
function restoreWorkspace(initial:()=>CadItem[], persistence: WorkspacePersistence):Workspace{
 const recovered=(()=>{try{return persistence.read(decodeWorkspace)}catch{return {status:'unrecoverable' as const,value:null}}})();
 if(recovered.status==='primary'||recovered.status==='backup'){
  const workspace={...recovered.value,recoveryPending:recovered.value.tabs.some(needsFeatureRebuild)};
  return recovered.status==='primary'?workspace:{...workspace,recoveryCanResume:true,recoveryError:'Вкладки восстановлены из резервной записи. Автоматическое сохранение отключено, чтобы не перезаписать исходные данные. Экспортируйте восстановленные документы в JSON.'};
 }
 if(recovered.status==='unrecoverable'){
  const document={...createDocument(crypto.randomUUID(),'Восстановленный документ'),items:initial()};
  return {tabs:[makeTab(document)],activeId:document.id,recoveryError:'Не удалось открыть сохранённые вкладки. Исходные данные сохранены в хранилище; автоматическое сохранение вкладок отключено.',recoveryCanResume:false,recoveryPending:false};
 }
 const document={...createDocument(crypto.randomUUID(),'Редуктор.asm'),items:initial()};
 const tab=makeTab(document);tab.selection={selectedIds:document.items.some(i=>i.id==='gear2')?['gear2']:[],anchorId:document.items.some(i=>i.id==='gear2')?'gear2':null};
 return {tabs:[tab],activeId:document.id,recoveryError:null,recoveryCanResume:false,recoveryPending:false};
}
/** Each tab retains its own scene, selection and undo stacks during the session. */
export function useEditorDocuments(initial:()=>CadItem[], persistence = new WorkspacePersistence(null)){
 const [workspace,setWorkspace]=useState(()=>loadWorkspace(initial,persistence));
 const currentWorkspace=useRef(workspace);currentWorkspace.current=workspace;
 const active=workspace.tabs.find(t=>t.document.id===workspace.activeId)!;
 const updateActive=(update:(tab:EditorTab)=>EditorTab)=>setWorkspace(w=>({...w,tabs:w.tabs.map(t=>t.document.id===w.activeId?update(t):t)}));
 function setter<K extends 'selection'|'drawingSelection'>(key:K):Dispatch<SetStateAction<EditorTab[K]>>{
  return value=>updateActive(tab=>({...tab,[key]:typeof value==='function'?(value as (v:EditorTab[K])=>EditorTab[K])(tab[key]):value}));
 }

 const sceneSnapshot=(document:CadDocument):SceneSnapshot=>({assemblyGroups:document.assemblyGroups,assemblyFixedMates:document.assemblyFixedMates,assemblyInstances:document.assemblyInstances,items:document.items,modelAnnotations:document.modelAnnotations,exactModel:document.exactModel,sketchModel:document.sketchModel});
 const guardScene=(update:(tab:EditorTab)=>EditorTab)=>setWorkspace(workspace=>{
  if(workspace.activeId!==active.document.id)return workspace;
  const source=workspace.tabs.find(tab=>tab.document.id===active.document.id);
  if(!source||Object.keys(sceneSnapshot(active.document)).some(key=>source.document[key as keyof SceneSnapshot]!==active.document[key as keyof SceneSnapshot]))return workspace;
  const next=update(source);if(next===source)return workspace;
  return {...workspace,tabs:workspace.tabs.map(tab=>tab===source?next:tab)};
 });
 const assemblySources=(exact:ExactModelState,sketch:SketchModelState)=>new Set([...exact.bodies.map(body=>body.id),...ownedSketchBodyIds(sketch)]);
 const commitScene=(items:CadItem[],modelAnnotations:ModelAnnotationState,exactModel:ExactModelState=active.document.exactModel,sketchModel:SketchModelState=active.document.sketchModel,requested=active.document.assemblyInstances,requestedMates=active.document.assemblyFixedMates,assemblyGroups=active.document.assemblyGroups)=>{
  const sources=assemblySources(exactModel,sketchModel);
  let assemblyInstances=requested?.filter(instance=>sources.has(instance.sourceBodyId));
  let assemblyFixedMates=requestedMates;
  if(assemblyFixedMates!==undefined){
   if(assemblyFixedMates===active.document.assemblyFixedMates){
    const pruned=pruneAssemblyMates(active.document.assemblyInstances??[],assemblyInstances??[],active.document.assemblyGroups??[],assemblyFixedMates);
    assemblyInstances=assemblyInstances===undefined?undefined:pruned.placements;
    assemblyFixedMates=pruned.mates;
   }
   validateAssemblyMates(assemblyFixedMates);
   const faceSources = {instances:assemblyInstances??[],bodies:exactModel.bodies};
   for (const mate of assemblyFixedMates) {
    if ('coaxial' in mate && mate.cylinderFaces) {
     assertAssemblyPlanarFaceSource(faceSources,mate.cylinderFaces.leader,'cylindrical');
     assertAssemblyPlanarFaceSource(faceSources,mate.cylinderFaces.follower,'cylindrical');
    }
    if (!('leaderFace' in mate)) continue;
    assertAssemblyPlanarFaceSource(faceSources,mate.leaderFace);
    assertAssemblyPlanarFaceSource(faceSources,mate.followerFace);
   }
  }
  resolveAssemblyHierarchy(assemblyInstances??[],assemblyGroups??[],assemblyFixedMates??[]);
  const snapshot={assemblyGroups,assemblyFixedMates,assemblyInstances,items,modelAnnotations,exactModel,sketchModel};
  guardScene(tab=> JSON.stringify(sceneSnapshot(tab.document))===JSON.stringify(snapshot) ? tab :
    {...tab,document:restoreScene(tab.document,snapshot),history:[...tab.history.slice(-49),sceneSnapshot(tab.document)],future:[]});
 };
 const setAssemblyInstances=(next:AssemblyInstance[])=>{
  const {items,modelAnnotations,exactModel,sketchModel,assemblyInstances,assemblyFixedMates}=active.document;
  const validated=validateAssemblyInstances(next,assemblySources(exactModel,sketchModel));
  const followers=new Set(assemblyFixedMates?.map(mate=>mate.followerId));
  const mated=new Set(assemblyFixedMates?.flatMap(mate=>[mate.leaderId,mate.followerId]));
  for(const instance of validated){
   const previous=assemblyInstances?.find(item=>item.id===instance.id);
   if(previous&&mated.has(instance.id)&&previous.parentId!==instance.parentId)throw Error('Сначала отсоедините сопряжение вхождения');
   if(previous&&followers.has(instance.id)&&JSON.stringify([previous.position,previous.rotation])!==JSON.stringify([instance.position,instance.rotation]))throw Error('Сначала отсоедините ведомое вхождение');
  }
  commitScene(items,modelAnnotations,exactModel,sketchModel,validated);
 };
 const setAssemblyGroups=(next:AssemblyGroup[])=>{
  const {items,modelAnnotations,exactModel,sketchModel,assemblyInstances,assemblyFixedMates}=active.document;
  commitScene(items,modelAnnotations,exactModel,sketchModel,assemblyInstances,assemblyFixedMates,validateAssemblyGroups(next));
 };
 const attachAssemblyMate=(leaderId:string,followerId:string,parameter?:MateParameter)=>{
  const {items,modelAnnotations,exactModel,sketchModel,assemblyInstances,assemblyFixedMates=[]}=active.document;
  const {world}=resolveAssemblyHierarchy(assemblyInstances??[],active.document.assemblyGroups??[],assemblyFixedMates);
  if(parameter?.kind==='coaxial') throw Error('Для соосности выберите две цилиндрические грани');
  const createMate = parameter?.kind === 'angular' ? angularAssemblyMateFromPoses : distanceAssemblyMateFromPoses;
  const mate = !parameter ? fixedAssemblyMateFromPoses(world,leaderId,followerId)
    : parameter.kind === 'slider' ? sliderAssemblyMateFromPoses(world,leaderId,followerId,parameter.value,parameter.axis,parameter.axialLimits??undefined)
    : parameter.kind === 'hinge' ? hingeAssemblyMateFromPoses(world,leaderId,followerId,parameter.value,parameter.axis,parameter.pivot,parameter.angularLimits??undefined)
    : createMate(world,leaderId,followerId,parameter.value);
  commitScene(items,modelAnnotations,exactModel,sketchModel,assemblyInstances,[...assemblyFixedMates,mate]);
 };
 const attachAssemblyFaceMate=async(leaderId:string,followerId:string,leaderFaceIndex:number,followerFaceIndex:number,inspect:InspectPlanarFaces,signal:AbortSignal,kind:'planar'|'coaxial'='planar',axialOffset=0,coaxialAngle=0,axialLimits?:AxialLimits,angularLimits?:AngularLimits,linkCylinders=false)=>{
  const {items,modelAnnotations,exactModel,sketchModel,assemblyInstances,assemblyGroups,assemblyFixedMates=[]}=active.document;
  const sources = {instances:assemblyInstances??[],bodies:exactModel.bodies};
  const inspections = new Map<string, ReturnType<InspectPlanarFaces>>();
  const inspectSnapshot: InspectPlanarFaces = brep => {
   const cached = inspections.get(brep);
   if (cached) return cached;
   const pending = inspect(brep);
   inspections.set(brep,pending);
   return pending;
  };
  const {world} = resolveAssemblyHierarchy(sources.instances,assemblyGroups??[],assemblyFixedMates);
  const cylinder = async (id:string,index:number) => {
   const instance=sources.instances.find(item=>item.id===id);
   const body=sources.bodies.find(item=>item.id===instance?.sourceBodyId);
   if(!body || !Number.isSafeInteger(index) || index<0) throw Error('Цилиндрическая грань недоступна');
   const catalog=await inspectSnapshot(body.brep);
   const matches=catalog.cylinders?.filter(item=>item.faceIndex===index);
   const face=matches?.length===1?matches[0]:undefined;
   if(catalog.kind!=='planar-faces'||catalog.brep!==body.brep || !face) throw Error('Цилиндрическая грань недоступна');
   return face;
  };
  let mate:AssemblyMate;
  if(kind==='coaxial'){
   if(axialLimits!==undefined && !validAxialLimits(axialLimits,axialOffset)) throw Error('Недопустимые пределы осевого хода');
   if(angularLimits!==undefined && !validAngularLimits(angularLimits,coaxialAngle)) throw Error('Недопустимые пределы угла поворота');
   const stops={
    ...(axialLimits ? {axialLimits:structuredClone(axialLimits)} : {}),
    ...(angularLimits ? {angularLimits:structuredClone(angularLimits)} : {}),
   };
   if(!validMateAngle(coaxialAngle)) throw Error('Некорректный угол поворота');
   if(!validAxialOffset(axialOffset)) throw Error('Некорректное осевое смещение');
   const [first,second]=await Promise.all([cylinder(leaderId,leaderFaceIndex),cylinder(followerId,followerFaceIndex)]);
   const pose=coaxialMateTransform(world.get(leaderId)!,world.get(followerId)!,first,second);
   // The geometric solver may flip its target for the shortest rotation.
   // Preserve the leader's original direction for signed offset edits.
   mate={leaderId,followerId,coaxial:true,...pose,coaxialAxis:[...first.direction],axialOffset,
    coaxialPivot:[...first.origin],coaxialAngle,...stops,
    ...(linkCylinders?{cylinderFaces:{
     leader:cylinderReference(sources,leaderId,leaderFaceIndex),
     follower:cylinderReference(sources,followerId,followerFaceIndex),
    }}:{})};
  }else{
   const [leaderFace,followerFace] = await Promise.all([
    captureAssemblyPlanarFaceReference(sources,leaderId,leaderFaceIndex,inspectSnapshot),
    captureAssemblyPlanarFaceReference(sources,followerId,followerFaceIndex,inspectSnapshot),
   ]);
   const [leaderPlane,followerPlane] = await Promise.all([
    resolveAssemblyPlanarFaceReference(sources,leaderFace,inspectSnapshot),
    resolveAssemblyPlanarFaceReference(sources,followerFace,inspectSnapshot),
   ]);
   if (leaderPlane.status!=='resolved' || followerPlane.status!=='resolved') throw Error('Плоская грань недоступна');
   const pose = planarMateTransform(world.get(leaderId)!,world.get(followerId)!,leaderPlane.face,followerPlane.face);
   mate = {leaderId,followerId,translation:pose.position,quaternion:pose.quaternion,leaderFace,followerFace};
  }
  const current = currentWorkspace.current;
  if (signal.aborted || current.activeId!==active.document.id ||
      current.tabs.find(tab=>tab.document.id===current.activeId)?.document!==active.document) {
   throw Error('Документ изменился. Выберите грани заново.');
  }
  commitScene(items,modelAnnotations,exactModel,sketchModel,assemblyInstances,[...assemblyFixedMates,mate]);
 };
 const setAssemblyMateParameter=(followerId:string,parameter:MateParameter)=>{
  const {items,modelAnnotations,exactModel,sketchModel,assemblyInstances,assemblyFixedMates=[]}=active.document;
  const mate = assemblyFixedMates.find(item => item.followerId === followerId);
  if (!mate) throw Error('Сопряжение не найдено');
  const changed = parameter.kind === 'angular' && 'angle' in mate ? {...mate,angle:parameter.value}
    : parameter.kind === 'coaxial' && 'coaxial' in mate && mate.coaxialAxis && validAxialOffset(parameter.value)
      && (parameter.coaxialAngle===undefined || (mate.coaxialPivot && validMateAngle(parameter.coaxialAngle)))
      ? {...mate,axialOffset:parameter.value,
         ...(parameter.coaxialAngle===undefined ? {} : {coaxialAngle:parameter.coaxialAngle})}
    : parameter.kind === 'slider' && 'sliderAxis' in mate && validAxialOffset(parameter.value) ? {
       ...mate,sliderOffset:parameter.value,
       ...(parameter.axis===undefined ? {} : {sliderAxis:structuredClone(parameter.axis)}),
      }
    : parameter.kind === 'hinge' && 'hingeAngle' in mate ? {
       ...mate,hingeAngle:parameter.value,
       ...(parameter.axis === undefined ? {} : {hingeAxis:structuredClone(parameter.axis)}),
       ...(parameter.pivot === undefined ? {} : {hingePivot:structuredClone(parameter.pivot)}),
      }
    : parameter.kind === 'distance' && 'distance' in mate ? {...mate,distance:parameter.value} : undefined;
  if (!changed) throw Error('Неверный параметр сопряжения');
  if('hingeAngle' in changed || 'coaxial' in changed){
   // Omission preserves the active stops. Only an explicit null removes them.
   if(parameter.angularLimits===null) delete changed.angularLimits;
   else if(parameter.angularLimits!==undefined) changed.angularLimits=structuredClone(parameter.angularLimits);
   const angle='hingeAngle' in changed ? changed.hingeAngle : changed.coaxialAngle;
   if(changed.angularLimits!==undefined && !validAngularLimits(changed.angularLimits,angle)){
    throw Error('Недопустимые пределы угла поворота');
   }
  }
  if('sliderAxis' in changed || 'coaxial' in changed){
   if(parameter.axialLimits===null) delete changed.axialLimits;
   else if(parameter.axialLimits!==undefined) changed.axialLimits=structuredClone(parameter.axialLimits);
   if(changed.axialLimits!==undefined && !validAxialLimits(changed.axialLimits,parameter.value)){
    throw Error('Недопустимые пределы осевого хода');
   }
  }
  commitScene(items,modelAnnotations,exactModel,sketchModel,assemblyInstances,assemblyFixedMates.map(item => item === mate ? changed : item));
 };
 const applyMechanism=(mates:AssemblyMate[])=>{
  const doc=active.document;
  const current=currentWorkspace.current;
  if(current.activeId!==doc.id||current.tabs.find(tab=>tab.document.id===doc.id)?.document!==doc){
   throw Error('Документ изменился. Повторите перемещение.');
  }
  commitScene(doc.items,doc.modelAnnotations,doc.exactModel,doc.sketchModel,doc.assemblyInstances,mates);
 };
 const detachAssemblyMate=(followerId:string)=>{
  const {items,modelAnnotations,exactModel,sketchModel,assemblyInstances,assemblyFixedMates=[]}=active.document;
  if(!assemblyInstances||!assemblyFixedMates.some(mate=>mate.followerId===followerId))throw Error('Сопряжение не найдено');
  const {world}=resolveAssemblyHierarchy(assemblyInstances,active.document.assemblyGroups??[],assemblyFixedMates);
  const instances=assemblyInstances.map(instance=>instance.id===followerId?detachAssemblyInstance(instance,world):instance);
  commitScene(items,modelAnnotations,exactModel,sketchModel,instances,assemblyFixedMates.filter(mate=>mate.followerId!==followerId));
 };
 const changeScene=(nextItems:CadItem[],_label?:string)=>{
  const items=validateItems(nextItems);validateSceneAnnotationReferences(items,active.document.modelAnnotations);commitScene(items,active.document.modelAnnotations);
 };
 const setModelAnnotations=(next:ModelAnnotationState,_label?:string)=>{
  const annotations=validateModelAnnotationState(next);validateSceneAnnotationReferences(active.document.items,annotations);commitScene(active.document.items,annotations);
 };
 const setSketchModel=(next:SketchModelState,nextExact:ExactModelState,_label?:string,current=()=>true,choose?:ChooseSplitFace)=>{
  const sketch=validateSketchModelState(next),exact=validateExactModelState(nextExact);
  const oldOwned=new Set(ownedSketchBodyIds(active.document.sketchModel));
  const existing=new Set(active.document.exactModel.bodies.map(body=>body.id));
  for(const bodyId of ownedSketchBodyIds(sketch))if(existing.has(bodyId)&&!oldOwned.has(bodyId))throw Error('Идентификатор результата занят независимым телом');
  validateSketchReferences(sketch,exact);
  const doc=active.document;
  const {assemblyInstances:instances=[],assemblyFixedMates:mates=[],assemblyGroups:groups=[]}=doc;
  const bodies=new Map(exact.bodies.map(body=>[body.id,body.brep]));
  const changed=new Set(doc.exactModel.bodies.filter(body=>bodies.get(body.id)!==body.brep).map(body=>body.id));
  if(!mates.some(mate=>{
   if('leaderFace' in mate)return changed.has(mate.leaderFace.sourceBodyId)||changed.has(mate.followerFace.sourceBodyId);
   if('coaxial' in mate&&mate.cylinderFaces)return changed.has(mate.cylinderFaces.leader.sourceBodyId)||changed.has(mate.cylinderFaces.follower.sourceBodyId);
   return false;
  })){
   return commitScene(doc.items,doc.modelAnnotations,exact,sketch);
  }
  const sources=assemblySources(exact,sketch);
  const kept=pruneAssemblyMates(instances,instances.filter(i=>sources.has(i.sourceBodyId)),groups,mates);
  return (async()=>{
   const [{rebuildPlanarMates},{kernelClient}]=await Promise.all([
    import('../documents/rebuildPlanarMates'),import('../kernel/client'),
   ]);
   const updated=await rebuildPlanarMates(doc,sketch,exact,kept.mates,kernelClient,choose);
   if(!current())return;
   const workspace=currentWorkspace.current;
   if(workspace.activeId!==doc.id||workspace.tabs.find(tab=>tab.document.id===doc.id)?.document!==doc){
    throw Error('Документ изменился. Повторите перестроение.');
   }
   commitScene(doc.items,doc.modelAnnotations,exact,sketch,kept.placements,updated);
  })();
 };
 const bodyDependencies=(state:SketchModelState)=>[
  ...terminalModifiers(state).map(feature=>({id:feature.id,inputs:[feature.sourceBodyId]})),
  ...(state.cuts??[]).map(feature=>({id:feature.id,inputs:[feature.targetBodyId]})),
  ...[...(state.fusions??[]),...(state.bodyBooleans??[])].map(feature=>({id:feature.id,inputs:[feature.aBodyId,feature.bBodyId]}))
 ];
 const setExactModel=(next:ExactModelState,_label?:string,current=()=>true,choose?:ChooseSplitFace)=>{
  let exact=validateExactModelState(next);
  const remaining=new Set(exact.bodies.map(body=>body.id));
  const owned=new Set(ownedSketchBodyIds(active.document.sketchModel));
  const targets=new Set(bodyDependencies(active.document.sketchModel).flatMap(feature=>feature.inputs));
  for(const body of exact.bodies){
   const previous=active.document.exactModel.bodies.find(old=>old.id===body.id);
   if((owned.has(body.id)||targets.has(body.id))&&previous&&previous.brep!==body.brep)throw Error('Тело связано с эскизом: используйте перестроение эскиза (setSketchModel)');
  }
  const removed=active.document.exactModel.bodies.filter(body=>!remaining.has(body.id)).map(body=>body.id);
  const sketch=pruneSketchExtrusions(active.document.sketchModel,removed);
  const retainedOwned=new Set(ownedSketchBodyIds(sketch));
  const retainedFeatures=new Set(bodyDependencies(sketch).map(feature=>feature.id));
  const suppressed=new Set(sketch.suppressedFeatures?.map(record=>record.featureId));
  const previouslySuppressed=new Set(active.document.sketchModel.suppressedFeatures?.map(record=>record.featureId));
  const consumedTargets=new Set(bodyDependencies(sketch).filter(feature=>!suppressed.has(feature.id)).flatMap(feature=>feature.inputs));
  const revealTargets=new Set(bodyDependencies(active.document.sketchModel).filter(feature=>!previouslySuppressed.has(feature.id)&&!retainedFeatures.has(feature.id)).flatMap(feature=>feature.inputs).filter(id=>!consumedTargets.has(id)));
  exact={...exact,bodies:exact.bodies.filter(body=>!owned.has(body.id)||retainedOwned.has(body.id)).map(body=>revealTargets.has(body.id)?{...body,visible:true}:body)};
  const linkedChange=active.document.assemblyFixedMates?.some(mate=>
   'coaxial' in mate&&mate.cylinderFaces&&[mate.cylinderFaces.leader,mate.cylinderFaces.follower].some(ref=>{
    const body=exact.bodies.find(item=>item.id===ref.sourceBodyId);
    return body&&body.brep!==active.document.exactModel.bodies.find(item=>item.id===ref.sourceBodyId)?.brep;
   }));
  if(linkedChange)return setSketchModel(sketch,exact,_label,()=>{
   if(!current())throw Error('Документ изменился. Повторите перестроение.');
   return true;
  },choose);
  validateSketchReferences(sketch,exact);commitScene(active.document.items,active.document.modelAnnotations,exact,sketch);
 };
 // Compatibility for old split-history scene callers. New code uses changeScene/modelUndo/modelRedo.
 const setItems:Dispatch<SetStateAction<CadItem[]>>=value=>{
  const items=validateItems(typeof value==='function'?value(active.document.items):value);
  validateSceneAnnotationReferences(items,active.document.modelAnnotations);
  guardScene(tab=>({...tab,document:{...tab.document,items,modifiedAt:new Date().toISOString()}}));
 };
 function legacyHistorySetter(key:'history'|'future'):Dispatch<SetStateAction<CadItem[][]>>{
  return value=>guardScene(tab=>{
   const old=tab[key].map(snapshot=>snapshot.items);
   const items=typeof value==='function'?value(old):value;
   const snapshots=items.map(list=>tab[key].find(snapshot=>snapshot.items===list)??{...sceneSnapshot(tab.document),items:validateItems(list)});
   return {...tab,[key]:snapshots};
  });
 }
 const restoreScene=(document:CadDocument,snapshot:SceneSnapshot):CadDocument=>{
  const {assemblyGroups: _oldGroups,assemblyInstances: _oldInstances,assemblyFixedMates: _oldMates,...previous}=document;
  const {assemblyGroups,assemblyInstances,assemblyFixedMates,...replacement}=snapshot;
  return {...previous,...replacement,schemaVersion:sceneSchema(replacement.exactModel,assemblyFixedMates,replacement.sketchModel,assemblyInstances),...(assemblyGroups===undefined?{}:{assemblyGroups}),...(assemblyInstances===undefined?{}:{assemblyInstances}),...(assemblyFixedMates===undefined?{}:{assemblyFixedMates}),modifiedAt:new Date().toISOString()};
 };
 const modelUndo=()=>guardScene(tab=>{
  const previous=tab.history.at(-1);if(!previous)return tab;
  return {...tab,document:restoreScene(tab.document,previous),history:tab.history.slice(0,-1),future:[...tab.future,sceneSnapshot(tab.document)],selection:{selectedIds:[],anchorId:null}};
 });
 const modelRedo=()=>guardScene(tab=>{
  const next=tab.future.at(-1);if(!next)return tab;
  return {...tab,document:restoreScene(tab.document,next),history:[...tab.history,sceneSnapshot(tab.document)],future:tab.future.slice(0,-1),selection:{selectedIds:[],anchorId:null}};
 });

 const setDrawing=(next:DrawingDocument,_label?:string)=>{
  // Validate before entering React's updater: errors leave history and autosave untouched.
  const drawing=validateDrawingDocument(next);
  const sourceId=active.document.id;
  const sourceDrawing=active.document.drawing;
  setWorkspace(workspace=>{
   // A delayed import must never target a newly active tab or overwrite newer work.
   if(workspace.activeId!==sourceId)return workspace;
   const source=workspace.tabs.find(tab=>tab.document.id===sourceId);
   if(!source||source.document.drawing!==sourceDrawing)return workspace;
   if(JSON.stringify(sourceDrawing)===JSON.stringify(drawing))return workspace;
   return {...workspace,tabs:workspace.tabs.map(tab=>tab.document.id!==sourceId?tab:{...tab,
    document:{...tab.document,drawing,modifiedAt:new Date().toISOString()},
    drawingHistory:[...tab.drawingHistory.slice(-49),sourceDrawing],drawingFuture:[]})};
  });
 };
 const drawingUndo=()=>updateActive(tab=>{
  const drawing=tab.drawingHistory.at(-1);if(!drawing)return tab;
  return {...tab,document:{...tab.document,drawing,modifiedAt:new Date().toISOString()},drawingHistory:tab.drawingHistory.slice(0,-1),drawingFuture:[...tab.drawingFuture,tab.document.drawing],drawingSelection:[]};
 });
 const drawingRedo=()=>updateActive(tab=>{
  const drawing=tab.drawingFuture.at(-1);if(!drawing)return tab;
  return {...tab,document:{...tab.document,drawing,modifiedAt:new Date().toISOString()},drawingHistory:[...tab.drawingHistory,tab.document.drawing],drawingFuture:tab.drawingFuture.slice(0,-1),drawingSelection:[]};
 });
 const resumeRecovery=()=>{
  const source=currentWorkspace.current;
  if(source.recoveryPending||!source.recoveryCanResume||!source.recoveryError||persistence.busy)return;
  const success=()=>setWorkspace(current=>({...current,recoveryError:null,recoveryCanResume:false}));
  const failed=(error:unknown,asyncWrite=false)=>{
   const detail=error instanceof Error&&!asyncWrite?error.message:'Не удалось прочитать или сохранить архив исходных данных.';
   setWorkspace(current=>({...current,recoveryError:'Автосохранение не возобновлено. '+detail,recoveryCanResume:true}));
  };
  try{
   const pending=persistence.save(encodeWorkspace(source),decodeWorkspace,true);
   if(pending){
    setWorkspace(current=>({...current,recoveryCanResume:false}));
    void pending.then(success,()=>failed(null,true));
   }else success();
  }catch(error){failed(error);}
 };
 const dirty=workspace.tabs.some(isDirty);
 useEffect(()=>{
  if(workspace.recoveryPending){
   let cancelled=false;
   void rebuildRecoveredTabs(workspace).then(tabs=>{
    if(!cancelled)setWorkspace(current=>current===workspace?{...current,tabs,recoveryPending:false}:current);
   },error=>{
    if(cancelled)return;
    const detail=error instanceof Error?error.message:'Неизвестная ошибка геометрического ядра.';
    const hasTubes=workspace.tabs.some(tab=>tab.document.exactModel.bodies.some(body=>body.tube||body.tubeRoute));
    const hasSheets=workspace.tabs.some(tab=>tab.document.exactModel.bodies.some(body=>body.sheetMetal||body.sheetZ||body.sheetStrip));
    const hasSurfaces=workspace.tabs.some(tab=>tab.document.exactModel.bodies.some(body=>body.surface));
    const reason=hasTubes||hasSheets||hasSurfaces?'Не удалось проверить восстановленную геометрию.'+
     (hasTubes?' Параметры труб отключены.':'')+(hasSurfaces?' Параметры поверхностей отключены.':'')+(hasSheets?' Параметры листовых деталей отключены.':''):
     'Не удалось перестроить вырезания с опорой на грань выдавливания.';
    const message=reason+' Доступны сохранённые снимки; исходные записи сохранены, автосохранение отключено. '+detail;
    // The failed batch can include bodies we never reached. Keep snapshots usable
    // without enabling parametric edits from any unverified recipe.
    const tabs=hasTubes||hasSheets||hasSurfaces?workspace.tabs.map(tab=>{
     const exactModel=tab.document.exactModel;
     const bodies=exactModel.bodies.map(({tube,sheetMetal,tubeRoute,sheetZ,sheetStrip,surface,...snapshot})=>surface?{...snapshot,surface:'snapshot' as const}:snapshot);
     return {...tab,document:{...tab.document,schemaVersion:sceneSchema({...exactModel,bodies},tab.document.assemblyFixedMates,tab.document.sketchModel,tab.document.assemblyInstances),exactModel:{...exactModel,bodies}}};
    }):workspace.tabs;
    setWorkspace(current=>current===workspace?{...current,tabs,recoveryPending:false,recoveryCanResume:false,recoveryError:message}:current);
   });
   return ()=>{cancelled=true};
  }
  if(workspace.recoveryError)return;
  const failed=()=>setWorkspace(w=>w.recoveryError?w:{...w,recoveryError:'Автоматическое сохранение недоступно. Экспортируйте документы в JSON.'});
  try{
   const alreadySaving=persistence.busy;
   const pending=persistence.save(encodeWorkspace(workspace),decodeWorkspace);
   if(!alreadySaving)void pending?.catch(failed);
  }catch{failed();}
 },[workspace,persistence]);
 useEffect(()=>{
  const warn=(event:BeforeUnloadEvent)=>{
   if(!dirty&&!persistence.busy)return;
   event.preventDefault();event.returnValue='';
  };
  window.addEventListener('beforeunload',warn);
  return()=>window.removeEventListener('beforeunload',warn);
 },[dirty,persistence]);
 const activate=(id:string)=>setWorkspace(w=>w.tabs.some(t=>t.document.id===id)?{...w,activeId:id}:w);
 const open=(document:CadDocument,saved=true)=>setWorkspace(w=>{
  // Importing the same file must never replace an existing dirty tab.
  const unique=w.tabs.some(t=>t.document.id===document.id)?{...document,id:crypto.randomUUID()}:document;
  return {...w,tabs:[...w.tabs,makeTab(unique,saved?fingerprint(unique):null)],activeId:unique.id};
 });
 const newDocument=()=>open(createDocument(crypto.randomUUID(),'Без имени'),false);
 const close=(id:string)=>setWorkspace(w=>{
  const index=w.tabs.findIndex(t=>t.document.id===id);if(index<0)return w;
  const tabs=w.tabs.filter(t=>t.document.id!==id);
  if(!tabs.length){const doc=createDocument(crypto.randomUUID(),'Без имени');tabs.push(makeTab(doc));}
  return {...w,tabs,activeId:w.activeId===id?tabs[Math.min(index,tabs.length-1)].document.id:w.activeId};
 });
 const exportDocument=()=>({id:active.document.id,json:serializeDocument(active.document),fingerprint:fingerprint(active.document)});
 const markSaved=(snapshot:{id:string;fingerprint:string})=>setWorkspace(w=>({...w,tabs:w.tabs.map(t=>t.document.id===snapshot.id?{...t,saved:snapshot.fingerprint}:t)}));
 return {assemblyGroups:active.document.assemblyGroups,setAssemblyGroups,assemblyInstances:active.document.assemblyInstances,assemblyFixedMates:active.document.assemblyFixedMates,attachAssemblyMate,attachAssemblyFaceMate,setAssemblyMateParameter,applyMechanism,detachAssemblyMate,setAssemblyInstances,sketchModel:active.document.sketchModel,setSketchModel,exactModel:active.document.exactModel,setExactModel,modelAnnotations:active.document.modelAnnotations,setModelAnnotations,changeScene,modelUndo,modelRedo,modelHistoryCount:active.history.length,modelFutureCount:active.future.length,drawing:active.document.drawing,setDrawing,drawingUndo,drawingRedo,drawingHistoryCount:active.drawingHistory.length,drawingFutureCount:active.drawingFuture.length,drawingSelection:active.drawingSelection,setDrawingSelection:setter('drawingSelection'),items:active.document.items,setItems,history:active.history.map(snapshot=>snapshot.items),setHistory:legacyHistorySetter('history'),future:active.future.map(snapshot=>snapshot.items),setFuture:legacyHistorySetter('future'),selection:active.selection,setSelection:setter('selection'),tabs:workspace.tabs.map(t=>({id:t.document.id,name:t.document.name,dirty:isDirty(t)})),activeId:workspace.activeId,document:active.document,recoveryError:workspace.recoveryError,recoveryPending:workspace.recoveryPending,recoveryCanResume:!workspace.recoveryPending&&workspace.recoveryCanResume,resumeRecovery,activate,open,newDocument,close,exportDocument,markSaved};
}
