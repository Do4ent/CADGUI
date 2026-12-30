const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

let occt;
require.extensions['.ts'] = (module, file) => {
  const baseRequire = module.require.bind(module);
  module.require = name => name === 'occt-wasm' ? occt : baseRequire(name);
  module._compile(ts.transpileModule(
    fs.readFileSync(file, 'utf8'),
    {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
  ).outputText, file);
};
const {cylinderReference,updateCylinderMate}=require('./cylinderMateLinks');
const {rebuildPlanarMates}=require('./rebuildPlanarMates');
const {verifyImportedPlanarMates}=require('./assemblyPlanarMateImport');

(async()=>{
  occt=await import('occt-wasm');
  const {ExactKernelBackend}=require('../kernel/backend');
  const kernel=await occt.OcctKernel.init();
  try {
    const backend=new ExactKernelBackend(kernel);
    const cylinder=(x,radius)=>backend.execute({op:'cylinder',radius,height:10,origin:[x,0,0]}).brep;
    const instances=[{id:'A',sourceBodyId:'a',name:'A'},{id:'B',sourceBodyId:'b',name:'B'}];
    const original={instances,bodies:[{id:'a',name:'a',brep:cylinder(0,4)},{id:'b',name:'b',brep:cylinder(0,2)}]};
    const inspect=async brep=>backend.inspectPlanarFaces(brep);
    const [a,b]=await Promise.all(original.bodies.map(async body=>(await inspect(body.brep)).cylinders[0]));
    const mate={leaderId:'A',followerId:'B',coaxial:true,coaxialAxis:a.direction,coaxialPivot:a.origin,
      translation:[0,0,0],quaternion:[0,0,0,1],axialOffset:2,coaxialAngle:25,
      axialLimits:[-4,4],angularLimits:[0,30],
      cylinderFaces:{leader:cylinderReference(original,'A',a.faceIndex),follower:cylinderReference(original,'B',b.faceIndex)}};
    const doc={assemblyInstances:instances,assemblyFixedMates:[mate],exactModel:original};
    const before=JSON.stringify(doc);
    const moved={instances,bodies:[{...original.bodies[0],brep:cylinder(6,5)},original.bodies[1]]};
    const rebuild=(model,choose)=>rebuildPlanarMates(doc,{},model,[mate],{inspectPlanarFaces:inspect},choose);
    const [changed]=await rebuild(moved);
    assert.deepEqual(changed.translation,[6,0,0]);
    assert.deepEqual(changed.coaxialPivot,[6,0,5]);
    for(const key of ['axialOffset','coaxialAngle','angularLimits','axialLimits'])assert.deepEqual(changed[key],mate[key]);
    assert.notEqual(changed.cylinderFaces.leader.snapshotDigest,mate.cylinderFaces.leader.snapshotDigest);
    await verifyImportedPlanarMates({...doc,exactModel:moved,assemblyFixedMates:[changed]},inspect);
    await assert.rejects(verifyImportedPlanarMates({...doc,exactModel:moved},inspect),/изменилась/);
    for(const edit of [{translation:[1,0,0]},{coaxialPivot:[5,0,0]},{coaxialAxis:[1,0,0]}]){
      await assert.rejects(updateCylinderMate({...mate,...edit},original,original,inspect),/не соответствует/);
    }
    const bore=backend.execute({op:'boolean',kind:'cut',a:cylinder(6,5),b:cylinder(6,1)});
    const multiple={instances,bodies:[{...original.bodies[0],brep:bore.brep},original.bodies[1]]};
    await assert.rejects(rebuild(multiple),/Неоднозначная/);
    await assert.rejects(rebuild(multiple,async()=>{throw Error('Cancelled')}),/Cancelled/);
    await assert.rejects(rebuild(multiple,async()=>999),/не найдена/);
    let index;
    const [manual]=await rebuild(multiple,async request=>{
      assert.equal(request.cylinders.length,2);
      index=request.cylinders.find(face=>face.radius===1).faceIndex;
      return index;
    });
    assert.equal(manual.cylinderFaces.leader.faceIndex,index);
    await verifyImportedPlanarMates({...doc,exactModel:multiple,assemblyFixedMates:[manual]},inspect);
    const box=backend.execute({op:'box',size:[2,2,2],origin:[0,0,0]});
    await assert.rejects(rebuild({instances,bodies:[{id:'a',brep:box.brep},original.bodies[1]]}),/нет цилиндрических/);
    assert.equal(JSON.stringify(doc),before);
    console.log('PASS OCCT linked cylinders, ambiguity, replacement, cancellation, lost faces and pose checks');
  } finally {kernel[Symbol.dispose]();}
})().catch(error=>{console.error(error);process.exitCode=1;});
