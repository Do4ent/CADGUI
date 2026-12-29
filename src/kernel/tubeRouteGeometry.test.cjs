const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(
  ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText, filename,
);
const {inspectRoute,checkRouteClearance}=require('./tubeRouteGeometry');
const route=(angles, straights=[])=>({diameter:20,wall:2,inlet:60,
  bends:angles.map((angle,i)=>({angle,radius:40,straight:straights[i]??40}))});

test('nearby tangent runs are not round end caps',()=>{
  for(const angles of [[1],[-1],[180],[-180],[90,-90],[-45,45,-45],[90,90]]){
    const p=route(angles,[0.01,0.01,0.01]);
    assert.doesNotThrow(()=>checkRouteClearance(p));
    assert.equal(inspectRoute(p).segments.length,2*angles.length+1);
  }
});
test('a closing route is rejected in both turn directions',()=>{
  for(const sign of [-1,1]){
    const p=route(Array(4).fill(sign*90));
    const {segments,conflict}=inspectRoute(p);
    assert.equal(conflict[0],0);
    assert.ok(conflict[1]>=6);
    assert.ok(Math.abs(segments.at(-1).end.y)<1e-10);
    assert.throws(()=>checkRouteClearance(p),/Самопересечение/);
  }
});
test('clearance depends on OD including tangency, not centerline crossing',()=>{
  for(const sign of [-1,1]){
    const gap=d=>route(Array(4).fill(sign*90),[40,40,40-d,10]);
    assert.doesNotThrow(()=>checkRouteClearance(gap(20.01)));
    assert.throws(()=>checkRouteClearance(gap(20)),/Самопересечение/);
    assert.throws(()=>checkRouteClearance(gap(19.99)),/Самопересечение/);
    assert.doesNotThrow(()=>checkRouteClearance({...gap(19.99),diameter:18}));
  }
});
