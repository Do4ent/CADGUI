const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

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
    exports,
    require(name) {
      return name.startsWith('.') ? load(path.resolve(path.dirname(target), name + '.ts')) : require(name);
    },
  }, {filename: target});
  return exports;
}
const model = load('model.ts');
const graph = load('cutGraph.ts');
const {test} = require('node:test');
const plain = value => JSON.parse(JSON.stringify(value));
const validate = model.validateSketchModelState;

const sketch = model.createRectangleSketch('sketch');
const extrusion = {id: 'extrude', sketchId: sketch.id, bodyId: 'solid', depth: -10};
const cut = {id: 'cut', sketchId: sketch.id, bodyId: 'cut-body', targetBodyId: 'solid', depth: 5};
const shell = {id: 'shell', bodyId: 'open-solid', sourceBodyId: 'solid',
  role: 'end-cap', thickness: 2, direction: 'inward'};
const outward = {...shell, id: 'outside', bodyId: 'outside-solid', role: 'start-cap', direction: 'outward'};
const base = {version: 1, units: 'mm', sketches: [sketch], extrusions: [extrusion]};
const source = {...base, shellFeatures: [shell, outward]};

test('shell records preserve legacy shape, model ownership, and terminal order', () => {
  assert.ok(!Object.hasOwn(validate(base), 'shellFeatures'));
  assert.ok(!Object.hasOwn(model.pruneSketchExtrusions(base, ['solid']), 'shellFeatures'));
  assert.deepEqual(plain(validate({...base, shellFeatures: []}).shellFeatures), []);
  const state = validate(source);
  assert.deepEqual(plain(state.shellFeatures), source.shellFeatures);
  assert.notEqual(state.shellFeatures[0], shell);
  assert.deepEqual(plain(graph.orderedRebuildFeatures(state).map(node => node.feature.id)), ['extrude']);
  assert.deepEqual(plain(model.ownedSketchBodyIds(state)), ['solid', 'open-solid', 'outside-solid']);
  model.validateSketchReferences(state, {bodies: model.ownedSketchBodyIds(state).map(id => ({id}))});
  assert.throws(() => model.validateSketchReferences(state, {bodies: [{id: 'solid'}, {id: 'open-solid'}]}));
});

test('shell records enforce strict parameters and unique feature and output identities', () => {
  const shells = Array.from({length: 50}, (_, i) => ({...shell, id: 'shell-' + i, bodyId: 'result-' + i}));
  assert.equal(validate({...base, shellFeatures: shells}).shellFeatures.length, 50);
  for (const shellFeatures of [undefined, null, {}, new Array(1), [...shells, shell], [shell, shell]]) {
    assert.throws(() => validate({...base, shellFeatures}));
  }
  for (const patch of [
    {id: ''}, {id: 'extrude'}, {id: outward.id}, {bodyId: 'solid'}, {bodyId: outward.bodyId},
    {role: 'wall'}, {direction: 'up'}, {faceIndex: 2},
    {thickness: Infinity}, {thickness: NaN}, {thickness: 0}, {thickness: -1},
    {thickness: 1e-6}, {thickness: 1000001}, {thickness: '2'},
  ]) {
    assert.throws(() => validate({...source, shellFeatures: [{...shell, ...patch}, outward]}));
  }
});

test('shells require active direct extrusions and have no downstream consumers', () => {
  for (const sourceBodyId of ['missing', 'cut-body', shell.bodyId]) {
    assert.throws(() => validate({...source, cuts: [cut], shellFeatures: [shell, {...outward, sourceBodyId}]}));
  }
  for (const draft of [
    {cuts: [{...cut, targetBodyId: shell.bodyId}]},
    {fusions: [{id: 'fuse', bodyId: 'fused', aBodyId: 'solid', bBodyId: shell.bodyId}]},
    {bodyBooleans: [{id: 'common', bodyId: 'common-body', aBodyId: 'solid', bBodyId: shell.bodyId, operation: 'common'}]},
  ]) {
    assert.throws(() => validate({...source, ...draft}), /нельзя использовать в другой операции/);
  }
  assert.throws(() => validate({...source, derivedFeatureOrder: ['shell']}));
  assert.throws(() => validate({...source, featureRebuildOrder: ['extrude', 'shell']}));
  const output = {name: 'Body', color: '#333333', visible: true};
  assert.throws(() => validate({...source, suppressedFeatures: [{featureId: 'extrude', output}]}), /исходное тело/);
  assert.throws(() => validate({...source, suppressedFeatures: [{featureId: 'shell', output}]}));
});

test('removing a shell retains its input and pruning an extrusion removes dependent shells', () => {
  const state = validate({...source, cuts: [cut], featureRebuildOrder: ['extrude', 'cut']});
  const kept = model.removeSketchShell(state, 'shell');
  assert.deepEqual(plain(kept.shellFeatures), [outward]);
  assert.deepEqual(plain(kept.featureRebuildOrder), ['extrude', 'cut']);
  assert.deepEqual(plain(model.ownedSketchBodyIds(kept)), ['solid', 'cut-body', 'outside-solid']);
  const pruned = model.pruneSketchExtrusions(state, ['solid']);
  assert.deepEqual(plain(pruned.shellFeatures), []);
  assert.deepEqual(plain(pruned.featureRebuildOrder), []);
  assert.deepEqual(plain(model.removeSketch(state, sketch.id).shellFeatures), []);
  assert.deepEqual(plain(state.shellFeatures), source.shellFeatures);
});
