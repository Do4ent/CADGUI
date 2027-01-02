import type {BooleanTopologyInspection,BooleanTopologyRequest,InterferenceOperand,KernelBodyResult,KernelOutput,KernelRequest,KernelWorkerOutput,KernelWorkerReply,KernelWorkerRequest,PlanarFaceInspection} from './types';
type Pending={resolve:(result:KernelWorkerOutput)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>};
/** One serialized worker; a timeout terminates its WASM instance. Late replies
 * are never delivered to a caller after reset. UI/document revision guards
 * provide the independent protection against committing to another document. */
export class KernelClient{
 private resetListeners=new Set<(message:string)=>void>();
 subscribeReset(listener:(message:string)=>void):()=>void{this.resetListeners.add(listener);return()=>{this.resetListeners.delete(listener)}}
 private worker:Worker|null=null;private serial=0;private pending=new Map<number,Pending>();private inspections=new Map<string,Promise<KernelOutput>>();
 constructor(private factory:()=>Worker=()=>new Worker(new URL('./worker.ts',import.meta.url),{type:'module'}),private timeoutMs=45_000){}
 private start(){
  if(this.worker)return this.worker;
  const worker=this.factory();this.worker=worker;
  worker.onmessage=(event:MessageEvent<KernelWorkerReply>)=>{const reply=event.data,pending=this.pending.get(reply.id);if(!pending)return;clearTimeout(pending.timer);this.pending.delete(reply.id);if('error' in reply)pending.reject(new Error(reply.error));else pending.resolve(reply.result);};
  worker.onerror=event=>{event.preventDefault();this.reset('Не удалось запустить Open CASCADE WebAssembly. Повторите операцию в современном браузере.');};
  worker.onmessageerror=()=>this.reset('Повреждён ответ геометрического ядра');return worker;
 }
 execute(request:KernelRequest):Promise<KernelOutput>{
  if(request.op==='inspect'){const cached=this.inspections.get(request.brep);if(cached)return cached;}
  const pending=this.dispatch(request).then(result=>{
   if(typeof result!=='string'&&'kind' in result)throw Error('Неожиданный ответ геометрического ядра');
   return result;
  });
  if(request.op==='inspect')this.remember(request.brep,pending);
  void pending.then(result=>{if(typeof result!=='string'&&request.op!=='surface'&&request.op!=='inspect-surface'&&request.op!=='import-surface'&&request.op!=='inspect')this.remember(result.brep,Promise.resolve(result));},()=>{if(request.op==='inspect'&&this.inspections.get(request.brep)===pending)this.inspections.delete(request.brep);});
  return pending;
 }
 async inspectBooleanTopology(request: BooleanTopologyRequest): Promise<BooleanTopologyInspection> {
  const result = await this.dispatch(request);
  if (typeof result === 'string' || !('kind' in result) || result.kind !== 'boolean-topology' ||
      !Array.isArray(result.entries)) throw Error('Неожиданный ответ инспекции связей');
  return result;
 }
 async clearance(a:InterferenceOperand,b:InterferenceOperand):Promise<number>{
  const result=await this.dispatch({op:'clearance',a,b});
  if(typeof result!=='object'||result===null||!('kind' in result)||result.kind!=='clearance'||
     !Number.isFinite(result.distance)||result.distance<0) throw Error('Некорректный ответ проверки зазора');
  return result.distance;
 }
 async interferenceVolume(a:InterferenceOperand,b:InterferenceOperand):Promise<number>{
  const result=await this.dispatch({op:'interference-volume',a,b});
  if(typeof result!=='object'||result===null||!('kind' in result)||result.kind!=='interference-volume'||
     !Number.isFinite(result.volume)||result.volume<0) throw Error('Некорректный ответ проверки пересечений');
  return result.volume;
 }
 async interferencePreview(a:InterferenceOperand,b:InterferenceOperand):Promise<KernelBodyResult>{
  const result=await this.dispatch({op:'interference-preview',a,b});
  if(typeof result!=='object'||result===null||!('kind' in result)||result.kind!=='interference-preview'||
     !Number.isFinite(result.body?.volume)||result.body.volume<=0||!result.body.mesh?.indices?.length){
   throw Error('Некорректный ответ предпросмотра пересечения');
  }
  return result.body;
 }
 inspectPlanarFaces(brep:string,includeEdges=false):Promise<PlanarFaceInspection>{
  return this.dispatch(includeEdges ? {op:'planar-faces',brep,includeEdges} : {op:'planar-faces',brep}).then(result=>{
   if(typeof result==='string'||!('kind' in result)||result.kind!=='planar-faces'||result.brep!==brep ||
       (includeEdges && !Array.isArray(result.edgeFaces))) throw Error('Неожиданный ответ инспекции граней');
   return result;
  });
 }
 private remember(brep:string,result:Promise<KernelOutput>){this.inspections.set(brep,result);while(this.inspections.size>8)this.inspections.delete(this.inspections.keys().next().value!);}
 private dispatch(request:KernelWorkerRequest):Promise<KernelWorkerOutput>{return new Promise((resolve,reject)=>{
  let worker:Worker;try{worker=this.start();}catch(error){reject(error instanceof Error?error:new Error(String(error)));return;}
  const id=++this.serial,timer=setTimeout(()=>this.reset('Превышено время вычисления геометрии. Ядро перезапущено; документ не изменён.'),this.timeoutMs);
  this.pending.set(id,{resolve,reject,timer});try{worker.postMessage({id,request});}catch(error){clearTimeout(timer);this.pending.delete(id);reject(error instanceof Error?error:new Error(String(error)));}
 });}
 reset(message='Вычисление отменено; документ не изменён.'){
  this.worker?.terminate();this.worker=null;this.inspections.clear();
  for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error(message));}this.pending.clear();
  for(const listener of this.resetListeners){try{listener(message)}catch(error){console.error('Kernel reset listener failed',error)}}
 }
}
export const kernelClient=new KernelClient();
