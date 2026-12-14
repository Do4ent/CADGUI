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

  // The opening follows its cap through a topology and extrusion sign change.
  const shell = {id: 'shell', bodyId: 'hollow', sourceBodyId: feature.bodyId,
    role: 'start-cap', thickness: 0.25, direction: 'inward'};
  const withShell = state => ({...state, shellFeatures: [shell]});
  const buildShell = (state, base, inspector = inspect) => rebuildSketchBodies(
    withShell(state), base, async request => backend.execute(request), inspector);
  const hollow = await buildShell(source, original);
  const cylinder = await buildShell(edited, hollow);
  const shellBody = exact => exact.bodies.find(body => body.id === shell.bodyId);
  const inside = (await inspect(shellBody(cylinder).brep)).faces;
  assert.ok(inside.some(face => Math.abs(face.origin[1] - 24.75) < 1e-6 && face.normal[1] < -0.99));
  const volume = backend.execute({op: 'inspect', brep: shellBody(cylinder).brep}).volume;
  assert.ok(Math.abs(volume - Math.PI * (4 * 8 - 1.75 ** 2 * 7.75)) < 1e-6);
  const roundTrip = parseDocument(serializeDocument({...createDocument('shell-test'),
    sketchModel: withShell(edited), exactModel: cylinder}));
  assert.deepEqual({...roundTrip.sketchModel.shellFeatures[0]}, shell);
  const snapshot = JSON.stringify(cylinder);
  await assert.rejects(buildShell({...edited, extrusions: [{...feature, depth: 0.2}]}, cylinder), /глубины/);
  await assert.rejects(buildShell(edited, cylinder, async () => ({faces: []})), /грань/);
  assert.equal(JSON.stringify(cylinder), snapshot);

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


