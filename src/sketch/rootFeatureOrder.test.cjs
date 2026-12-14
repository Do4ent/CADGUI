const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadModules(occt) {
  const modules = new Map();
  function load(filename) {
    const target = path.resolve(__dirname, filename);
    if (modules.has(target)) return modules.get(target);
    const exports = {};
    modules.set(target, exports);
    const code = ts.transpileModule(fs.readFileSync(target, 'utf8'), {
      compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
    }).outputText;
    vm.runInNewContext(code, {
      exports, Float32Array, Int32Array, Uint32Array, TextEncoder, structuredClone,
      require(name) {
        if (name === 'occt-wasm') return occt;
        if (name === '../kernel/client') {
          return {kernelClient: {execute() { throw Error('Unexpected browser client'); }}};
        }
        if (name.startsWith('.')) return load(path.resolve(path.dirname(target), name + '.ts'));
        return require(name);
      },
    }, {filename: target});
    return exports;
  }
  return load;
}

async function main() {
  const occt = await import('occt-wasm');
  const load = loadModules(occt);
  const {ExactKernelBackend} = load('../kernel/backend.ts');
  const {createDocument, parseDocument, serializeDocument} = load('../documents/documentModel.ts');
  const {createExactModelState} = load('../kernel/model.ts');
  const {createCircleSketch, createRectangleSketch} = load('model.ts');
  const {planAnchoredFeatureMove, planResetRootFeatureOrder, planSiblingFeatureMove} = load('featureOrder.ts');
  const {rebuildSketchBodies} = load('rebuild.ts');
  const kernel = await occt.OcctKernel.init();

  try {
    const backend = new ExactKernelBackend(kernel);
    const run = request => {
      const shapeCount = kernel.shapeCount;
      try {
        return backend.execute(request);
      } finally {
        assert.equal(kernel.shapeCount, shapeCount);
      }
    };
    const depths = [2, 3, 4];
    const angles = [90, 180, 360];
    const featureIds = features => Array.from(features, feature => feature.id);
    const profile = createRectangleSketch('profile', 2, 3);
    const tool = {...createCircleSketch('tool', 0.5), origin: [1, 1, 2]};
    const source = {
      version: 1,
      units: 'mm',
      sketches: [profile, tool],
      extrusions: depths.map((depth, index) => ({
        id: 'extrude-' + index, sketchId: profile.id, bodyId: 'prism-' + index, depth,
      })),
      revolutions: angles.map((angle, index) => ({
        id: 'revolve-' + index, sketchId: profile.id, bodyId: 'lathe-' + index, axis: 'v', offset: 0, angle,
      })),
      cuts: [{id: 'cut', sketchId: tool.id, bodyId: 'finished-prism', targetBodyId: 'prism-0', depth: -1}],
      bodyBooleans: [{
        id: 'common', operation: 'common', aBodyId: 'prism-0', bBodyId: 'lathe-2', bodyId: 'intersection',
      }],
      derivedFeatureOrder: ['cut', 'common'],
    };
    const sourceSnapshot = JSON.stringify(source);
    const requestLabel = request => {
      if (request.op === 'extrude-sketch') return 'extrude:' + request.depth;
      if (request.op === 'revolve-region') return 'revolve:' + request.angle;
      return request.op;
    };
    const rebuild = async (state, base, expectedDispatch) => {
      const dispatch = [];
      const output = await rebuildSketchBodies(state, base, async request => {
        dispatch.push(request);
        return run(request);
      });
      assert.deepEqual(dispatch.map(requestLabel), expectedDispatch);
      const brep = id => output.bodies.find(body => body.id === id).brep;
      assert.equal(dispatch.find(request => request.op === 'cut-region').target, brep('prism-0'));
      assert.equal(dispatch.at(-1).a, brep('prism-0'));
      assert.equal(dispatch.at(-1).b, brep('lathe-2'));
      return output;
    };
    function verifyGeometry(output, absentBodies = []) {
      const expectedVolumes = new Map([
        ...depths.map((depth, index) => ['prism-' + index, 6 * depth]),
        ...angles.map((angle, index) => ['lathe-' + index, 12 * Math.PI * angle / 360]),
        ['finished-prism', 12 - Math.PI / 4],
        ['intersection', 3 * Math.PI],
      ]);
      for (const id of absentBodies) expectedVolumes.delete(id);
      assert.deepEqual(Array.from(output.bodies, body => body.id).sort(), [...expectedVolumes.keys()].sort());
      for (const body of output.bodies) {
        const {volume, topology} = run({op: 'inspect', brep: body.brep});
        assert.equal(topology.solids, 1);
        assert.ok(Math.abs(volume - expectedVolumes.get(body.id)) < 1e-6, 'volume for ' + body.id);
      }
    }

    const defaultDispatch = [
      'extrude:2', 'extrude:3', 'extrude:4', 'revolve:90', 'revolve:180', 'revolve:360', 'cut-region', 'body-boolean',
    ];
    const initial = await rebuild(source, createExactModelState(), defaultDispatch);
    const adjacentExtrusions = planSiblingFeatureMove(source, 'extrude-0', 1);
    assert.ok(adjacentExtrusions);
    assert.deepEqual(featureIds(adjacentExtrusions.extrusions), ['extrude-1', 'extrude-0', 'extrude-2']);
    const adjacent = planSiblingFeatureMove(adjacentExtrusions, 'revolve-2', -1);
    assert.ok(adjacent);
    assert.deepEqual(featureIds(adjacent.revolutions), ['revolve-0', 'revolve-2', 'revolve-1']);
    const adjacentOutput = await rebuild(adjacent, initial, [
      'extrude:3', 'extrude:2', 'extrude:4', 'revolve:90', 'revolve:360', 'revolve:180', 'cut-region', 'body-boolean',
    ]);
    verifyGeometry(adjacentOutput);

    const anchoredExtrusions = planAnchoredFeatureMove(source, 'extrude-2', 'extrude-0', 'before');
    assert.ok(anchoredExtrusions);
    const anchored = planAnchoredFeatureMove(anchoredExtrusions, 'revolve-0', 'revolve-2', 'after');
    assert.ok(anchored);
    assert.deepEqual(featureIds(anchored.extrusions), ['extrude-2', 'extrude-0', 'extrude-1']);
    assert.deepEqual(featureIds(anchored.revolutions), ['revolve-1', 'revolve-2', 'revolve-0']);
    assert.deepEqual(Array.from(anchored.derivedFeatureOrder), ['cut', 'common']);
    assert.equal(JSON.stringify(source), sourceSnapshot);

    const anchoredOutput = await rebuild(anchored, initial, [
      'extrude:4', 'extrude:2', 'extrude:3', 'revolve:180', 'revolve:360', 'revolve:90', 'cut-region', 'body-boolean',
    ]);
    verifyGeometry(anchoredOutput);

    const crossFamilyAdjacent = planSiblingFeatureMove(source, 'extrude-2', 1);
    assert.ok(crossFamilyAdjacent);
    assert.deepEqual(Array.from(crossFamilyAdjacent.rootFeatureOrder), [
      'extrude-0', 'extrude-1', 'revolve-0', 'extrude-2', 'revolve-1', 'revolve-2',
    ]);
    verifyGeometry(await rebuild(crossFamilyAdjacent, initial, [
      'extrude:2', 'extrude:3', 'revolve:90', 'extrude:4', 'revolve:180', 'revolve:360', 'cut-region', 'body-boolean',
    ]));
    const mixed = planAnchoredFeatureMove(crossFamilyAdjacent, 'revolve-2', 'extrude-0', 'before');
    assert.ok(mixed);
    const mixedOrder = ['revolve-2', 'extrude-0', 'extrude-1', 'revolve-0', 'extrude-2', 'revolve-1'];
    assert.deepEqual(Array.from(mixed.rootFeatureOrder), mixedOrder);
    assert.deepEqual(featureIds(mixed.extrusions), featureIds(source.extrusions));
    assert.deepEqual(featureIds(mixed.revolutions), featureIds(source.revolutions));
    assert.deepEqual(Array.from(mixed.derivedFeatureOrder), ['cut', 'common']);
    assert.equal(JSON.stringify(source), sourceSnapshot);

    const document = {...createDocument('root-order', 'Root feature order'), sketchModel: mixed, exactModel: initial};
    const reopened = parseDocument(serializeDocument(document));
    assert.equal(reopened.schemaVersion, 34);
    assert.deepEqual(Array.from(reopened.sketchModel.rootFeatureOrder), mixedOrder);
    verifyGeometry(await rebuild(reopened.sketchModel, reopened.exactModel, [
      'revolve:360', 'extrude:2', 'extrude:3', 'revolve:90', 'extrude:4', 'revolve:180', 'cut-region', 'body-boolean',
    ]));

    const reset = planResetRootFeatureOrder(reopened.sketchModel);
    assert.ok(reset);
    assert.equal(Object.hasOwn(reset, 'rootFeatureOrder'), false);
    verifyGeometry(await rebuild(reset, reopened.exactModel, defaultDispatch));
    assert.equal(planResetRootFeatureOrder(source), null);

    const legacy = parseDocument(JSON.stringify({...document, schemaVersion: 29, sketchModel: source}));
    assert.equal(Object.hasOwn(legacy.sketchModel, 'rootFeatureOrder'), false);
    verifyGeometry(await rebuild(legacy.sketchModel, legacy.exactModel, defaultDispatch));
    assert.throws(() => parseDocument(JSON.stringify({...document, schemaVersion: 29})));
    for (const rootFeatureOrder of [
      mixedOrder.slice(1),
      [...mixedOrder.slice(1), mixedOrder.at(-1)],
      ['cut', ...mixedOrder.slice(1)],
      ['missing', ...mixedOrder.slice(1)],
    ]) {
      assert.throws(() => parseDocument(JSON.stringify({...document, sketchModel: {...mixed, rootFeatureOrder}})));
    }

    assert.equal(planSiblingFeatureMove(source, 'extrude-0', -1), null);
    const interleaved = planSiblingFeatureMove(source, 'revolve-2', 1);
    assert.deepEqual(Array.from(interleaved.featureRebuildOrder), [
      'extrude-0', 'extrude-1', 'extrude-2', 'revolve-0', 'revolve-1', 'cut', 'revolve-2', 'common',
    ]);
    verifyGeometry(await rebuild(interleaved, createExactModelState(), [
      ...defaultDispatch.slice(0, 5), 'cut-region', 'revolve:360', 'body-boolean',
    ]));
    assert.equal(planAnchoredFeatureMove(source, 'extrude-0', 'cut', 'after'), null);
    assert.equal(planAnchoredFeatureMove(source, 'cut', 'extrude-0', 'before'), null);
    const suppressed = {
      ...source,
      suppressedFeatures: ['extrude-1', 'revolve-1'].map(featureId => ({
        featureId, output: {name: 'Suppressed solid', color: '#123456', visible: true},
      })),
    };
    assert.equal(planSiblingFeatureMove(suppressed, 'extrude-0', 1), null);
    assert.equal(planSiblingFeatureMove(suppressed, 'revolve-1', 1), null);
    assert.equal(planAnchoredFeatureMove(suppressed, 'extrude-2', 'extrude-0', 'before'), null);
    assert.equal(planAnchoredFeatureMove(suppressed, 'revolve-0', 'revolve-2', 'after'), null);
    const suppressedOutput = await rebuild(suppressed, initial, [
      'extrude:2', 'extrude:4', 'revolve:90', 'revolve:360', 'cut-region', 'body-boolean',
    ]);
    verifyGeometry(suppressedOutput, ['prism-1', 'lathe-1']);
    const suppressedMixed = {...mixed, suppressedFeatures: suppressed.suppressedFeatures};
    assert.equal(planSiblingFeatureMove(suppressedMixed, 'revolve-0', -1), null);
    assert.equal(planAnchoredFeatureMove(suppressedMixed, 'extrude-2', 'extrude-0', 'before'), null);
    assert.equal(planResetRootFeatureOrder(suppressedMixed), null);
    verifyGeometry(await rebuild(suppressedMixed, initial, [
      'revolve:360', 'extrude:2', 'revolve:90', 'extrude:4', 'cut-region', 'body-boolean',
    ]), ['prism-1', 'lathe-1']);
    assert.equal(kernel.shapeCount, 0);
    console.log('PASS: native mixed root dispatch, geometry, dependent bodies, suppression, persistence and reset');
  } finally {
    kernel[Symbol.dispose]();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
