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

async function testRebind(backend) {
  const {rebindPlanarFace} = load('rebindPlanarFace.ts');
  const {createRectangleSketch} = load('model.ts');
  const {createExactModelState, upsertExactBody} = load('../kernel/model.ts');
  const {rebuildSketchBodies} = load('rebuild.ts');

  const sketch = createRectangleSketch('profile', 10, 10);
  const extrusion = {id: 'extrusion', sketchId: sketch.id, bodyId: 'plate', depth: 10};
  const cut = {id: 'cut', bodyId: 'trimmed', aBodyId: 'plate', bBodyId: 'tool', operation: 'cut'};
  const source = {version: 1, units: 'mm', sketches: [sketch], extrusions: [extrusion], bodyBooleans: [cut]};
  const edited = {...source, extrusions: [{...extrusion, depth: 15}]};
  const client = {
    async inspectBooleanTopology(request) { return backend.inspectBooleanTopology(request); },
    async inspectPlanarFaces(brep) { return backend.inspectPlanarFaces(brep); },
  };
  const rebuild = (state, exact) => rebuildSketchBodies(state, exact, async request => backend.execute(request));
  const body = (exact, id) => exact.bodies.find(item => item.id === id);
  const findFace = async (exact, id, axis, coordinate, direction) => {
    const {faces} = await client.inspectPlanarFaces(body(exact, id).brep);
    const matches = faces.filter(face =>
      Math.abs(face.origin[axis] - coordinate) < 1e-6 && Math.abs(face.normal[axis] - direction) < 1e-9);
    assert.equal(matches.length, 1);
    return matches[0].faceIndex;
  };
  const withTool = (exact, x) => upsertExactBody(exact, {
    id: 'tool', name: 'Tool', color: '#2378e8', visible: true,
    brep: backend.execute({op: 'box', size: [3, 12, 20], origin: [x, -1, -1]}).brep,
  });
  const oldExact = await rebuild(source, withTool(createExactModelState(), 8));
  const newExact = await rebuild(edited, oldExact);
  const oldTop = await findFace(oldExact, 'plate', 2, 10, 1);
  const newTop = await findFace(newExact, 'plate', 2, 15, 1);
  assert.equal(await rebindPlanarFace(source, oldExact, edited, newExact, 'plate', oldTop, client), newTop);

  // Exercise ordinal changes independent of OCCT's native traversal order.
  const renumbered = {...client, async inspectPlanarFaces(brep) {
    const catalog = await client.inspectPlanarFaces(brep);
    if (brep !== body(newExact, 'plate').brep) return catalog;
    return {...catalog, faces: catalog.faces.map(face => ({...face, faceIndex: face.faceIndex + 30}))};
  }};
  const wall = await findFace(oldExact, 'plate', 1, 0, -1);
  const newWall = await findFace(newExact, 'plate', 1, 0, -1);
  assert.equal(await rebindPlanarFace(source, oldExact, edited, newExact, 'plate', wall, renumbered), newWall + 30);

  const oldTrimmedTop = await findFace(oldExact, 'trimmed', 2, 10, 1);
  const newTrimmedTop = await findFace(newExact, 'trimmed', 2, 15, 1);
  assert.equal(await rebindPlanarFace(source, oldExact, edited, newExact, 'trimmed', oldTrimmedTop, client),
    newTrimmedTop);

  const split = await rebuild(edited, withTool(newExact, 4));
  await assert.rejects(
    rebindPlanarFace(source, oldExact, edited, split, 'trimmed', oldTrimmedTop, client), /разделилась/);
  const deletedWall = await findFace(oldExact, 'trimmed', 0, 0, -1);
  const lost = await rebuild(edited, withTool(newExact, -1));
  await assert.rejects(
    rebindPlanarFace(source, oldExact, edited, lost, 'trimmed', deletedWall, client), /исчезла/);
  const generatedWall = await findFace(oldExact, 'trimmed', 0, 8, 1);
  await assert.rejects(
    rebindPlanarFace(source, oldExact, edited, newExact, 'trimmed', generatedWall, client), /устойчивое имя/);

  const changeHistory = (status, targets) => ({...client, async inspectBooleanTopology(request) {
    const history = await client.inspectBooleanTopology(request);
    if (request.result !== body(newExact, 'trimmed').brep) return history;
    return {...history, entries: history.entries.map(entry =>
      entry.kind === 'face' && entry.targets.includes(newTrimmedTop)
        ? {...entry, status, targets}
        : entry)};
  }});
  await assert.rejects(
    rebindPlanarFace(source, oldExact, edited, newExact, 'trimmed', oldTrimmedTop, changeHistory('unknown', [])),
    /подтвердить историю/);
  await assert.rejects(
    rebindPlanarFace(source, oldExact, edited, newExact, 'trimmed', oldTrimmedTop,
      changeHistory('merged', [newTrimmedTop])),
    /слилась/);
  const nonPlanar = {...client, async inspectPlanarFaces(brep) {
    const catalog = await client.inspectPlanarFaces(brep);
    if (brep !== body(newExact, 'trimmed').brep) return catalog;
    return {...catalog, faces: catalog.faces.filter(face => face.faceIndex !== newTrimmedTop)};
  }};
  await assert.rejects(
    rebindPlanarFace(source, oldExact, edited, newExact, 'trimmed', oldTrimmedTop, nonPlanar), /не является плоской/);
  await assert.rejects(
    rebindPlanarFace(source, oldExact, edited, newExact, 'tool', 0, client), /не поддерживается/);
}

(async () => {
  occt = await import('occt-wasm');
  const kernel = await occt.OcctKernel.init();
  try {
    const {ExactKernelBackend} = load('../kernel/backend.ts');
    await testRebind(new ExactKernelBackend(kernel));
    assert.equal(kernel.shapeCount, 0);
    console.log('PASS planar face rebinding through extrusion names and OCCT Boolean lineage');
  } finally {
    kernel[Symbol.dispose]();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
