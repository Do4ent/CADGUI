const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module,file) => module._compile(ts.transpileModule(
  fs.readFileSync(file,'utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}},
).outputText,file);

const {projectAssemblyDrawingEdges,MAX_ASSEMBLY_VIEW_PATHS} = require('./assemblyViewProjection.ts');
const edges = [];
for (const y of [0,3]) for (const z of [0,4]) edges.push(0,y,z,2,y,z);
for (const x of [0,2]) for (const z of [0,4]) edges.push(x,0,z,x,3,z);
for (const x of [0,2]) for (const y of [0,3]) edges.push(x,y,0,x,y,4);
const view = {position:[0,0,0],quaternion:[0,0,0,1],lines:new Float32Array(edges)};
for (const [axis,width,height] of [['front',2,3],['top',2,4],['right',4,3]]) {
  const result = projectAssemblyDrawingEdges([view],axis,2);
  assert.equal(result.width,width*2);
  assert.equal(result.height,height*2);
  assert.equal(result.paths.length,4);
  const endpoints = new Set(result.paths.flat().map(point=>point.join(',')));
  assert.deepEqual(endpoints,new Set(['0,0',`${width*2},0`,`0,${height*2}`,`${width*2},${height*2}`]));
}
const turned = {...view,position:[10,10,9],quaternion:[0,0,Math.SQRT1_2,Math.SQRT1_2]};
const combined = projectAssemblyDrawingEdges([view,turned],'front',1);
assert.equal(combined.width,10);
assert.equal(combined.height,12);
assert.equal(combined.paths.length,8);
assert.deepEqual(view.position,[0,0,0]);
assert.deepEqual([...view.lines],edges);
assert.throws(()=>projectAssemblyDrawingEdges([],'front',1),/Нет рёбер/);
assert.throws(()=>projectAssemblyDrawingEdges([view],'front',0),/Масштаб/);
assert.throws(()=>projectAssemblyDrawingEdges([{...view,lines:new Float32Array([1,2])}],'front',1),/геометрия/);
assert.throws(()=>projectAssemblyDrawingEdges([{...view,lines:new Float32Array([1,2,3,1,2,Infinity])}],'front',1),/координат/);
const tooMany = new Float32Array((MAX_ASSEMBLY_VIEW_PATHS+1)*6);
for (let i=0;i<=MAX_ASSEMBLY_VIEW_PATHS;i++) tooMany.set([i,0,0,i,1,0],i*6);
assert.throws(()=>projectAssemblyDrawingEdges([{...view,lines:tooMany}],'front',1),/Слишком много линий/);
console.log('PASS orthographic paper axes, rotated occurrences, normalization, scale and range safeguards');

const rear={position:[0,0,0],quaternion:[0,0,0,1],lines:new Float32Array([0,0,0,10,0,0]),
 mesh:{positions:new Float32Array([0,0,0,10,0,0,0,10,0]),indices:new Uint32Array([0,1,2])}};
const front={position:[0,0,.01],quaternion:[0,0,0,1],lines:new Float32Array([3,1,0,7,1,0]),
 mesh:{positions:new Float32Array([3,-1,0,7,-1,0,5,1,0]),indices:new Uint32Array([0,1,2])}};
const expected=projectAssemblyDrawingEdges([rear,front],'front',1,true);
assert.equal(expected.paths.length,3);
const translated=[rear,front].map(occurrence=>({...occurrence,position:[0,0,occurrence.position[2]+500000]}));
assert.deepEqual(projectAssemblyDrawingEdges(translated,'front',1,true),expected);
console.log('PASS hidden-edge depth tolerance is invariant under assembly translation');
