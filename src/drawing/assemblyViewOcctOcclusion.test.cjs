const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

let occt;
require.extensions['.ts'] = (module,file) => {
  const baseRequire = module.require.bind(module);
  module.require = name => name === 'occt-wasm' ? occt : baseRequire(name);
  module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  }).outputText,file);
};

async function main() {
  occt = await import('occt-wasm');
  const {ExactKernelBackend} = require('../kernel/backend.ts');
  const {projectAssemblyDrawingEdges} = require('./assemblyViewProjection.ts');
  const kernel = await occt.OcctKernel.init();
  try {
    const backend = new ExactKernelBackend(kernel);
    function occurrence(size, position) {
      const {mesh,lines} = backend.execute({op:'box',size,origin:[0,0,0]});
      return {lines,mesh,position,quaternion:[0,0,0,1]};
    }
    const rear = occurrence([4,2,1],[0,0,0]);
    const front = occurrence([2,4,1],[1,-1,2]);
    const hidden = projectAssemblyDrawingEdges([rear,front],'front',1,true);
    const wire = projectAssemblyDrawingEdges([rear,front],'front',1,false);
    const near = (a,b)=>Math.abs(a-b)<1e-5;
    function hasSegment(view,x1,y1,x2,y2) {
      return view.paths.some(([a,b]) => (
        near(a[0],x1)&&near(a[1],y1)&&near(b[0],x2)&&near(b[1],y2)
      ) || (
        near(b[0],x1)&&near(b[1],y1)&&near(a[0],x2)&&near(a[1],y2)
      ));
    }
    for (const y of [1,3]) {
      assert.ok(hasSegment(wire,0,y,4,y),'wireframe shows the full rear segment');
      assert.ok(!hasSegment(hidden,0,y,4,y),'occlusion clips the rear segment');
      assert.ok(hasSegment(hidden,0,y,1,y),'left portion remains visible');
      assert.ok(hasSegment(hidden,3,y,4,y),'right portion remains visible');
    }
    const dashed=projectAssemblyDrawingEdges([rear,front],'front',1,'dashed');
    assert.deepEqual(dashed.paths,hidden.paths);
    for(const y of [1,3]){
      const horizontalHidden=dashed.hiddenPaths.filter(([a,b])=>near(a[1],y)&&near(b[1],y));
      assert.equal(horizontalHidden.length,1,'no dashed overlap with either visible rear fragment');
      assert.ok(hasSegment({paths:horizontalHidden},1,y,3,y),'only the hidden middle is dashed');
    }
    const equivalent=projectAssemblyDrawingEdges([rear,rear],'front',1,'dashed');
    assert.deepEqual(equivalent.hiddenPaths,[]);
    assert.ok(hasSegment(hidden,1,0,3,0),'front silhouette remains visible');
    assert.ok(hasSegment(hidden,1,4,3,4),'opposite front silhouette remains visible');
    const screen = occurrence([6,4,1],[-1,-1,2]);
    const masked = projectAssemblyDrawingEdges([rear,screen],'front',1,true);
    assert.equal(masked.paths.length,4,'the foreground box completely hides the rear box');
    assert.equal(masked.width,6);
    assert.equal(masked.height,4);
    assert.equal(kernel.shapeCount,0);
    console.log('PASS native OCCT partial and total hidden-edge occlusion');
  } finally {
    kernel[Symbol.dispose]();
  }
}

main().catch(error=>{console.error(error);process.exitCode=1;});
