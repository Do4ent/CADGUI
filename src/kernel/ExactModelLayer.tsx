import {useContext,useEffect,useLayoutEffect,useMemo,useSyncExternalStore} from 'react';
import {AssemblyFraming,useModelFit} from './AssemblyFraming';
import {Html} from '@react-three/drei';
import * as THREE from 'three';
import type {ExactBody,ExactModelState,ExactSelection,KernelBodyResult} from './types';
import {ExactSelectionRuntime,validateInspectionMesh} from './selection';
import type {CanonicalInspection} from './selection';
import {exactFaceRange,exactFaceAtTriangle,matchesFacePickSource,type AssemblyFaceHighlight,type AssemblyViewportFacePick} from '../documents/assemblyViewportFacePick';
import type {AssemblyInstance} from '../documents/assemblyInstances';
import {attachExactPickBVH,visiblePickRaycast} from './exactPickRaycast';
import {MechanismDragContext,useMechanismPointerDown} from './MechanismDrag';
import {InterferenceZoom} from './InterferencePreview';
import {ClearanceDimension,type ClearanceSelection} from './ClearanceDimension';

export {visiblePickRaycast} from './exactPickRaycast';
const bodyRaycast=visiblePickRaycast([]);
const noRaycast=()=>{};

/** OCCT faceGroups describe index ranges, not triangle ranges. IDs are revision-local. */
export function faceAtTriangle(groups:Int32Array,triangle:number):number|null {
 const index=triangle*3;
 for(let i=0;i+2<groups.length;i+=3)if(index>=groups[i]&&index<groups[i]+groups[i+1])return groups[i+2];
 return null;
}
export function createBodyGeometry(result:KernelBodyResult):THREE.BufferGeometry {
 validateInspectionMesh(result);
 const {positions,normals,indices}=result.mesh;
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
 geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3));
 geometry.setIndex(new THREE.BufferAttribute(indices,1));
 geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}
