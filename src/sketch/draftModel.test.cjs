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
const draft = {
  id: 'draft', bodyId: 'drafted-solid', sourceBodyId: 'solid', sketchId: sketch.id,
  startId: 'p4', endId: 'p1', neutralRole: 'end-cap', angle: -7,
};
const base = {version: 1, units: 'mm', sketches: [sketch], extrusions: [extrusion]};
const source = {...base, draftFeatures: [draft], featureRebuildOrder: ['extrude']};

test('drafts preserve the named side in either direction and own a terminal result', () => {
  assert.ok(!Object.hasOwn(validate(base), 'draftFeatures'));
  assert.ok(!Object.hasOwn(model.pruneSketchExtrusions(base, ['solid']), 'draftFeatures'));
  assert.deepEqual(plain(validate({...base, draftFeatures: []}).draftFeatures), []);
  const reverse = {...draft, startId: 'p1', endId: 'p4', neutralRole: 'start-cap', angle: 7};
  for (const feature of [draft, reverse]) {
    const state = validate({...source, draftFeatures: [feature]});
    assert.deepEqual(plain(state.draftFeatures), [feature]);
    assert.deepEqual(plain(graph.terminalModifiers(state)), [feature]);
    assert.deepEqual(plain(graph.orderedRebuildFeatures(state).map(node => node.feature.id)), ['extrude']);
    assert.deepEqual(plain(model.ownedSketchBodyIds(state)), ['solid', 'drafted-solid']);
    model.validateSketchReferences(state, {bodies: [{id: 'solid'}, {id: 'drafted-solid'}]});
    assert.throws(() => model.validateSketchReferences(state, {bodies: [{id: 'solid'}]}));
  }
});

test('drafts reject invalid angles, identity collisions, and invalid side references', () => {
  for (const patch of [
    {angle: 0}, {angle: -90}, {angle: 90}, {angle: Infinity}, {angle: NaN}, {angle: '7'},
    {neutralRole: 'side'}, {faceIndex: 2}, {id: 'extrude'}, {bodyId: 'solid'},
    {sourceBodyId: 'missing'}, {sourceBodyId: draft.bodyId}, {sketchId: 'missing'},
    {startId: 'missing'}, {startId: 'p1'}, {startId: 'p3'},
  ]) {
    assert.throws(() => validate({...source, draftFeatures: [{...draft, ...patch}]}));
  }
  for (const draftFeatures of [undefined, null, {}, new Array(1), [draft, draft]]) {
    assert.throws(() => validate({...source, draftFeatures}));
  }
  const circle = model.createCircleSketch(sketch.id);
  assert.throws(() => validate({
    ...source, sketches: [circle], draftFeatures: [{...draft, startId: 'center', endId: 'rim'}],
  }), /многоугольного эскиза/);
  const other = model.createRectangleSketch('other');
  assert.throws(() => validate({
    ...source, sketches: [sketch, other], draftFeatures: [{...draft, sketchId: other.id}],
  }), /многоугольного эскиза/);
});

test('drafts require active extrusions and cannot feed downstream operations', () => {
  const output = {name: 'Body', color: '#333333', visible: true};
  assert.throws(() => validate({...source, suppressedFeatures: [{featureId: 'extrude', output}]}), /исходное тело/);
  assert.throws(() => validate({...source, suppressedFeatures: [{featureId: 'draft', output}]}));
  assert.throws(() => validate({...source, featureRebuildOrder: ['extrude', 'draft']}));
  const cut = {id: 'cut', sketchId: sketch.id, bodyId: 'cut-solid', targetBodyId: draft.bodyId, depth: 5};
  assert.throws(() => validate({...source, cuts: [cut], featureRebuildOrder: ['extrude', 'cut']}), /нельзя использовать в другой операции/);
  assert.throws(() => validate({
    ...source, cuts: [{...cut, targetBodyId: 'solid'}], featureRebuildOrder: ['extrude', 'cut'],
    draftFeatures: [{...draft, sourceBodyId: cut.bodyId}],
  }), /многоугольного эскиза/);
});

test('removing a draft retains its source, and removing the source prunes the draft', () => {
  const state = validate(source);
  const kept = model.removeSketchDraft(state, draft.id);
  assert.deepEqual(plain(kept.draftFeatures), []);
  assert.deepEqual(plain(model.ownedSketchBodyIds(kept)), ['solid']);
  assert.deepEqual(plain(kept.featureRebuildOrder), ['extrude']);
  assert.deepEqual(plain(model.pruneSketchExtrusions(state, ['solid']).draftFeatures), []);
  assert.deepEqual(plain(model.removeSketch(state, sketch.id).draftFeatures), []);
  assert.deepEqual(plain(state.draftFeatures), [draft]);
});
