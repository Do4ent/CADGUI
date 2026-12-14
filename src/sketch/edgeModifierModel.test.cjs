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
const plain = value => JSON.parse(JSON.stringify(value));
const validate = model.validateSketchModelState;
const rectangularSketch = model.createRectangleSketch('sketch');
const extrusion = {id: 'extrude', sketchId: 'sketch', bodyId: 'root', depth: 10};
const cut = {id: 'cut', sketchId: 'sketch', bodyId: 'cut-body', targetBodyId: 'root', depth: 5};
const fusion = {id: 'fuse', bodyId: 'fused-body', aBodyId: 'cut-body', bBodyId: 'static-a'};
const intersect = {id: 'intersect', bodyId: 'intersection', aBodyId: 'fused-body', bBodyId: 'static-b', operation: 'common'};
const faceKeys = [
  JSON.stringify(['extrude', 'sketch', 'end-cap']),
  JSON.stringify(['extrude', 'sketch', 'side', 'p1', 'p2']),
];
const fillet = {id: 'fillet', bodyId: 'rounded', sourceBodyId: 'cut-body',
  edgeKey: 'edge:' + JSON.stringify(faceKeys.sort()), kind: 'fillet', size: 2};
const chamfer = {...fillet, id: 'chamfer', bodyId: 'beveled', sourceBodyId: 'fused-body', kind: 'chamfer'};
const finalFillet = {...fillet, id: 'final-fillet', bodyId: 'final-rounded', sourceBodyId: 'intersection'};
const base = {
  version: 1, units: 'mm', sketches: [rectangularSketch], extrusions: [extrusion],
  cuts: [cut], fusions: [fusion], bodyBooleans: [intersect],
  derivedFeatureOrder: ['cut', 'fuse', 'intersect'],
  featureRebuildOrder: ['extrude', 'cut', 'fuse', 'intersect'],
};
const source = {...base, edgeModifiers: [fillet, chamfer, finalFillet]};
const state = validate(source);

assert.ok(!Object.hasOwn(validate(base), 'edgeModifiers'));
assert.ok(!Object.hasOwn(model.pruneSketchExtrusions(base, ['root']), 'edgeModifiers'));
assert.deepEqual(plain(validate({...base, edgeModifiers: []}).edgeModifiers), []);
assert.deepEqual(plain(state.edgeModifiers), source.edgeModifiers);
assert.notEqual(state.edgeModifiers[0], fillet);
assert.deepEqual(plain(graph.orderedRebuildFeatures(state).map(node => node.feature.id)), base.featureRebuildOrder);
assert.deepEqual(plain(model.ownedSketchBodyIds(state)), [
  'root', 'cut-body', 'fused-body', 'intersection', 'rounded', 'beveled', 'final-rounded',
]);

const exact = {bodies: [...model.ownedSketchBodyIds(state), 'static-a', 'static-b'].map(id => ({id}))};
model.validateSketchReferences(state, exact);
for (const missing of ['rounded', 'beveled', 'final-rounded', 'cut-body']) {
  assert.throws(() => model.validateSketchReferences(state, {bodies: exact.bodies.filter(b => b.id !== missing)}));
}

for (const edgeModifiers of [undefined, null, {}, new Array(1), Array(51).fill(fillet), [fillet, fillet]]) {
  assert.throws(() => validate({...base, edgeModifiers}));
}
for (const patch of [
  {id: ''}, {id: 'cut'}, {bodyId: 'cut-body'}, {bodyId: 'static-a'},
  {sourceBodyId: 'missing'}, {sourceBodyId: 'static-a'}, {sourceBodyId: 'beveled'},
  {kind: 'shell'}, {edgeIndex: 0}, {edgeKey: ''}, {edgeKey: 'bad\u0000key'}, {edgeKey: 0},
  {edgeKey: 'x'.repeat(16385)}, {size: Infinity}, {size: 0}, {size: -1}, {size: 1e-6},
  {size: 1000001}, {size: '2'},
]) {
  assert.throws(() => validate({...base, edgeModifiers: [{...fillet, ...patch}, chamfer]}));
}
const escapedId = '\\'.repeat(256);
const longFace = suffix => 'face:' + JSON.stringify([escapedId, escapedId, 'cut-wall', escapedId, suffix, escapedId, escapedId]);
const longKey = 'edge:' + JSON.stringify([longFace('segment-1'), longFace('segment-2')]);
assert.equal(validate({...base, edgeModifiers: [{...fillet, edgeKey: longKey}]}).edgeModifiers[0].edgeKey, longKey);

