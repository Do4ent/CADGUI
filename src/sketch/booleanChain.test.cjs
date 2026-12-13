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

function testComposition() {
  const {modifierEdge} = load('edgeModifier.ts');
  const chosen = {kind:'edge', targets:[0], status:'modified', partial:false};
  assert.equal(modifierEdge([chosen],chosen), 0);
  assert.equal(modifierEdge([chosen],{...chosen}), undefined);
  assert.equal(modifierEdge([chosen,{...chosen}],chosen), undefined);
  assert.equal(modifierEdge([chosen,{...chosen,kind:'face'}],chosen), 0);
  for (const patch of [{partial:true},{hasMerge:true},{kind:'face'},{targets:[1,2]},{targets:[]},
      {status:'unknown'},{status:'merged'},{status:'deleted'},{targets:[-1]}]) {
    const candidate = {...chosen, ...patch};
    assert.equal(modifierEdge([candidate],candidate), undefined);
  }
  const {namedTopologyEntries} = load('booleanSourceNames.ts');
  const supports = new Map([[0,{key:'wall',label:'wall'}],[1,{key:'floor',label:'floor'}]]);
  const first = {operand:'b',kind:'edge',index:3,adjacentFaces:[0,1]};
  const second = {...first,index:4,adjacentFaces:[1,0]};
  const names = entries => namedTopologyEntries(entries, 'b', supports);
  assert.equal(names([first]).get(first).key, names([second]).get(second).key);
  assert.equal(names([first, second]).size, 0);
  assert.equal(names([first, {...second,operand:'a'}]).size, 1);
  assert.equal(names([{...first,adjacentFaces:[0,2]}]).size, 0);

  const {advanceChain} = load('booleanChain.ts');
  const source = {kind: 'face', key: 'wall', label: 'wall', targets: [1, 2], steps: 1, partial: false, status: 'split'};
  const entry = (index, status, ...targets) => ({operand: 'b', kind: 'face', index, targets, status});
  const advance = (...entries) => advanceChain([source], entries)[0];
  const partial = advance(entry(1, 'modified', 7), {...entry(2, 'unchanged', 8), kind: 'edge'});
  assert.equal(partial.partial, true);
  assert.deepEqual([...partial.targets], [7]);
  const unknown = advanceChain([partial], [entry(7, 'deleted')])[0];
  assert.equal(unknown.status, 'unknown');
  assert.equal(unknown.partial, true);
  assert.equal(unknown.targets.length, 0);
  const merged = advance(entry(1, 'modified', 3), entry(2, 'modified', 3));
  assert.equal(merged.status, 'merged');
  assert.deepEqual([...merged.targets], [3]);
  const deleted = advance(entry(1, 'deleted'), entry(2, 'deleted'));
  assert.equal(deleted.status, 'deleted');
  assert.equal(deleted.partial, false);
  assert.equal(advanceChain([deleted], [entry(1, 'unchanged', 1)])[0].targets.length, 0);
  assert.deepEqual(source.targets, [1, 2]);
}

async function testChain(backend) {
  const {createRectangleSketch} = load('model.ts');
  const {createExactModelState, upsertExactBody} = load('../kernel/model.ts');
  const {rebuildSketchBodies} = load('rebuild.ts');
  const {traceBooleanChain} = load('booleanChain.ts');

  const sketch = {...createRectangleSketch('plate-profile', 10, 10), name: 'Plate', plane: 'XY'};
  const extrusion = {id: 'plate-extrusion', sketchId: sketch.id, bodyId: 'plate', depth: 10};
  const first = {id: 'first-cut', bodyId: 'first-result', aBodyId: extrusion.bodyId, bBodyId: 'first-slab', operation: 'cut'};
  const second = {id: 'second-cut', bodyId: 'second-result', aBodyId: first.bodyId, bBodyId: 'second-slab', operation: 'cut'};
  const source = {
    version: 1, units: 'mm', sketches: [sketch], extrusions: [extrusion], bodyBooleans: [first, second],
  };

  let base = createExactModelState();
  for (const [id, x] of [[first.bBodyId, 2], [second.bBodyId, 6]]) {
    const {brep} = backend.execute({op: 'box', size: [1, 12, 12], origin: [x, -1, -1]});
    base = upsertExactBody(base, {id, name: id, brep, color: '#2378e8', visible: true});
  }
  const client = {
    async inspectBooleanTopology(request) { return backend.inspectBooleanTopology(request); },
    async inspectPlanarFaces(brep) { return backend.inspectPlanarFaces(brep); },
  };
  const rebuild = (state, exact) => rebuildSketchBodies(state, exact, async request => backend.execute(request));
  const trace = (state, exact) => traceBooleanChain(state, exact, second.id, client);
  const body = (exact, id) => exact.bodies.find(item => item.id === id);

  function checkSplit(rows, kind, isSource) {
    const matches = rows.filter(row => row.kind === kind && isSource(row.label));
    assert.equal(matches.length, 1, `Expected a unique named ${kind} in ${JSON.stringify(rows)}`);
    const [row] = matches;
    assert.ok(row.key.startsWith(kind + ':'));
    assert.ok(row.key.includes(extrusion.id));
    assert.equal(row.status, 'split');
    assert.equal(row.steps, 2);
    assert.equal(row.partial, false);
    assert.equal(row.targets.length, 3);
    assert.equal(new Set(row.targets).size, 3);
    assert.ok(row.targets.every(index => Number.isInteger(index) && index >= 0));
    return row.key;
  }

  function splitKeys(rows) {
    const wall = label => label.includes('p1 → p2');
    return [
      checkSplit(rows, 'face', wall),
      checkSplit(rows, 'edge', label => wall(label) && label.includes('Начальная грань')),
    ];
  }

  const original = await rebuild(source, base);
  const originalKeys = splitKeys(await trace(source, original));
  const editedSketch = {
    ...sketch,
    constraints: sketch.constraints.map(constraint => constraint.id === 'width'
      ? {...constraint, value: 12}
      : constraint),
  };
  const edited = {...source, sketches: [editedSketch]};
  const rebuilt = await rebuild(edited, original);
  assert.notEqual(body(rebuilt, first.bodyId).brep, body(original, first.bodyId).brep);
  assert.notEqual(body(rebuilt, second.bodyId).brep, body(original, second.bodyId).brep);
  assert.deepEqual(splitKeys(await trace(edited, rebuilt)), originalKeys);

  // The final operation can replay against the old intermediate. The first
  // operation must reject that intermediate when replayed from the edited root.
  const stale = upsertExactBody(upsertExactBody(rebuilt, body(original, first.bodyId)), body(original, second.bodyId));
  await client.inspectBooleanTopology({
    op: 'boolean-topology',
    operation: second.operation,
    a: body(stale, second.aBodyId).brep,
    b: body(stale, second.bBodyId).brep,
    result: body(stale, second.bodyId).brep,
  });
  await assert.rejects(() => trace(edited, stale), /Результат операции изменился/);
}

(async () => {
  occt = await import('occt-wasm');
  const kernel = await occt.OcctKernel.init();
  try {
    const {ExactKernelBackend} = load('../kernel/backend.ts');
    testComposition();
    await testChain(new ExactKernelBackend(kernel));
    assert.equal(kernel.shapeCount, 0);
    console.log('PASS native Boolean chain split face and edge names across rebuilds and stale intermediate rejection');
  } finally {
    kernel[Symbol.dispose]();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
