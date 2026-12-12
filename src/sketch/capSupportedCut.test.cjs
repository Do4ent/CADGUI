const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function createLoader(occt) {
  const modules = new Map();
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
        if (name === '../kernel/client') {
          return {kernelClient: {
            execute() { throw Error('Unexpected browser client'); },
            inspectPlanarFaces() { throw Error('Unexpected browser client'); },
          }};
        }
        if (!name.startsWith('.')) return require(name);
        return load(path.resolve(path.dirname(filename), name + '.ts'));
      },
    });
    return exports;
  }
  return load;
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
}

async function main() {
  const occt = await import('occt-wasm');
  const load = createLoader(occt);
  const {ExactKernelBackend} = load('../kernel/backend.ts');
  const {createExactModelState} = load('../kernel/model.ts');
  const {createCircleSketch, createRectangleSketch} = load('model.ts');
  const {rebuildSketchBodies} = load('rebuild.ts');
  const kernel = await occt.OcctKernel.init();

  try {
    const backend = new ExactKernelBackend(kernel);
    const run = request => backend.execute(request);
    const inspect = async brep => backend.inspectPlanarFaces(brep);
    const plate = {...createRectangleSketch('plate-profile', 10, 10), origin: [-5, -5, 0]};
    const hole = {...createCircleSketch('hole-profile', 1), origin: [2, 3, 10]};
    const extrusion = {id: 'plate', sketchId: plate.id, bodyId: 'plate-body', depth: 10};
    const cut = {
      id: 'hole', sketchId: hole.id, bodyId: 'hole-body', targetBodyId: extrusion.bodyId,
      depth: 2, targetCap: {featureId: extrusion.id, role: 'end-cap'},
    };
    const source = {
      version: 1, units: 'mm', sketches: [plate, hole], extrusions: [extrusion], cuts: [cut],
    };
    const withDepth = depth => ({...source, extrusions: [{...extrusion, depth}]});
    const inputSnapshot = JSON.stringify(source);
    let base = createExactModelState();

    for (const [depth, floorZ] of [[10, 8], [14, 12], [-14, -12]]) {
      const previousSnapshot = JSON.stringify(base);
      const inspectedBReps = [];
      const rebuilt = await rebuildSketchBodies(withDepth(depth), base, async request => run(request), async brep => {
        inspectedBReps.push(brep);
        return inspect(brep);
      });
      const plateBody = rebuilt.bodies.find(body => body.id === extrusion.bodyId);
      const cutBody = rebuilt.bodies.find(body => body.id === cut.bodyId);
      assert.deepEqual(inspectedBReps, [plateBody.brep]);
      const result = run({op: 'inspect', brep: cutBody.brep});
      assert.equal(result.topology.solids, 1);
      near(result.volume, 100 * Math.abs(depth) - 2 * Math.PI);
      const {faces} = await inspect(cutBody.brep);
      const floor = faces.filter(face => Math.abs(face.origin[2] - floorZ) < 1e-6);
      assert.equal(floor.length, 1, `Expected a unique cavity floor at Z=${floorZ}`);
      near(floor[0].origin[0], hole.origin[0]);
      near(floor[0].origin[1], hole.origin[1]);
      near(floor[0].normal[2], Math.sign(depth));
      assert.equal(JSON.stringify(base), previousSnapshot);
      assert.equal(JSON.stringify(source), inputSnapshot);
      base = rebuilt;
    }

    const saved = JSON.stringify(base);
    const edited = withDepth(16);
    const editedSnapshot = JSON.stringify(edited);
    const operations = [];
    await assert.rejects(() => rebuildSketchBodies(edited, base, async request => {
      operations.push(request.op);
      return run(request);
    }, async brep => ({...await inspect(brep), faces: []})));
    assert.deepEqual(operations, ['extrude-sketch']);
    assert.equal(JSON.stringify(base), saved);
    assert.equal(JSON.stringify(edited), editedSnapshot);

    const disjoint = {...edited, sketches: [plate, {...hole, origin: [50, 50, 10]}]};
    const disjointSnapshot = JSON.stringify(disjoint);
    operations.length = 0;
    await assert.rejects(() => rebuildSketchBodies(disjoint, base, async request => {
      operations.push(request.op);
      return run(request);
    }, inspect));
    assert.deepEqual(operations, ['extrude-sketch', 'cut-region']);
    assert.equal(JSON.stringify(base), saved);
    assert.equal(JSON.stringify(disjoint), disjointSnapshot);
    assert.equal(kernel.shapeCount, 0);
    console.log('PASS: OCCT cap-supported cut depth edits, cavity floors, volume and failure atomicity');
  } finally {
    kernel[Symbol.dispose]();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
