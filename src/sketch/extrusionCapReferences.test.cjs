const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const modules = new Map();
let occt;
function load(filename) {
  filename = path.resolve(__dirname, filename);
  if (modules.has(filename)) return modules.get(filename);
  const exports = {};
  modules.set(filename, exports);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText;
  vm.runInNewContext(code, {
    exports, Float32Array, Int32Array, Uint32Array,
    require(name) {
      if (name === 'occt-wasm') return occt;
      if (!name.startsWith('.')) return require(name);
      if (name === '../kernel/client') {
        return {kernelClient: {execute() { throw Error('Unexpected browser client'); }}};
      }
      return load(path.resolve(path.dirname(filename), name + '.ts'));
    },
  });
  return exports;
}

async function testCaps(backend) {
  const {createRectangleSketch, createCircleSketch} = load('model.ts');
  const {createExactModelState} = load('../kernel/model.ts');
  const {rebuildSketchBodies} = load('rebuild.ts');
  const {resolveExtrusionCapReference} = load('extrusionCapReferences.ts');
  const {createDocument, serializeDocument, parseDocument} = load('../documents/documentModel.ts');

  const empty = createExactModelState();
  const sketch = {...createRectangleSketch('profile', 2, 3), plane: 'XZ', origin: [4, 17, -3]};
  const feature = {id: 'extrude', sketchId: sketch.id, bodyId: 'native', depth: 5};
  const source = {version: 1, units: 'mm', sketches: [sketch], extrusions: [feature]};
  const start = {featureId: feature.id, role: 'start-cap'};
  const end = {featureId: feature.id, role: 'end-cap'};
  const rebuild = (state, base) => rebuildSketchBodies(state, base, async request => backend.execute(request));
  const inspect = async brep => backend.inspectPlanarFaces(brep);

  async function checkCap(state, exact, reference, y, normalY) {
    const result = await resolveExtrusionCapReference(state, exact, reference, inspect);
    assert.equal(result.status, 'resolved');
    assert.equal(result.bodyId, feature.bodyId);
    assert.ok(Number.isInteger(result.face.faceIndex) && result.face.faceIndex >= 0);
    assert.ok(Math.abs(result.face.origin[1] - y) < 1e-8);
    assert.ok(Math.hypot(result.face.normal[0], result.face.normal[1] - normalY, result.face.normal[2]) < 1e-8);
    return result.face;
  }

  const original = await rebuild(source, empty);
  const initialStart = await checkCap(source, original, start, 17, 1);
  const initialEnd = await checkCap(source, original, end, 12, -1);
  assert.notEqual(initialStart.faceIndex, initialEnd.faceIndex);

  // The profile edit changes the native face topology. The signed depth edit
  // moves the end cap through the start cap and reverses the normals.
  const circle = {...createCircleSketch(sketch.id, 2), plane: sketch.plane, origin: sketch.origin};
  const unrelated = createRectangleSketch('unrelated', 1, 1);
  const edited = {...source, sketches: [unrelated, circle], extrusions: [{...feature, depth: -8}]};
  const rebuilt = await rebuild(edited, original);
  assert.notEqual(original.bodies[0].brep, rebuilt.bodies[0].brep);
  const nextStart = await checkCap(edited, rebuilt, start, 17, -1);
  const nextEnd = await checkCap(edited, rebuilt, end, 25, 1);
  assert.ok(nextStart.faceIndex !== initialStart.faceIndex || nextEnd.faceIndex !== initialEnd.faceIndex);

  const nativeDocument = {...createDocument('cap-reference-test'), sketchModel: edited, exactModel: rebuilt};
  const reopened = parseDocument(serializeDocument(nativeDocument));
  await checkCap(reopened.sketchModel, reopened.exactModel, start, 17, -1);
  await checkCap(reopened.sketchModel, reopened.exactModel, end, 25, 1);
  await checkCap(source, original, start, 17, 1);
  await checkCap(source, original, end, 12, -1);

  let inspectionCalls = 0;
  async function checkUnresolved(state, exact, reference, reason, inspector = async () => {
    inspectionCalls++;
    throw Error('Invalid source reached inspection');
  }) {
    const result = await resolveExtrusionCapReference(state, exact, reference, inspector);
    assert.equal(result.status, 'unresolved');
    assert.equal(result.reason, reason);
  }

  await checkUnresolved(source, original, {...end, role: 'side'}, 'invalid-reference');
  await checkUnresolved(source, original, {...end, featureId: 'deleted'}, 'missing-extrusion');
  await checkUnresolved({...source, sketches: []}, original, end, 'missing-sketch');
  await checkUnresolved(source, empty, end, 'missing-body');
  await checkUnresolved({...source, suppressedFeatures: [{
    featureId: feature.id,
    output: {name: 'Cap body', visible: true, color: '#2378e8'},
  }]}, original, end, 'suppressed');
  await checkUnresolved({...source, extrusions: [{...feature, depth: 0}]}, original, end, 'invalid-source');
  await checkUnresolved({...source, fusions: [{
    id: 'conflicting-output', bodyId: feature.bodyId, aBodyId: 'first', bBodyId: 'second',
  }]}, original, end, 'invalid-source');
  assert.equal(inspectionCalls, 0);

  const otherBody = backend.execute({op: 'box', size: [2, 3, 5], origin: [50, 50, 50]});
  const replacement = {...original, bodies: [{...original.bodies[0], brep: otherBody.brep}]};
  await checkUnresolved(source, replacement, end, 'missing-cap', inspect);

  await checkUnresolved(source, original, end, 'ambiguous-cap', async brep => {
    const catalog = await inspect(brep);
    const duplicate = {...initialEnd, faceIndex: Math.max(...catalog.faces.map(face => face.faceIndex)) + 1};
    return {...catalog, faces: [...catalog.faces, duplicate]};
  });
  await checkUnresolved(edited, rebuilt, end, 'inspection-failed', () => inspect(original.bodies[0].brep));
  await checkUnresolved(source, original, end, 'inspection-failed', async () => {
    throw Error('Inspector unavailable');
  });
}

(async () => {
  occt = await import('occt-wasm');
  const kernel = await occt.OcctKernel.init();
  try {
    const {ExactKernelBackend} = load('../kernel/backend.ts');
    await testCaps(new ExactKernelBackend(kernel));
    assert.equal(kernel.shapeCount, 0);
    console.log('PASS semantic cap references across signed XZ rebuilds, profile edits, native reopen and ambiguity');
  } finally {
    kernel[Symbol.dispose]();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
