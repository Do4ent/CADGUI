const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(
 fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}},
).outputText,file);
const {workspaceReason}=require('./workspaceActions.ts');
const guarded=['mirror','hole','sketch','extrude','fillet','chamfer','shell','loft','sweep','measure'];
const missing=['dimension'];
const immediate=['sheet','section','weld'];
const empty=new Set(),ready=new Set(guarded);
for(const id of guarded){
 assert.ok(workspaceReason(id,empty,true),id);
 assert.equal(workspaceReason(id,ready,false),undefined,id);
}
for(const id of [...missing,'unknown'])assert.ok(workspaceReason(id,ready,true),id);
for(const id of immediate)assert.equal(workspaceReason(id,empty,false),undefined,id);
assert.equal(workspaceReason('pattern',empty,false,'empty assembly'),'empty assembly');
assert.equal(workspaceReason('pattern',empty,true,undefined),undefined);
assert.ok(workspaceReason('draft',ready,false));
assert.equal(workspaceReason('draft',empty,true),undefined);
assert.ok(workspaceReason('surface',empty,true));
for(const id of ['loft','sweep'])assert.equal(workspaceReason('surface',new Set([id]),false),undefined);
console.log('PASS availability policy for all 17 workspace commands');
