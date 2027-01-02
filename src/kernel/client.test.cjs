const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/client.ts','utf8').replace('import.meta.url',"'file:///kernel/client.ts'");
const moduleObject={exports:{}};const workers=[];
class FakeWorker{constructor(){this.messages=[];this.stopped=false;workers.push(this)}postMessage(v){this.messages.push(v)}terminate(){this.stopped=true}reply(result){this.onmessage({data:{id:this.messages.at(-1).id,result}})}}
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:moduleObject.exports,require,Worker:FakeWorker,URL,setTimeout,clearTimeout});
(async()=>{
 const {KernelClient}=moduleObject.exports,c=new KernelClient(()=>new FakeWorker(),1000),request={op:'inspect',brep:'a'};
 const a=c.execute(request),b=c.execute(request);assert.equal(a,b);assert.equal(workers[0].messages.length,1);
 workers[0].reply({brep:'a',volume:24});assert.equal((await a).volume,24);assert.equal(await b,await a);
 const box=c.execute({op:'box',size:[2,3,4],origin:[0,0,0]});workers[0].reply({brep:'new',volume:24});await box;const count=workers[0].messages.length;await c.execute({op:'inspect',brep:'new'});assert.equal(workers[0].messages.length,count,'creation result supplies all viewports without remeshing');
 const planes=c.inspectPlanarFaces('a');assert.equal(workers[0].messages.at(-1).request.op,'planar-faces');
 const planeResult={kind:'planar-faces',brep:'a',faces:[]};workers[0].reply(planeResult);assert.equal(await planes,planeResult);
 assert.equal((await c.execute(request)).volume,24,'face inspection does not replace the mesh cache');
 const wrongPlanes=c.inspectPlanarFaces('a');workers[0].reply({...planeResult,brep:'b'});await assert.rejects(wrongPlanes,/ответ инспекции/);
 assert.equal('includeEdges' in workers[0].messages.at(-1).request,false);
 const withEdges=c.inspectPlanarFaces('a',true);
 assert.equal(workers[0].messages.at(-1).request.includeEdges,true);
 const edgeResult={...planeResult,edgeFaces:[[0,1]]};
 workers[0].reply(edgeResult);
 assert.equal(await withEdges,edgeResult);
 const missingEdges=c.inspectPlanarFaces('a',true);
 workers[0].reply(planeResult);
 await assert.rejects(missingEdges,/ответ инспекции/);
 const traceRequest={op:'boolean-topology',operation:'cut',a:'a',b:'b',result:'c'};
 const trace=c.inspectBooleanTopology(traceRequest);
 assert.deepEqual(workers[0].messages.at(-1).request,traceRequest);
 const traceResult={kind:'boolean-topology',entries:[]};
 workers[0].reply(traceResult);
 assert.equal(await trace,traceResult);
 const wrongTrace=c.inspectBooleanTopology(traceRequest);
 workers[0].reply(planeResult);
 await assert.rejects(wrongTrace,/ответ инспекции/);
 assert.equal((await c.execute(request)).volume,24,'trace must not replace the mesh cache');
 const left={brep:'a',position:[0,0,0],quaternion:[0,0,0,1]};
 const right={brep:'b',position:[1,2,3],quaternion:[0,0,1,0]};
 for(const volume of [0,12.5]){
  const interference=c.interferenceVolume(left,right);
  assert.deepEqual(JSON.parse(JSON.stringify(workers[0].messages.at(-1).request)),{op:'interference-volume',a:left,b:right});
  workers[0].reply({kind:'interference-volume',volume});
  assert.equal(await interference,volume);
 }
 for(const reply of [planeResult,{kind:'interference-volume',volume:-1},{kind:'interference-volume',volume:NaN}]){
  const interference=c.interferenceVolume(left,right);
  workers[0].reply(reply);
  await assert.rejects(interference,/ответ проверки пересечений/);
 }
 for(const distance of [0,2.5]){
  const pending=c.clearance(left,right);
  assert.deepEqual(JSON.parse(JSON.stringify(workers[0].messages.at(-1).request)),{op:'clearance',a:left,b:right});
  workers[0].reply({kind:'clearance',distance});
  assert.equal(await pending,distance);
 }
 for(const reply of [null,planeResult,{kind:'clearance'},...[-1,NaN,Infinity,'2'].map(distance=>({kind:'clearance',distance}))]){
  const pending=c.clearance(left,right);
  workers[0].reply(reply);
  await assert.rejects(pending,/ответ проверки зазора/);
 }
 const preview=c.interferencePreview(left,right);
 assert.deepEqual(JSON.parse(JSON.stringify(workers[0].messages.at(-1).request)),{op:'interference-preview',a:left,b:right});
 const common={brep:'intersection',volume:12,mesh:{indices:new Uint32Array([0,1,2])},bounds:[[1,2,3],[2,3,4]]};
 workers[0].reply({kind:'interference-preview',body:common});
 assert.equal(await preview,common);
 for(const reply of [planeResult,{kind:'interference-preview'},{kind:'interference-preview',body:{...common,volume:0}}]){
  const invalidPreview=c.interferencePreview(left,right);
  workers[0].reply(reply);
  await assert.rejects(invalidPreview,/ответ предпросмотра пересечения/);
 }
 assert.equal((await c.execute(request)).volume,24,'interference must preserve the mesh cache');
 const old=c.execute({op:'inspect',brep:'pending'});c.reset();await assert.rejects(old,/отменено/);assert.equal(workers[0].stopped,true);const fresh=c.execute(request);assert.equal(workers.length,2);workers[1].reply({brep:'a',volume:6});assert.equal((await fresh).volume,6,'reset invalidates prior geometry cache');c.reset();
 const timeoutClient=new KernelClient(()=>new FakeWorker(),5);await assert.rejects(timeoutClient.execute(request),/время/);assert.equal(workers.at(-1).stopped,true);
 const errorClient=new KernelClient(()=>new FakeWorker(),1000);const failed=errorClient.execute(request);workers.at(-1).onerror({preventDefault(){}});await assert.rejects(failed,/WebAssembly/);const retry=errorClient.execute(request);workers.at(-1).reply({brep:'a',volume:3});assert.equal((await retry).volume,3);errorClient.reset();
 let resetMessage=null;const unsubscribe=c.subscribeReset(message=>resetMessage=message);c.reset('explicit reset');assert.equal(resetMessage,'explicit reset');unsubscribe();c.reset('not observed');assert.equal(resetMessage,'explicit reset');
 console.log('PASS kernel client deduplication, shared viewport cache, reset, timeouts and real-error retry routing');
})().catch(e=>{console.error(e);process.exitCode=1});
