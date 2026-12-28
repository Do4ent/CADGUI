const assert = require('node:assert/strict');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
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

const {captureAssemblyPlanarFaceReference, resolveAssemblyPlanarFaceReference, validateAssemblyPlanarFaceReference} =
  require('./assemblyFaceReferences.ts');

async function main() {
  const original = {id:'source', brep:'CASCADE Topology V3\nснимок\n'};
  const other = {...original, id:'copy'};
  const first = {id:'first', sourceBodyId:'source'};
  const second = {...first, id:'second'};
  const sources = {instances:[first,second], bodies:[original,other]};
  const plane = {faceIndex:3, origin:[2,0,0], normal:[-1,0,0]};
  const inspect = async brep => ({kind:'planar-faces', brep, faces:[plane]});
  const reference = await captureAssemblyPlanarFaceReference(sources, first.id, 3, inspect);
  assert.deepEqual(reference, {
    version:1, occurrenceId:'first', sourceBodyId:'source',
    snapshotDigest:createHash('sha256').update(original.brep).digest('hex'), faceIndex:3,
  });
  const secondReference = await captureAssemblyPlanarFaceReference(sources, second.id, 3, inspect);
  assert.notDeepEqual(secondReference, reference);
  assert.equal(secondReference.snapshotDigest, reference.snapshotDigest);

  const moved = {instances:[{...first,name:'renamed',parentId:'group',rotation:[10,20,30]}],
    bodies:[{...original,color:'#ffffff',visible:false}]};
  const reopened = validateAssemblyPlanarFaceReference(JSON.parse(JSON.stringify(reference)));
  const resolved = await resolveAssemblyPlanarFaceReference(moved, reopened, inspect);
  assert.deepEqual(resolved, {status:'resolved', face:plane});
  resolved.face.origin[0] = 100;
  assert.equal(plane.origin[0], 2);

  const mustNotInspect = async () => { throw Error('Unexpected kernel inspection'); };
  const changed = {...sources, bodies:[{...original,brep:original.brep + '\n'},other]};
  const switched = {...sources, instances:[{...first,sourceBodyId:'copy'}]};
  const reusedBody = {...original};
  const reusedSources = {...sources,bodies:[reusedBody,other]};
  assert.equal((await resolveAssemblyPlanarFaceReference(reusedSources, reference, inspect)).status, 'resolved');
  reusedBody.brep += '\n';
  assert.deepEqual(await resolveAssemblyPlanarFaceReference(reusedSources, reference, mustNotInspect), {status:'stale'});
  for (const snapshot of [changed,switched]) {
    assert.deepEqual(await resolveAssemblyPlanarFaceReference(snapshot, reference, mustNotInspect), {status:'stale'});
  }
  for (const snapshot of [{...sources,instances:[second]},{...sources,bodies:[other]}]) {
    assert.deepEqual(await resolveAssemblyPlanarFaceReference(snapshot, reference, mustNotInspect), {status:'broken'});
  }
  await assert.rejects(resolveAssemblyPlanarFaceReference(
    {...sources,bodies:[{...original,brep:original.brep + '\ud800'},other]}, reference, mustNotInspect,
  ), /Unicode/);
  const emptyInspection = async brep => ({kind:'planar-faces',brep,faces:[]});
  assert.deepEqual(await resolveAssemblyPlanarFaceReference(sources, reference, emptyInspection), {status:'unavailable'});
  await assert.rejects(captureAssemblyPlanarFaceReference(sources, first.id, 2, emptyInspection), /не найдена/);
  await assert.rejects(captureAssemblyPlanarFaceReference(sources, first.id, -1, mustNotInspect), /индекс/);
  await assert.rejects(resolveAssemblyPlanarFaceReference(sources, reference, async () => inspect('old')), /другому снимку/);
  await assert.rejects(resolveAssemblyPlanarFaceReference(sources, reference,
    async brep => ({kind:'planar-faces',brep,faces:[plane,plane]})), /Неоднозначный/);
  await assert.rejects(resolveAssemblyPlanarFaceReference(sources, reference,
    async brep => ({kind:'planar-faces',brep,faces:[{...plane,normal:[0,0,0]}]})), /плоскость/);

  for (const invalid of [
    {...reference,version:2}, {...reference,faceIndex:1.5}, {...reference,snapshotDigest:'unknown'},
    {...reference,occurrenceId:''}, {...reference,normal:[1,0,0]}, {...reference,faceIndex:Infinity},
  ]) assert.throws(() => validateAssemblyPlanarFaceReference(invalid));

  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const pending = captureAssemblyPlanarFaceReference(sources, first.id, 3, async brep => {
    await gate;
    return inspect(brep);
  });
  release();
  const oldSelection = await pending;
  assert.deepEqual(await resolveAssemblyPlanarFaceReference(changed, oldSelection, mustNotInspect), {status:'stale'});
  occt = await import('occt-wasm');
  const {ExactKernelBackend} = require('../kernel/backend.ts');
  const kernel = await occt.OcctKernel.init();
  try {
    const backend = new ExactKernelBackend(kernel);
    const native = backend.execute({op:'cylinder',radius:2,height:5,origin:[1,2,3]});
    const actualSources = {instances:[first,second],bodies:[{...original,brep:native.brep}]};
    const actualInspect = async brep => backend.inspectPlanarFaces(brep);
    const inspection = await actualInspect(native.brep);
    assert.equal(inspection.faces.length,2);
    for (const cap of inspection.faces) {
      const selected = await captureAssemblyPlanarFaceReference(actualSources, second.id, cap.faceIndex, actualInspect);
      const restored = JSON.parse(JSON.stringify(selected));
      assert.deepEqual(await resolveAssemblyPlanarFaceReference(actualSources,restored,actualInspect), {status:'resolved',face:cap});
    }
    const {hingeAssemblyMateFromPoses, resolveAssemblyPoses, reverseMateAxis, sliderAssemblyMateFromPoses} = require('./assemblyMates.ts');
    const placements = [
      {id: 'leader', position: [10, 20, 30], rotation: [0, 0, 90]},
      {id: 'follower', position: [7, 22, 34], rotation: [30, -20, 15]},
    ];
    const initial = resolveAssemblyPoses(placements, []);
    const near = (value, expected) => {
      assert.equal(value.length, expected.length);
      expected.forEach((v, i) => assert.ok(Math.abs(value[i] - v) < 1e-8, `${value} ≠ ${expected}`));
    };
    // A cylinder contributes only its direction. Its off-centre axis must not
    // snap the follower to the shaft or rotate the follower into alignment.
    assert.equal(inspection.cylinders.length, 1);
    const [shaft] = inspection.cylinders;
    near(shaft.origin, [1, 2, 5.5]);
    near(shaft.direction, [0, 0, 1]);
    const tilted = [{...placements[0], rotation: [0, 90, 0]}, placements[1]];
    const tiltedWorld = resolveAssemblyPoses(tilted, []);
    const rail = sliderAssemblyMateFromPoses(tiltedWorld, 'leader', 'follower', 4, shaft.direction, [-2, 4]);
    shaft.direction.fill(0);
    const reopened = JSON.parse(JSON.stringify(rail));
    near(reopened.sliderAxis, [0, 0, 1]);
    for (const sliderOffset of [4, 0, -2]) {
      const pose = resolveAssemblyPoses(tilted, [{...reopened, sliderOffset}]).get('follower');
      near(pose.position, [7 + sliderOffset, 22, 34]);
      near(pose.quaternion, tiltedWorld.get('follower').quaternion);
    }
    console.log('PASS signed travel along a rotated OCCT cylinder axis without alignment or zero-pose drift');

    const prism = backend.execute({
      op: 'extrude-sketch', plane: 'XY', origin: [8, 2, 1], depth: 6,
      points: [[0, 0], [4, 0], [0, 3]],
    });
    const {faces} = backend.inspectPlanarFaces(prism.brep);
    const slope = faces.find(({normal: [x, y]}) => Math.abs(x * y) > 0.1);
    assert.ok(slope);
    near(slope.normal, [0.6, 0.8, 0]);
    const mate = sliderAssemblyMateFromPoses(initial, 'leader', 'follower', 5, slope.normal, [-5, 5]);
    const pivot = [2, 3, 0];
    const hinge = hingeAssemblyMateFromPoses(initial, 'leader', 'follower', 90, slope.normal, pivot, [0, 90]);
    pivot.fill(0);
    slope.normal.fill(0);
    const savedHinge = JSON.parse(JSON.stringify(hinge));
    near(savedHinge.hingeAxis, [0.6, 0.8, 0]);
    near(savedHinge.hingePivot, [2, 3, 0]);
    // The follower starts four millimetres above the typed pivot in the leader frame.
    // A quarter turn around (0.6, 0.8, 0) gives a radial vector of (3.2, -2.4, 0).
    const hinged = patch => resolveAssemblyPoses(placements, [{...savedHinge, ...patch}]).get('follower');
    near(hinged({}).position, [9.4, 25.2, 30]);
    near(hinged({hingeAxis: reverseMateAxis(savedHinge.hingeAxis)}).position, [4.6, 18.8, 30]);
    near(hinged({hingeAngle: 0}).position, placements[1].position);
    console.log('PASS hinge follows an oblique OCCT normal through an independent pivot in a rotated leader frame');

    const stored = JSON.parse(JSON.stringify(mate));
    near(stored.sliderAxis, [0.6, 0.8, 0]);
    // The local displacement (3, 4, 0) rotates to (-4, 3, 0) in world space.
    for (const [sliderOffset, expected] of [[5, [3, 25, 34]], [-5, [11, 19, 34]]]) {
      const pose = resolveAssemblyPoses(placements, [{...stored, sliderOffset}]).get('follower');
      near(pose.position, expected);
      near(pose.quaternion, initial.get('follower').quaternion);
    }
    console.log('PASS signed slider travel along an oblique OCCT face normal in a rotated leader frame');
    assert.equal(kernel.shapeCount,0);
  } finally {
    kernel[Symbol.dispose]();
  }
  console.log('PASS exact snapshot and occurrence-bound planar face capture, reopen and fail-closed resolution');
}

main().catch(error => {console.error(error);process.exitCode=1;});
