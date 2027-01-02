import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {KernelClient} from '../kernel/client';
import {checkPatternPairs, type PatternCheck, type PatternPair} from './patternInterference';
import {AssemblyPatternDialog} from './AssemblyPatternDialog';
import {MAX_ASSEMBLY_PATTERN_COUNT,assessPatternOverlap,linearPattern,type PatternParams} from './assemblyPattern';
import {resolveAssemblyHierarchy} from './assemblyHierarchy';
import {materializeAssemblyPlacement} from './assemblyMates';
import {MAX_ASSEMBLY_INSTANCES,type AssemblyInstance} from './assemblyInstances';
import type {CadDocument} from './documentModel';
import type {ExactSelectionRuntime} from '../kernel/selection';
import type {KernelBodyResult} from '../kernel/types';

interface PatternSession {
 source:CadDocument;
 ids:string[];
 params:PatternParams|null;
 error:string;
}

export function useAssemblyPattern(doc:CadDocument, inAssembly:boolean, blocked:boolean,
 apply:(next:AssemblyInstance[])=>void, exactRuntime?:ExactSelectionRuntime, exactVersion?:number){
 const [session,setSession]=useState<PatternSession|null>(null);
 const count=doc.assemblyInstances?.length??0;
 const reason=blocked?'Завершите текущую команду сборки':
  !count?'Добавьте вхождение детали в сборку':
  count>=MAX_ASSEMBLY_INSTANCES?`Достигнут предел в ${MAX_ASSEMBLY_INSTANCES} вхождений`:undefined;
 const active=inAssembly&&session?.source===doc&&!reason?session:null;
 useEffect(()=>{if(!active)setSession(null);},[active]);
 function open(){
  if(reason)return;
  // Stable IDs keep preview meshes mounted while the pitch or axis changes.
  const remaining=Math.min(MAX_ASSEMBLY_PATTERN_COUNT-1,MAX_ASSEMBLY_INSTANCES-count);
  const ids=Array.from({length:remaining},()=>crypto.randomUUID());
  setSession({source:doc,ids,params:null,error:''});
 }
 const preview=useCallback((params:PatternParams|null)=>{
  setSession(current=>current?{...current,params,error:''}:null);
 },[]);
 const result=useMemo(()=>{
  if(!active?.params)return null;
  try{
   const groups=doc.assemblyGroups??[],mates=doc.assemblyFixedMates??[];
   const next=linearPattern(doc.assemblyInstances??[],groups,mates,active.params,active.ids);
   const {world}=resolveAssemblyHierarchy(next,groups,mates);
   const copies=next.slice(count).map(item=>item.parentId===undefined?item:
    {...item,...materializeAssemblyPlacement(item.id,world.get(item.id)!)});
   return {next,copies,world};
  }catch(error){return {error:error instanceof Error?error.message:String(error)};}
 },[active,count,doc]);
 const assessment=useMemo(()=>{
  if(!result?.next)return undefined;
  const sourceBounds=new Map<string,KernelBodyResult['bounds']>();
  const bodies=new Map(doc.exactModel.bodies.map(body=>[body.id,body]));
  for(const id of new Set(result.next.map(item=>item.sourceBodyId))){
   const body=bodies.get(id);
   const bounds=body&&exactRuntime?.inspection(body)?.result?.bounds;
   if(bounds)sourceBounds.set(id,bounds);
  }
  const pairs:PatternPair[]=[];
  const overlap=assessPatternOverlap(result.next,count,result.world,sourceBounds,(a,b)=>pairs.push([a,b]));
  // Unrelated inspections also bump exactVersion. Only invalidate the
  // check when this draft or its own set of available bounds changes.
  return {overlap,pairs,bodies,world:result.world,boundsKey:JSON.stringify([...sourceBounds])};
 },[result,count,doc.exactModel.bodies,exactRuntime,exactVersion]);
 const [exact,setExact]=useState<PatternCheck>();
 const stop=useRef<ReturnType<typeof checkPatternPairs>>();
 useLayoutEffect(()=>{
  setExact(undefined);
  return ()=>{stop.current?.();stop.current=undefined;};
 },[result,assessment?.boundsKey]);
 function check(){
  if(!assessment?.pairs.length)return;
  stop.current?.();
  stop.current=checkPatternPairs(assessment.pairs,assessment.world,assessment.bodies,new KernelClient(),setExact);
 }
 const cancel=()=>setSession(null);
 const confirm=()=>{
  if(!active||!result?.next)return;
  try{apply(result.next);cancel();}
  catch(error){setSession({...active,error:error instanceof Error?error.message:String(error)});}
 };
 return {open,reason,copies:result?.copies,dialog:active&&doc.assemblyInstances?
  <AssemblyPatternDialog instances={doc.assemblyInstances} error={active.error||result?.error||''}
   overlap={assessment?.overlap} exact={exact} onCheck={check} onStop={()=>stop.current?.(true)}
   onPreview={preview} onConfirm={confirm} onCancel={cancel}/>:null};
}
