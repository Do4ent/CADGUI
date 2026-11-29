const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(
 fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}},
).outputText,file);
const {buildAssemblyDrawingView}=require('./assemblyDrawingView.ts');
const {createDrawingDocument,validateDrawingDocument}=require('./model.ts');
const {createDocument,validateDocument}=require('../documents/documentModel.ts');
const {exportDrawingDxf}=require('./exchange/vector.ts');

async function main(){
 const document=createDrawingDocument();
 const source={
  documentId:'native-source',
  instances:[{id:'left',sourceBodyId:'a'},{id:'right',sourceBodyId:'b'},{id:'missing',sourceBodyId:'x'}],
  bodies:[{id:'a',brep:'same'},{id:'b',brep:'same'}],
  world:new Map([['left',{position:[0,0,0],quaternion:[0,0,0,1]}],['right',{position:[10,0,0],quaternion:[0,0,0,1]}]]),
 };
 let inspections=0;
 const inspect=async brep=>{
  assert.equal(brep,'same');
  inspections++;
  return {lines:new Float32Array([0,0,0,2,3,4])};
 };
 const {entity,skipped,exceedsSheet}=await buildAssemblyDrawingView(document,source,'front',2,inspect);
 assert.equal(inspections,1);
 assert.equal(skipped,1);
 assert.equal(exceedsSheet,false);
 assert.equal(entity.width,24);
 assert.equal(entity.height,6);
 assert.equal(entity.assemblyView.paths.length,2);
 assert.equal(entity.assemblyView.sourceDocumentId,'native-source');
 assert.equal(document.sheets[0].entities.length,0);
 document.sheets[0].entities.push(entity);
 assert.deepEqual(validateDrawingDocument(document),document);
 const native={...createDocument('native-source','View'),drawing:document};
 assert.equal(validateDocument(native).schemaVersion,26);
 const dashed=structuredClone(native);
 dashed.drawing.sheets[0].entities[0].assemblyView.hiddenPaths=[];
 assert.deepEqual(validateDocument(dashed).drawing.sheets[0].entities[0].assemblyView.hiddenPaths,[]);
 assert.throws(()=>validateDocument({...dashed,schemaVersion:25}),/схему 26/);
 dashed.drawing.sheets[0].entities[0].assemblyView.hideOccluded=true;
 assert.throws(()=>validateDocument(dashed),/modes conflict/);
 assert.equal(validateDocument({...native,schemaVersion:24}).schemaVersion,26);
 const filtered=structuredClone(native);
 filtered.drawing.sheets[0].entities[0].assemblyView.hideOccluded=true;
 assert.equal(validateDocument(filtered).drawing.sheets[0].entities[0].assemblyView.hideOccluded,true);
 assert.throws(()=>validateDocument({...filtered,schemaVersion:24}),/схему 25/);
 filtered.drawing.sheets[0].entities[0].assemblyView.hideOccluded='yes';
 assert.throws(()=>validateDocument(filtered),/hideOccluded/);
 assert.throws(()=>validateDocument({...native,schemaVersion:23}),/схему 24/);
 assert.equal(validateDocument({...native,drawing:createDrawingDocument(),schemaVersion:23}).schemaVersion,26);
 const malformed=structuredClone(document);
 malformed.sheets[0].entities[0].assemblyView.paths[0][0][0]=-1;
 assert.throws(()=>validateDrawingDocument(malformed),/local bounds/);
 const {text}=exportDrawingDxf(document,{modelItems:[]});
 assert.equal((text.match(/\r\n0\r\nLINE\r\n/g)??[]).length,2);
 const refreshed=await buildAssemblyDrawingView(document,{...source,documentId:'other-tab'},'front',2,inspect,entity);
 for(const key of ['id','name','x','y','rotation','styleId'])assert.equal(refreshed.entity[key],entity[key]);
 assert.equal(refreshed.entity.assemblyView.sourceDocumentId,'other-tab');
 await assert.rejects(buildAssemblyDrawingView(document,source,'front',2,async()=> 'bad'),/рёбра/);
 const huge=new Float32Array(3_000_000),queried=[];
 const overBudget={
  ...source,
  instances:[...source.instances,{id:'right',sourceBodyId:'later'}],
  bodies:[...source.bodies,{id:'later',brep:'later'}],
 };
 await assert.rejects(buildAssemblyDrawingView(document,overBudget,'front',2,async brep=>{
  queried.push(brep);
  return {lines:huge};
 }),/Слишком много исходных/);
 assert.deepEqual(queried,['same']);
 console.log('PASS assembly view source reuse, native schema, refresh identity and DXF geometry');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
