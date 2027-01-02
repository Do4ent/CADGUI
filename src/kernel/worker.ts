import {validateStrip} from './sheetStrip';
import {checkStripClearance} from './stripClearance';
import {checkRouteClearance} from './tubeRouteGeometry';
import {OcctKernel,type OcctModuleFactory} from 'occt-wasm';
// Separate replaceable assets: Vite emits both at the configured application base.
import glueUrl from 'occt-wasm/dist/occt-wasm.js?url';
import wasmUrl from 'occt-wasm/dist/occt-wasm.wasm?url';
import {ExactKernelBackend} from './backend';
import type {KernelWorkerRequest,KernelWorkerReply} from './types';
let initialized:Promise<ExactKernelBackend>|null=null;
function backend(){return initialized??=import(/* @vite-ignore */ glueUrl).then(async module=>new ExactKernelBackend(await OcctKernel.init({createModule:module.default as OcctModuleFactory,wasm:wasmUrl}))).catch(error=>{initialized=null;throw error;});}
let queue=Promise.resolve();
self.onmessage=(event:MessageEvent<{id:number;request:KernelWorkerRequest}>)=>{
 const {id,request}=event.data;
 queue=queue.then(async()=>{
  try{
   if(request.op==='sheet-strip')checkStripClearance(validateStrip(request.parameters));
   if(request.op==='tube-route')checkRouteClearance(request.parameters);
   const kernel=await backend();
   const result = request.op === 'planar-faces' ? kernel.inspectPlanarFaces(request.brep, request.includeEdges)
    : request.op === 'boolean-topology' ? kernel.inspectBooleanTopology(request)
    : request.op === 'interference-volume' ? {kind:'interference-volume' as const,volume:kernel.interferenceVolume(request.a,request.b)}
    : request.op === 'interference-preview' ? {kind:'interference-preview' as const,body:kernel.interferencePreview(request.a,request.b)}
    : request.op === 'clearance' ? {kind:'clearance' as const,distance:kernel.clearance(request.a,request.b)}
    : kernel.execute(request);
   self.postMessage({id,result} satisfies KernelWorkerReply);
  }
  catch(error){self.postMessage({id,error:error instanceof Error?error.message:'Ошибка геометрического ядра'} satisfies KernelWorkerReply);}
 });
};
