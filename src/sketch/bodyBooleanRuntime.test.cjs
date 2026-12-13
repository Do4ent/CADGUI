const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const modules=new Map();let occt;function load(relative){const filename=path.resolve(__dirname,relative);if(modules.has(filename))return modules.get(filename);const exports={};modules.set(filename,exports);const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;vm.runInNewContext(code,{exports,require:name=>name==='@dagrejs/graphlib'||name==='tinyqueue'?require(name):name==='occt-wasm'?occt:name==='../kernel/client'?{kernelClient:{execute:()=>{throw Error('Unexpected browser client');}}}:load(path.relative(__dirname,path.resolve(path.dirname(filename),name+'.ts'))),Float32Array,Int32Array,Uint32Array});return exports;}
(async()=>{occt=await import('occt-wasm');const kernel=await occt.OcctKernel.init(),{ExactKernelBackend}=load('../kernel/backend.ts'),backend=new ExactKernelBackend(kernel),m=load('model.ts'),{rebuildSketchBodies}=load('rebuild.ts'),exact=load('../kernel/model.ts');let checks=0;const near=(a,b)=>{checks++;assert.ok(Math.abs(a-b)<1e-6*Math.max(1,Math.abs(b)),`${a} != ${b}`);},eq=(a,b)=>{checks++;assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)));},ok=v=>{checks++;assert.ok(v);},reject=f=>{checks++;assert.throws(f);};const run=r=>{const n=kernel.shapeCount;try{return backend.execute(r);}finally{eq(kernel.shapeCount,n);}};
try{
 const a=run({op:'box',size:[2,2,2],origin:[0,0,0]}),b=run({op:'box',size:[2,2,2],origin:[1,0,0]}),far=run({op:'box',size:[2,2,2],origin:[10,0,0]}),base={...exact.createExactModelState(),bodies:[{id:'a',name:'A',color:'#123456',visible:true,brep:a.brep},{id:'b',name:'B',color:'#abcdef',visible:true,brep:b.brep}]},state={version:1,units:'mm',sketches:[],extrusions:[],bodyBooleans:[{id:'common',bodyId:'common-result',aBodyId:'a',bBodyId:'b',operation:'common'},{id:'cut',bodyId:'cut-result',aBodyId:'a',bBodyId:'b',operation:'cut'}]},executor=async r=>run(r),volume=(model,id)=>run({op:'inspect',brep:model.bodies.find(b=>b.id===id).brep}).volume;
 const initial=await rebuildSketchBodies(state,base,executor);near(volume(initial,'common-result'),4);near(volume(initial,'cut-result'),4);eq(initial.bodies.find(b=>b.id==='common-result').name,'A · пересечение');eq(initial.bodies.find(b=>b.id==='cut-result').name,'A · вычитание');const step=run({op:'export-step',brep:initial.bodies.find(b=>b.id==='cut-result').brep});near(run({op:'import-step',text:step}).volume,4);eq(initial.bodies.length,4);eq(base.bodies.length,2);const inverted=await rebuildSketchBodies({...state,bodyBooleans:[{...state.bodyBooleans[1],aBodyId:'b',bBodyId:'a'}]},base,executor);near(volume(inverted,'cut-result'),4);near(run({op:'inspect',brep:inverted.bodies.find(b=>b.id==='cut-result').brep}).bounds[0][0],2);
 for(const request of [{op:'body-boolean',kind:'common',a:a.brep,b:far.brep},{op:'body-boolean',kind:'cut',a:a.brep,b:far.brep},{op:'body-boolean',kind:'cut',a:a.brep,b:a.brep}]){checks++;assert.throws(()=>run(request));}near(run({op:'boolean',kind:'cut',a:a.brep,b:far.brep}).volume,8);
 const touch=run({op:'box',size:[2,2,2],origin:[2,0,0]});checks++;assert.throws(()=>run({op:'body-boolean',kind:'cut',a:a.brep,b:touch.brep}));near(run({op:'body-boolean',kind:'common',a:a.brep,b:a.brep}).volume,8);
 const chain={...state,bodyBooleans:[{id:'after',bodyId:'after-result',aBodyId:'a',bBodyId:'common-result',operation:'cut'},state.bodyBooleans[0]]},calls=[],rebuilt=await rebuildSketchBodies(chain,{...initial,bodies:initial.bodies.map(body=>body.id==='common-result'?{...body,name:'Saved',visible:false,color:'#aabbcc',brep:far.brep}:body)},async r=>{calls.push(r);return run(r);});near(volume(rebuilt,'after-result'),4);eq(rebuilt.bodies.find(b=>b.id==='common-result').name,'Saved');eq(rebuilt.bodies.find(b=>b.id==='common-result').color,'#aabbcc');eq(calls.map(r=>r.kind),['common','cut']);const snapshot=JSON.stringify(base),source=JSON.stringify(state);let count=0;checks++;await assert.rejects(()=>rebuildSketchBodies(state,base,async r=>{if(++count===2)throw Error('Second failed');return run(r);}));eq(JSON.stringify(base),snapshot);eq(JSON.stringify(state),source);
 let attempted=0;checks++;await assert.rejects(()=>rebuildSketchBodies(state,{...base,bodies:[base.bodies[0]]},async r=>{attempted++;return run(r);}));eq(attempted,0);
 const {planAnchoredFeatureMove,planSiblingFeatureMove,planResetDerivedFeatureOrder}=load('featureOrder.ts');
 const reordered=planSiblingFeatureMove(state,'cut',-1);
 ok(reordered);
 eq(state.bodyBooleans.map(operation=>operation.id),['common','cut']);
 eq(reordered.bodyBooleans.map(operation=>operation.id),['cut','common']);
 eq(planSiblingFeatureMove(reordered,'cut',1),state);
 eq(planSiblingFeatureMove(chain,'after',-1),null);
 eq(planSiblingFeatureMove({...state,suppressedFeatures:[
  {featureId:'cut',output:{name:'Cut',color:'#123456',visible:true}},
 ]},'common',1),null);
 const reorderedCalls=[];
 const reorderedModel=await rebuildSketchBodies(reordered,initial,async request=>{
  reorderedCalls.push(request.kind);
  return run(request);
 });
 eq(reorderedCalls,['cut','common']);
 for(const body of reorderedModel.bodies){
  const previous=initial.bodies.find(candidate=>candidate.id===body.id);
  eq([body.name,body.color,body.visible],[previous.name,previous.color,previous.visible]);
  near(volume(reorderedModel,body.id),volume(initial,body.id));
 }
 const disjointState={...state,bodyBooleans:[state.bodyBooleans[0],{...state.bodyBooleans[1],aBodyId:'c',bBodyId:'d'}]};
 const disjointBase={...base,bodies:[
  ...base.bodies,
  {...base.bodies[0],id:'c',brep:far.brep},
  {...base.bodies[1],id:'d',brep:run({op:'box',size:[2,2,2],origin:[11.5,0,0]}).brep},
 ]};
 const disjointPlan=planSiblingFeatureMove(disjointState,'cut',-1);
 ok(disjointPlan);
 eq(disjointPlan.bodyBooleans.map(operation=>operation.id),['cut','common']);
 eq(planSiblingFeatureMove(disjointPlan,'cut',1),disjointState);
 const disjointCalls=[];
 const disjointModel=await rebuildSketchBodies(disjointPlan,disjointBase,async request=>{
  disjointCalls.push(request.kind);
  return run(request);
 });
 eq(disjointCalls,['cut','common']);
 near(volume(disjointModel,'cut-result'),6);
 near(volume(disjointModel,'common-result'),4);
 const directDependency={...disjointState,bodyBooleans:[
  state.bodyBooleans[0],{...disjointState.bodyBooleans[1],aBodyId:'common-result'},
 ]};
 eq(planSiblingFeatureMove(directDependency,'cut',-1),null);
 eq(planSiblingFeatureMove(directDependency,'common',1),null);
 const graph=load('cutGraph.ts');
 const union={id:'union',bodyId:'union-result',aBodyId:'a',bBodyId:'b'};
 const mixed={...disjointState,fusions:[union]};
 const order=source=>graph.orderedSketchBodyFeatures(source).map(node=>node.feature.id);
 eq(order(mixed),['union','common','cut']);
 const mixedPlan=planSiblingFeatureMove(mixed,'common',-1);
 ok(mixedPlan);
 eq(order(mixedPlan),['common','union','cut']);
 eq(mixedPlan.derivedFeatureOrder,['common','union','cut']);
 eq(mixedPlan.bodyBooleans,mixed.bodyBooleans);
 const mixedCalls=[];
 const mixedModel=await rebuildSketchBodies(mixedPlan,disjointBase,async request=>{
  mixedCalls.push(request.kind);
  return run(request);
 });
 eq(mixedCalls,['common','fuse','cut']);
 near(volume(mixedModel,'union-result'),12);
 near(volume(mixedModel,'common-result'),4);
 near(volume(mixedModel,'cut-result'),6);
 const dependentUnion={...mixedPlan,fusions:[{...union,aBodyId:'common-result'}]};
 eq(planSiblingFeatureMove(dependentUnion,'union',-1),null);
 const retargeted={...mixedPlan,bodyBooleans:[{...mixed.bodyBooleans[0],aBodyId:'union-result'},mixed.bodyBooleans[1]]};
 eq(graph.updateDerivedFeatureOrder(retargeted).derivedFeatureOrder,['union','common','cut']);
 eq(graph.pruneDerivedCuts(mixedPlan,['common-result']).derivedFeatureOrder,['union','cut']);
 const appended=graph.updateDerivedFeatureOrder({...mixedPlan,fusions:[
  ...mixedPlan.fusions,{...union,id:'new-union',bodyId:'new-result'},
 ]});
 eq(appended.derivedFeatureOrder,['common','union','cut','new-union']);
 const sameKindAfterMixed=planSiblingFeatureMove(appended,'new-union',-1);
 ok(sameKindAfterMixed);
 eq(order(sameKindAfterMixed),['common','union','new-union','cut']);
 const adjacentBooleans={...mixedPlan,derivedFeatureOrder:['union','common','cut']};
 const reorderedBooleans=planSiblingFeatureMove(adjacentBooleans,'cut',-1);
 eq(reorderedBooleans.bodyBooleans.map(operation=>operation.id),['cut','common']);
 eq(reorderedBooleans.derivedFeatureOrder,['union','cut','common']);
 const mixedBeforeReset=JSON.stringify(mixedPlan);
 const reset=planResetDerivedFeatureOrder(mixedPlan);
 ok(reset);
 eq(JSON.stringify(mixedPlan),mixedBeforeReset);
 eq(Object.hasOwn(reset,'derivedFeatureOrder'),false);
 eq(reset,mixed);
 eq(planResetDerivedFeatureOrder(mixed),null);
 const resetBooleans=planResetDerivedFeatureOrder(reorderedBooleans);
 ok(resetBooleans);
 eq(order(resetBooleans),['union','cut','common']);
 eq(resetBooleans.bodyBooleans,reorderedBooleans.bodyBooleans);
 const record=featureId=>({featureId,output:{name:'Suppressed result',color:'#123456',visible:true}});
 eq(planResetDerivedFeatureOrder({...mixedPlan,suppressedFeatures:[record('union')]}),null);
 eq(planResetDerivedFeatureOrder({...mixedPlan,derivedFeatureOrder:['cut','common','union'],suppressedFeatures:[record('common')]}),null);
 const resetWithSuppression=planResetDerivedFeatureOrder({...mixedPlan,suppressedFeatures:[record('cut')]});
 ok(resetWithSuppression);
 eq(resetWithSuppression.suppressedFeatures,[record('cut')]);
 const resetCalls=[];
 const resetModel=await rebuildSketchBodies(reset,mixedModel,async request=>{
  resetCalls.push(request.kind);
  return run(request);
 });
 eq(resetCalls,['fuse','common','cut']);
 for (const id of ['union-result','common-result','cut-result']) near(volume(resetModel,id),volume(mixedModel,id));

 const anchoredPlan=planAnchoredFeatureMove(mixed,'cut','union','before');
 ok(anchoredPlan);
 eq(order(anchoredPlan),['cut','union','common']);
 ok(anchoredPlan.bodyBooleans===mixed.bodyBooleans);
 ok(anchoredPlan.fusions===mixed.fusions);
 eq(order(mixed),['union','common','cut']);
 const anchoredAfter=planAnchoredFeatureMove(mixed,'union','cut','after');
 ok(anchoredAfter);
 eq(order(anchoredAfter),['common','cut','union']);
 eq(planAnchoredFeatureMove(mixed,'union','common','before'),null);
 eq(planAnchoredFeatureMove(mixed,'union','union','after'),null);
 eq(planAnchoredFeatureMove(mixed,'missing','union','after'),null);
 eq(planAnchoredFeatureMove(mixed,'union','missing','before'),null);
 eq(planAnchoredFeatureMove({...mixed,suppressedFeatures:[record('common')]},'cut','union','before'),null);
 eq(planAnchoredFeatureMove({...mixed,suppressedFeatures:[record('cut')]},'cut','union','before'),null);
 eq(planAnchoredFeatureMove({...mixed,suppressedFeatures:[record('union')]},'cut','union','before'),null);
 const transitive={...mixed,bodyBooleans:[
  {...mixed.bodyBooleans[0],aBodyId:'union-result'},
  {...mixed.bodyBooleans[1],aBodyId:'common-result'},
 ]};
 eq(planAnchoredFeatureMove(transitive,'cut','union','before'),null);
 eq(planAnchoredFeatureMove(transitive,'union','cut','after'),null);
 const anchoredCalls=[];
 const anchoredModel=await rebuildSketchBodies(anchoredPlan,mixedModel,async request=>{
  anchoredCalls.push(request.kind);
  return run(request);
 });
 eq(anchoredCalls,['cut','fuse','common']);
 for(const id of ['cut-result','union-result','common-result']) near(volume(anchoredModel,id),volume(mixedModel,id));

 const shifted={...base,bodies:[base.bodies[0],{...base.bodies[1],brep:run({op:'box',size:[2,2,2],origin:[.5,0,0]}).brep}]},updated=await rebuildSketchBodies(chain,shifted,executor);near(volume(updated,'common-result'),6);near(volume(updated,'after-result'),2);eq(kernel.shapeCount,0);console.log(`PASS: ${checks} native body common/cut analytic volumes, strict no-op rejection, fresh DAG targets and atomic rebuild checks`);
}finally{kernel[Symbol.dispose]();}})().catch(e=>{console.error(e);process.exitCode=1;});