async function testSides(backend) {
  const {createRectangleSketch} = load('model.ts');
  const {createExactModelState} = load('../kernel/model.ts');
  const {rebuildSketchBodies} = load('rebuild.ts');
  const {resolveExtrusionSideReference} = load('extrusionSideReferences.ts');
  const {createDocument, serializeDocument, parseDocument} = load('../documents/documentModel.ts');

  const empty = createExactModelState();
  const rebuild = (state, base) => rebuildSketchBodies(state, base, async request => backend.execute(request));
  const inspect = async brep => backend.inspectPlanarFaces(brep);
  const feature = {id: 'extrude', sketchId: 'side-profile', bodyId: 'native', depth: 5};
  const right = {featureId: feature.id, sketchId: feature.sketchId, startId: 'p3', endId: 'p2'};
  const closing = {...right, startId: 'p1', endId: 'p4'};
  const origin = [4, 17, -3];

  async function checkSide(state, exact, reference, axis, coordinate, direction) {
    const result = await resolveExtrusionSideReference(state, exact, reference, inspect);
    assert.equal(result.status, 'resolved', `${state.sketches[0].plane}: ${JSON.stringify(result)}`);
    assert.equal(result.bodyId, feature.bodyId);
    assert.ok(Number.isInteger(result.face.faceIndex) && result.face.faceIndex >= 0);
    assert.ok(Math.abs(result.face.origin[axis] - coordinate) < 1e-8);
    const normal = [0, 0, 0];
    normal[axis] = direction;
    assert.ok(Math.hypot(...result.face.normal.map((value, i) => value - normal[i])) < 1e-8);
    return result.face;
  }

  for (const [plane, axis] of [['XY', 0], ['XZ', 0], ['YZ', 1]]) {
    const sketch = {...createRectangleSketch(feature.sketchId, 2, 3), plane, origin};
    for (const depth of [5, -5]) {
      const source = {version: 1, units: 'mm', sketches: [sketch], extrusions: [{...feature, depth}]};
      const original = await rebuild(source, empty);
      const initialRight = await checkSide(source, original, right, axis, origin[axis] + 2, 1);
      const initialClosing = await checkSide(source, original, closing, axis, origin[axis], -1);
      assert.notEqual(initialRight.faceIndex, initialClosing.faceIndex);
    }
  }

  const sketch = {...createRectangleSketch(feature.sketchId, 2, 3), plane: 'YZ', origin};
  const source = {version: 1, units: 'mm', sketches: [sketch], extrusions: [feature]};
  const original = await rebuild(source, empty);
  const editedSketch = {
    ...sketch,
    points: [...sketch.points.slice(2), ...sketch.points.slice(0, 2)],
    constraints: sketch.constraints.map(constraint => constraint.id === 'width'
      ? {...constraint, value: 7}
      : constraint),
  };
  const edited = {...source, sketches: [editedSketch], extrusions: [{...feature, depth: -8}]};
  const rebuilt = await rebuild(edited, original);
  assert.notEqual(rebuilt.bodies[0].brep, original.bodies[0].brep);
  const editedRight = await checkSide(edited, rebuilt, right, 1, 24, 1);
  await checkSide(source, original, right, 1, 19, 1);

  // Direct edge consumers share one indexed catalog, including on a new BREP.
  const {inspectModifierSource} = load('edgeModifier.ts');
  const catalog = async (brep, includeEdges) => backend.inspectPlanarFaces(brep, includeEdges);
  const direct = (state, exact) => inspectModifierSource(state, exact, feature.id, {inspectPlanarFaces: catalog});
  const initialRows = await direct(source, original);
  const editedRows = await direct(edited, rebuilt);
  assert.equal(initialRows.length, 12);
  assert.equal(new Set(initialRows.map(row => row.key)).size, 12);
  assert.deepEqual(initialRows.map(row => row.key).sort(), editedRows.map(row => row.key).sort());
  const rim = initialRows.find(row => row.label.includes('Конечная грань') && row.label.includes('p2 → p3'));
  const corner = initialRows.find(row => row.label.includes('p1 → p2') && row.label.includes('p2 → p3'));
  const newIndex = editedRows.find(row => row.key === rim.key).targets[0];
  assert.notEqual(rim.targets[0], newIndex);
  const edgeModifiers = [rim, corner].map((row, i) => ({
    id: 'edge-' + i, bodyId: 'output-' + i, sourceBodyId: feature.bodyId,
    kind: i ? 'fillet' : 'chamfer', edgeKey: row.key, size: 0.25,
  }));
  const withEdges = (state, base, inspector) => rebuildSketchBodies(
    {...state, edgeModifiers}, base, async request => backend.execute(request), inspector);
  const first = await withEdges(source, original, catalog);
  let requests = 0;
  const second = await withEdges(edited, first, (...args) => { requests++; return catalog(...args); });
  assert.equal(requests, 1);
  for (const [i, removed] of [3 * 0.25 ** 2 / 2, 8 * 0.25 ** 2 * (1 - Math.PI / 4)].entries()) {
    const brep = second.bodies.find(body => body.id === edgeModifiers[i].bodyId).brep;
    assert.ok(Math.abs(backend.execute({op: 'inspect', brep}).volume - (7 * 3 * 8 - removed)) < 1e-6);
  }
  const beforeFailure = JSON.stringify(second);
  await assert.rejects(withEdges(edited, second, async (...args) => {
    const data = await catalog(...args);
    data.edgeFaces.push(data.edgeFaces[newIndex]);
    return data;
  }), /ребро/);
  await assert.rejects(withEdges(edited, second, async (...args) => ({
    ...await catalog(...args), brep: original.bodies[0].brep,
  })), /связи/);
  assert.equal(JSON.stringify(second), beforeFailure);

  // Rebind a reversed polygon edge after cycling vertices and reversing the extrusion.
  const draft = {id: 'taper', bodyId: 'drafted', sourceBodyId: feature.bodyId,
    sketchId: feature.sketchId, startId: right.startId, endId: right.endId,
    angle: 5, neutralRole: 'end-cap'};
  const withDraft = state => ({...state, draftFeatures: [draft]});
  const buildDraft = (state, base, inspector = inspect) => rebuildSketchBodies(
    withDraft(state), base, async request => backend.execute(request), inspector);
  const initialDraft = await buildDraft(source, original);
  let inspections = 0;
  const tapered = await buildDraft(edited, initialDraft, brep => { inspections++; return inspect(brep); });
  assert.equal(inspections, 1);
  const drafted = tapered.bodies.find(body => body.id === draft.bodyId);
  const result = backend.execute({op: 'inspect', brep: drafted.brep});
  const expected = 7 * 3 * 8 - 3 * 8 ** 2 * Math.tan(Math.PI / 36) / 2;
  assert.ok(Math.abs(result.volume - expected) < 1e-6);
  const persisted = parseDocument(serializeDocument({...createDocument('draft-test'),
    sketchModel: withDraft(edited), exactModel: tapered}));
  assert.deepEqual({...persisted.sketchModel.draftFeatures[0]}, draft);
  const snapshot = JSON.stringify(tapered);
  await assert.rejects(buildDraft(edited, tapered, async () => ({faces: []})), /грань/);
  await assert.rejects(buildDraft({...edited, extrusions: [{...feature, depth: -100}]}, tapered));
  assert.equal(JSON.stringify(tapered), snapshot);

  const nativeDocument = {...createDocument('side-reference-test'), sketchModel: edited, exactModel: rebuilt};
  const reopened = parseDocument(serializeDocument(nativeDocument));
  await checkSide(reopened.sketchModel, reopened.exactModel, right, 1, 24, 1);

  async function checkUnresolved(state, exact, reference, reason, inspector) {
    const result = await resolveExtrusionSideReference(state, exact, reference, inspector);
    assert.equal(result.status, 'unresolved');
    assert.equal(result.reason, reason);
  }

  let inspectionCalls = 0;
  await checkUnresolved(edited, rebuilt, {...right, startId: 'p4'}, 'missing-edge', async () => {
    inspectionCalls++;
    throw Error('A nonadjacent point pair reached inspection');
  });
  assert.equal(inspectionCalls, 0);

  await checkUnresolved(edited, rebuilt, right, 'ambiguous-side', async brep => {
    const catalog = await inspect(brep);
    const duplicate = {...editedRight, faceIndex: Math.max(...catalog.faces.map(face => face.faceIndex)) + 1};
    return {...catalog, faces: [...catalog.faces, duplicate]};
  });
  await checkUnresolved(edited, rebuilt, right, 'missing-side', async brep => {
    const catalog = await inspect(brep);
    return {...catalog, faces: catalog.faces.filter(face => face.faceIndex !== editedRight.faceIndex)};
  });
}

(async () => {
  occt = await import('occt-wasm');
  const kernel = await occt.OcctKernel.init();
  try {
    const {ExactKernelBackend} = load('../kernel/backend.ts');
    const backend = new ExactKernelBackend(kernel);
    await testCaps(backend);
    await testSides(backend);
    assert.equal(kernel.shapeCount, 0);
    console.log('PASS semantic extrusion cap and side references across signed rebuilds, profile edits, native reopen and ambiguity');
  } finally {
    kernel[Symbol.dispose]();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