const {derivedFeatureOrder, featureRebuildOrder, ...unordered} = source;
for (const draft of [
  {cuts: [cut, {...cut, id: 'downstream', bodyId: 'cut-2', targetBodyId: 'rounded'}]},
  {fusions: [{...fusion, bBodyId: 'rounded'}]},
  {bodyBooleans: [{...intersect, bBodyId: 'rounded'}]},
]) {
  assert.throws(() => validate({...unordered, ...draft}), /нельзя использовать в другой операции/);
}
assert.throws(() => validate({...source, derivedFeatureOrder: [...derivedFeatureOrder, 'fillet']}));
assert.throws(() => validate({...source, featureRebuildOrder: [...featureRebuildOrder, 'fillet']}));

const output = {name: 'Body', color: '#333333', visible: true};
for (const featureId of ['cut', 'fuse', 'intersect', 'fillet']) {
  assert.throws(() => validate({...source, suppressedFeatures: [{featureId, output}]}));
}
assert.throws(() => validate({...source, suppressedFeatures: base.featureRebuildOrder.map(featureId =>
  ({featureId, groupId: 'extrude', output}))}), /исходное тело/);

const kept = model.removeSketchEdgeModifier(state, 'chamfer');
assert.deepEqual(plain(kept.edgeModifiers), [fillet, finalFillet]);
assert.deepEqual(plain(kept.featureRebuildOrder), base.featureRebuildOrder);
const removed = model.pruneSketchExtrusions(state, ['static-a']);
assert.deepEqual(plain(removed.edgeModifiers), [fillet]);
assert.deepEqual(plain(removed.featureRebuildOrder), ['extrude', 'cut']);
assert.deepEqual(plain(model.removeSketchCut(state, 'cut').edgeModifiers), []);
assert.deepEqual(plain(model.removeSketch(state, 'sketch').edgeModifiers), []);
assert.deepEqual(plain(state.edgeModifiers), source.edgeModifiers);

const directBase = {version: 1, units: 'mm', sketches: [rectangularSketch], extrusions: [extrusion]};
const directFillet = {...fillet, sourceBodyId: 'root'};
const directSource = {...directBase, edgeModifiers: [directFillet]};
const direct = validate(directSource);
const face = (...parts) => JSON.stringify(['extrude', 'sketch', ...parts]);
const edge = (...faces) => 'edge:' + JSON.stringify(faces.sort());
const side = (a, b) => face('side', a, b);
const start = face('start-cap');
const end = face('end-cap');
for (const edgeKey of [
  edge(start, side('p1', 'p4')),
  edge(end, side('p3', 'p4')),
  edge(side('p1', 'p4'), side('p3', 'p4')),
]) {
  const modifier = {...directFillet, edgeKey, kind: 'chamfer'};
  assert.deepEqual(plain(validate({...directBase, edgeModifiers: [modifier]}).edgeModifiers), [modifier]);
}
for (const edgeKey of [
  edge(start, end),
  edge(start, start),
  edge(end, side('p1', 'p3')),
  edge(end, side('p2', 'p1')),
  edge(side('p1', 'p2'), side('p3', 'p4')),
  edge(end, JSON.stringify(['other-extrusion', 'sketch', 'side', 'p1', 'p2'])),
  'edge:' + JSON.stringify([side('p1', 'p2'), end]),
  'arbitrary derived key',
]) {
  assert.throws(() => validate({...directBase, edgeModifiers: [{...directFillet, edgeKey}]}), /ключ ребра/);
}
assert.throws(() => validate({...directSource, sketches: [model.createCircleSketch('sketch')]}), /ключ ребра/);
assert.throws(() => validate({...directSource, suppressedFeatures: [{featureId: 'extrude', output}]}), /исходное тело/);
assert.throws(() => validate({...directSource, cuts: [{...cut, targetBodyId: directFillet.bodyId}]}),
  /нельзя использовать в другой операции/);
assert.deepEqual(plain(model.removeSketchEdgeModifier(direct, directFillet.id).edgeModifiers), []);
assert.deepEqual(plain(model.pruneSketchExtrusions(direct, ['root']).edgeModifiers), []);
assert.deepEqual(plain(model.removeSketch(direct, 'sketch').edgeModifiers), []);
model.validateSketchReferences(direct, {bodies: [{id: 'root'}, {id: directFillet.bodyId}]});

console.log('PASS: linked edge modifier records, terminal dependencies, suppression, and pruning');
