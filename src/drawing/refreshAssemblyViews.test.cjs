const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(
 fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}},
).outputText,file);
const {buildAssemblyDrawingView}=require('./assemblyDrawingView.ts');
const {refreshAssemblyViews,linkedViewCount}=require('./refreshAssemblyViews.ts');
const {createDrawingDocument,validateDrawingDocument}=require('./model.ts');

async function test(){
 const doc=createDrawingDocument();
 const source={documentId:'local',instances:[{id:'a',sourceBodyId:'b'}],bodies:[{id:'b',brep:'solid'}],
  world:new Map([['a',{position:[0,0,0],quaternion:[0,0,0,1]}]])};
 const original=async()=>({lines:new Float32Array([0,0,0,1,1,1])});
 const first=(await buildAssemblyDrawingView(doc,source,'front',1,original)).entity;
 const second=(await buildAssemblyDrawingView(doc,source,'top',2,original)).entity;
 const foreign=structuredClone(first);
 foreign.id='foreign';
 foreign.assemblyView.sourceDocumentId='external';
 const locked={...structuredClone(first),id:'locked',locked:true};
 doc.sheets[0].entities.push(first,foreign,locked);
 doc.sheets.push({...doc.sheets[0],id:'other',name:'Other',entities:[second]});
 const before=structuredClone(doc);
 let calls=0;
 const inspect=async()=>{calls++;return {lines:new Float32Array([0,0,0,5,6,7])}};
 assert.equal(linkedViewCount(doc,'local'),2);
 const result=await refreshAssemblyViews(doc,source,inspect,()=>{});
 assert.equal(calls,1);
 assert.equal(result.count,2);
 assert.equal(result.skipped,2);
 const next=validateDrawingDocument(result.document);
 assert.equal(next.activeSheetId,doc.activeSheetId);
 assert.equal(next.sheets[0].entities[0].width,5);
 assert.equal(next.sheets[1].entities[0].width,10);
 assert.deepEqual(next.sheets[0].entities.slice(1),[foreign,locked]);
 let checks=0;
 await assert.rejects(refreshAssemblyViews(doc,source,inspect,()=>{if(++checks===4)throw Error('stale')}),/stale/);
 await assert.rejects(refreshAssemblyViews(doc,{...source,instances:[...source.instances,{id:'lost'}]},inspect,()=>{}),/нет точных тел/);
 await assert.rejects(refreshAssemblyViews(doc,source,async()=>{throw Error('kernel')},()=>{}),/kernel/);
 assert.deepEqual(doc,before);
 console.log('PASS linked assembly batch refresh across sheets, cache, source boundaries and rollback');
}
test().catch(error=>{console.error(error);process.exitCode=1;});
