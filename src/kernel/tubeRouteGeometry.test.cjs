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

test('actual outside gap and inclusive minimum for mirrored U bends',()=>{
  for(const angle of [180,-180]){
    const p={...route([angle]),minClearance:60};
    const result=inspectRoute(p);
    assert.deepEqual(result.closest,[0,2]);
    assert.ok(Math.abs(result.clearance-60)<1e-7);
    assert.equal(result.conflict,undefined);
    assert.doesNotThrow(()=>checkRouteClearance(p));
    assert.throws(()=>checkRouteClearance({...p,minClearance:60.01}),/Недостаточный зазор/);
    assert.doesNotThrow(()=>checkRouteClearance({...p,minClearance:59.99}));
  }
});

test('nearest sections can change and self-contact takes priority over an earlier short gap',()=>{
  for(const sign of [-1,1]){
    const p={...route(Array(4).fill(sign*90),[40,40,15,10]),minClearance:6};
    const result=inspectRoute(p);
    assert.ok(Math.abs(result.clearance-5)<1e-7, String(result.clearance));
    assert.equal(result.closest[0],0);
    assert.ok(result.closest[1]>=7);
    assert.deepEqual(result.conflict,result.closest);
    assert.doesNotThrow(()=>checkRouteClearance({...p,minClearance:5}));
    const closed={...route(Array(4).fill(sign*90)),minClearance:100};
    assert.equal(inspectRoute(closed).clearance,0);
    assert.throws(()=>checkRouteClearance(closed),/Самопересечение/);
  }
});

test('dimension endpoints lie on the two outside boundaries in model coordinates',()=>{
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} vs ${b}`);
  for(const sign of [-1,1]){
    for (const [angles,straights,pair,coords] of [
      [[90],[],[0,2],[60,10,90,40]],
      [[90,-90],[],[1,3],[110,40,110,80]],
      [[90,90,90,90],[40,40,15,10],[0,7],[20,10,20,15]],
    ]) {
      const p=route(angles.map(angle=>sign*angle),straights);
      const measured=inspectRoute(p);
      assert.deepEqual(measured.closest,pair);
      const [a,b]=measured.clearanceLine;
      [a.x,a.y*sign,b.x,b.y*sign].forEach((value,i)=>near(value,coords[i]));
      near(Math.hypot(a.x-b.x,a.y-b.y),measured.clearance);
      const limited=inspectRoute({...p,minClearance:measured.clearance+1});
      assert.deepEqual(limited.conflict,pair);
      assert.deepEqual(limited.clearanceLine,measured.clearanceLine);
    }
    const loop=route(Array(4).fill(sign*90));
    assert.equal(inspectRoute(loop).clearanceLine,undefined);
    assert.equal(inspectRoute(route(Array(4).fill(sign*90),[40,40,20,10])).clearanceLine,undefined);
  }
});