/** Highlight exactly one resolved ordinal range, even when native hashes collide. */
export function faceHighlightGeometry(result:KernelBodyResult,indexStart:number,indexCount:number):THREE.BufferGeometry {
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.BufferAttribute(result.mesh.positions,3));
 geometry.setIndex(new THREE.BufferAttribute(result.mesh.indices.subarray(indexStart,indexStart+indexCount),1));return geometry;
}
export function exactClippingPlanes(section='off',offset=0):THREE.Plane[]{return section==='off'?[]:[new THREE.Plane(section==='XY'?new THREE.Vector3(0,0,-1):section==='XZ'?new THREE.Vector3(0,-1,0):new THREE.Vector3(-1,0,0),offset)];}
export type ExactModelLayerProps={occurrenceView?:{hidden:ReadonlySet<string>;selected?:AssemblyInstance};runtime:ExactSelectionRuntime;renderScope:string;state:ExactModelState;facePick?:AssemblyViewportFacePick|null;faceHighlights?:readonly AssemblyFaceHighlight[];interferencePair?:readonly [string,string];clearance?:ClearanceSelection;interferenceIsolated?:boolean;interferencePreview?:KernelBodyResult;interferenceZoom?:KernelBodyResult;selected:ExactSelection|null;onSelect:(selection:ExactSelection)=>void;section?:string;sectionOffset?:number;wire?:boolean;edges?:boolean};
function BodyMesh({runtime,renderScope,body,record,selected,onSelect,facePick,section,sectionOffset,wire,edges,interferenceIsolated,interferenceZoom}:Omit<ExactModelLayerProps,'state'>&{body:ExactBody;record:CanonicalInspection}){
 const result=record.result!;
 const geometry=useMemo(()=>createBodyGeometry(result),[result]);
 useLayoutEffect(()=>attachExactPickBVH(geometry,result),[geometry,result]);
 const fit=useModelFit();
 const mechanismActive=!!useContext(MechanismDragContext);
 useLayoutEffect(()=>{if(!mechanismActive&&!interferenceIsolated&&!interferenceZoom)fit();},[fit,geometry,mechanismActive]);
 const lines=useMemo(()=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(result.lines,3));return g},[result]);
 const valid=runtime.validate(selected),active=valid?.reference.bodyId===body.id&&runtime.matches(body);
 const face=runtime.selectedFace(body,record,selected);
 const highlight=useMemo(()=>face?faceHighlightGeometry(result,face.indexStart,face.indexCount):null,[result,face?.indexStart,face?.indexCount]);
 useEffect(()=>()=>geometry.dispose(),[geometry]);useEffect(()=>()=>lines.dispose(),[lines]);useEffect(()=>()=>highlight?.dispose(),[highlight]);
 const planes=useMemo(()=>exactClippingPlanes(section,sectionOffset),[section,sectionOffset]);
 const pickRaycast=useMemo(()=>visiblePickRaycast(planes),[planes]);
 return <group userData={{modelGeometry:true,exactBodyId:body.id}}>
  <mesh geometry={geometry} dispose={null} raycast={interferenceIsolated?noRaycast:facePick?pickRaycast:bodyRaycast} onClick={event=>{event.stopPropagation();if(facePick){facePick.report('Выберите грань вхождения, а не исходного тела.');return}const next=event.faceIndex==null?runtime.inspection(body)===record?runtime.captureBody(body.id):null:runtime.captureFace(body,record,event.faceIndex,renderScope);if(next)onSelect(next)}} castShadow receiveShadow>
   <meshStandardMaterial color={active?'#ffb347':body.color} metalness={.42} roughness={.35} wireframe={wire} side={THREE.DoubleSide} clippingPlanes={planes}/>
  </mesh>
  {highlight&&<mesh geometry={highlight} dispose={null} raycast={()=>{}}><meshBasicMaterial color="#ffd477" side={THREE.DoubleSide} clippingPlanes={planes} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1}/></mesh>}
  {(edges||wire)&&result.lines.length>0&&<lineSegments geometry={lines} dispose={null} raycast={()=>{}}><lineBasicMaterial color={active?'#ffdd82':'#243e55'} clippingPlanes={planes}/></lineSegments>}
  <Html style={{pointerEvents:'none'}}><span hidden data-kernel-render-body={body.id} data-exact-body-state="ready" data-exact-body-bounds={JSON.stringify(result.bounds)} data-exact-body-volume={result.volume} data-exact-body-triangles={result.mesh.indices.length/3} data-exact-body-faces={result.topology.faces} data-exact-body-revision={record.bodyRevision} data-exact-mesh-generation={record.generation} data-exact-selected-face={face?.faceId} data-exact-selected-face-group={face?.groupIndex} data-exact-body-units="mm"/></Html>
 </group>;
}
function InspectedBody(props:Omit<ExactModelLayerProps,'state'>&{body:ExactBody}){
 const {body,runtime}=props;
 const version=useSyncExternalStore(runtime.subscribe,runtime.getSnapshot,runtime.getSnapshot);
 const record=runtime.inspection(body);
 // Parent syncs in layout phase; passive subscription/loading cannot bind ahead of it.
 useEffect(()=>{runtime.ensureInspection(body)},[runtime,body.id,body.brep,body.visible,version]);
 if(!body.visible)return null;
 if(record?.status==='ready')return <BodyMesh {...props} record={record}/>;
 return <Html fullscreen style={{display:props.interferenceIsolated?'none':undefined,pointerEvents:'none'}}><div role="status" data-exact-body-status={body.id} style={{position:'absolute',left:8,top:8,color:record?.error?'#c43a3a':'#456',background:'var(--panel,#fff)',padding:4,fontSize:12}}>{record?.error?`${body.name}: ${record.error}`:`${body.name}: расчёт BREP…`}{record?.status==='error'&&<button type="button" style={{pointerEvents:'auto',borderRadius:0,marginLeft:6}} aria-label={`Повторить расчёт ${body.name}`} onClick={event=>{event.stopPropagation();runtime.retryInspection(body)}}>Повторить расчёт</button>}</div></Html>;
}
function Occurrence({occurrenceView,instance,body,runtime,facePick,faceHighlights,interferencePair,clearanceViolation,interferenceIsolated,interferenceZoom,wire,section,sectionOffset}:{
 occurrenceView?:ExactModelLayerProps['occurrenceView'];instance:AssemblyInstance;body:ExactBody;runtime:ExactSelectionRuntime;facePick?:AssemblyViewportFacePick|null;faceHighlights?:readonly AssemblyFaceHighlight[];interferencePair?:ExactModelLayerProps['interferencePair'];clearanceViolation?:boolean;interferenceIsolated?:boolean;interferenceZoom?:KernelBodyResult;wire?:boolean;section?:string;sectionOffset?:number;
}){
 const version=useSyncExternalStore(runtime.subscribe,runtime.getSnapshot,runtime.getSnapshot);
 const record=runtime.inspection(body),result=record?.result;
 useEffect(()=>{runtime.ensureInspection(body,true);},[runtime,body,version]);
 const geometry=useMemo(()=>result?createBodyGeometry(result):null,[result]);
 useLayoutEffect(()=>geometry?attachExactPickBVH(geometry,result):undefined,[geometry,result]);
 const selection=faceHighlights?.find(highlight=>matchesFacePickSource(highlight,instance.id,body));
 const index=selection?.faceIndex;
 const highlight=useMemo(()=>{
  if(!result||record?.sourceBrep!==body.brep||index===undefined)return null;
  const range=exactFaceRange(result.mesh,index,selection?.surface);
  return range?faceHighlightGeometry(result,range.start,range.count):null;
 },[result,record?.sourceBrep,body.brep,index,selection?.surface]);
 useEffect(()=>()=>highlight?.dispose(),[highlight]);

 const planes=useMemo(()=>exactClippingPlanes(section,sectionOffset),[section,sectionOffset]);
 const pickRaycast=useMemo(()=>visiblePickRaycast(planes),[planes]);
 const fit=useModelFit();
 const mechanismDrag=useContext(MechanismDragContext);
 const mechanismActive=!!mechanismDrag;
 const interferenceRole=interferencePair?.[0]===instance.id?'first':interferencePair?.[1]===instance.id?'second':undefined;
 const visible=!!interferenceRole||(!interferenceIsolated&&!occurrenceView?.hidden.has(instance.id));
 const chosen=occurrenceView?.selected?.id===instance.id;
 const startDrag=useMechanismPointerDown(visible&&geometry&&!facePick&&mechanismDrag?.followerId===instance.id?mechanismDrag:null);
 useLayoutEffect(()=>{if(geometry&&!mechanismActive&&!interferenceIsolated&&!interferenceZoom)fit();},[fit,geometry,instance.position,instance.rotation,mechanismActive]);
 useEffect(()=>()=>geometry?.dispose(),[geometry]);
 if(!geometry)return record?.status==='error'&&!body.visible?
  <Html position={instance.position} style={{display:visible?undefined:'none'}}>
   <div role="status">{instance.name}: {record.error} <button type="button" onClick={()=>runtime.retryInspection(body)}>Повторить расчёт</button></div>
  </Html>:null;
 const [x,y,z]=instance.rotation.map(angle=>angle*Math.PI/180);
 const worldQuaternion=new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z,'XYZ')).toArray();
 const interferenceColor=interferenceRole?(clearanceViolation?'#ef2626':interferenceRole==='first'?'#27b3f5':'#f68b36'):undefined;
 return <group visible={visible} position={instance.position} rotation={[x,y,z,'XYZ']} userData={{modelGeometry:true}}>
  <mesh geometry={geometry} dispose={null} raycast={visible&&(facePick||startDrag)?pickRaycast:noRaycast} onPointerDown={startDrag} onClick={facePick?event=>{
   event.stopPropagation();
   if(event.delta>4)return;
   if(!matchesFacePickSource(facePick,instance.id,body)){
    facePick.report('Выбрана грань другого вхождения.');return;
   }
   if(!record||!result||runtime.inspection(body)!==record||record.sourceBrep!==body.brep){
    facePick.report('Сетка исходного тела обновилась. Повторите выбор.');return;
   }
   const faceIndex=event.faceIndex==null?undefined:exactFaceAtTriangle(result.mesh,event.faceIndex,facePick.surface);
   if(faceIndex===undefined){facePick.report(facePick.surface==='cylinder'?'Выберите цилиндрическую грань указанного вхождения.':'Однозначная плоская грань не найдена.');return;}
   facePick.accept(faceIndex);
  }:startDrag?event=>event.stopPropagation():undefined} castShadow receiveShadow>
   <meshStandardMaterial color={interferenceColor??(chosen?'#ffbf47':body.color)} wireframe={wire} clippingPlanes={planes}
    side={THREE.DoubleSide} polygonOffset={interferenceRole==='first'} polygonOffsetFactor={-1} polygonOffsetUnits={-1}/>
  </mesh>
  {/* The base mesh colors visible faces. This pass only tints fragments behind the opaque depth buffer. */}
  {interferenceColor&&<mesh geometry={geometry} raycast={()=>{}}>
   <meshBasicMaterial color={interferenceColor} clippingPlanes={planes} wireframe={wire}
    transparent opacity={.28} depthFunc={THREE.GreaterDepth} depthWrite={false}/>
  </mesh>}
  {/* Coincident faces use the first color and the second occurrence's exact edge lines. */}
  {interferenceRole==='second'&&result&&result.lines.length>0&&<lineSegments raycast={()=>{}} renderOrder={2}>
   <bufferGeometry>
    <bufferAttribute attach="attributes-position" args={[result.lines,3]}/>
   </bufferGeometry>
   <lineBasicMaterial color={interferenceColor} clippingPlanes={planes} transparent depthTest={false} depthWrite={false}/>
  </lineSegments>}
  {highlight&&selection&&<>
   <mesh geometry={highlight} dispose={null} raycast={()=>{}}>
    <meshBasicMaterial color={selection.role==='leader'?'#27b3f5':'#f68b36'} side={THREE.DoubleSide} clippingPlanes={planes}
     polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1}/>
   </mesh>
   <Html style={{pointerEvents:'none'}}><span hidden data-assembly-face-highlight={selection.role}
    data-occurrence-id={instance.id} data-face-index={selection.faceIndex}/></Html>
  </>}
  <Html style={{pointerEvents:'none'}}><span hidden data-assembly-instance={instance.id} data-occurrence-visible={visible} data-occurrence-selected={chosen} data-interference-role={interferenceRole}
   data-interference-isolated={interferenceIsolated&&interferenceRole?true:undefined}
   data-assembly-mesh-generation={record?.generation} data-assembly-position={JSON.stringify(instance.position)}
   data-assembly-rotation={JSON.stringify(instance.rotation)} data-assembly-world-position={JSON.stringify(instance.position)}
   data-assembly-world-quaternion={JSON.stringify(worldQuaternion)}/></Html>
 </group>;
}
function InterferenceMesh({result,section,sectionOffset}:{
 result:KernelBodyResult;section?:string;sectionOffset?:number;
}){
 const geometry=useMemo(()=>createBodyGeometry(result),[result]);
 const planes=useMemo(()=>exactClippingPlanes(section,sectionOffset),[section,sectionOffset]);
 useEffect(()=>()=>geometry.dispose(),[geometry]);
 return <group>
  <mesh geometry={geometry} dispose={null} raycast={noRaycast} renderOrder={4}>
   <meshBasicMaterial color="#ef2626" transparent opacity={.72} depthTest={false} depthWrite={false} clippingPlanes={planes}/>
  </mesh>
  <Html style={{pointerEvents:'none'}}><span hidden data-interference-volume={result.volume}/></Html>
 </group>;
}
export function ExactModelLayer({state,instances=[],interferencePair,clearance,interferenceIsolated,interferencePreview,interferenceZoom,...props}:ExactModelLayerProps & {instances?:readonly AssemblyInstance[]}){
 const planes=useMemo(()=>exactClippingPlanes(props.section,props.sectionOffset),[props.section,props.sectionOffset]);
 const dragging=!!useContext(MechanismDragContext);
 return <AssemblyFraming count={instances.length} suspended={dragging||!!interferenceIsolated||!!interferenceZoom}>
  <group visible={!interferenceIsolated}>
   {state.bodies.map(body=><InspectedBody key={body.id} body={body} interferenceIsolated={interferenceIsolated} interferenceZoom={interferenceZoom} {...props}/>)}
  </group>
  {instances.map(instance=>{
   const body=state.bodies.find(source=>source.id===instance.sourceBodyId);
   return body&&<Occurrence key={instance.id} body={body} instance={instance} interferencePair={clearance?.ids??interferencePair} clearanceViolation={clearance?.violation}
    interferenceIsolated={interferenceIsolated} interferenceZoom={interferenceZoom} {...props}/>;
  })}
  {interferencePreview&&<InterferenceMesh result={interferencePreview} section={props.section} sectionOffset={props.sectionOffset}/>}
  {clearance&&<ClearanceDimension clearance={clearance} instances={instances} bodies={state.bodies} runtime={props.runtime} planes={planes}/>}
  {interferenceZoom&&<InterferenceZoom result={interferenceZoom}/>}
 </AssemblyFraming>;
}
