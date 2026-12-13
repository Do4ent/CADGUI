const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const modules = new Map();
function load(filename) {
  if (modules.has(filename)) return modules.get(filename);
  const exports = {};
  modules.set(filename, exports);
  const target = path.join(__dirname, filename + '.ts');
  const code = ts.transpileModule(fs.readFileSync(target, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText;
  vm.runInNewContext(code, {exports, require: name => name.startsWith('.') ? load(name.slice(2)) : require(name)}, {filename: target});
  return exports;
}

const {orderedRebuildFeatures, orderedSketchBodyFeatures, updateDerivedFeatureOrder, updateRebuildOrder, pruneDerivedCuts} = load('cutGraph');
const {
  planAnchoredFeatureMove, planSiblingFeatureMove,
  planResetRebuildOrder, planResetRootFeatureOrder, planResetDerivedFeatureOrder,
} = load('featureOrder');

const state = {
  version: 1,
  units: 'mm',
  sketches: [],
  extrusions: [
    {id: 'extrude', sketchId: 'profile', bodyId: 'prism', depth: 3},
    {id: 'separate', sketchId: 'profile', bodyId: 'other-prism', depth: 2},
  ],
  revolutions: [{id: 'revolve', sketchId: 'profile', bodyId: 'lathe', axis: 'v', offset: 0, angle: 90}],
  cuts: [
    {id: 'static-cut', sketchId: 'tool', bodyId: 'static-result', targetBodyId: 'static-body', depth: -1},
    {id: 'finish', sketchId: 'tool', bodyId: 'finished-prism', targetBodyId: 'rough-prism', depth: -1},
    {id: 'rough', sketchId: 'tool', bodyId: 'rough-prism', targetBodyId: 'prism', depth: -1},
  ],
  rootFeatureOrder: ['separate', 'extrude', 'revolve'],
  derivedFeatureOrder: ['rough', 'static-cut', 'finish'],
};
const legacyOrder = ['separate', 'extrude', 'revolve', 'rough', 'static-cut', 'finish'];
const interleavedOrder = ['separate', 'extrude', 'rough', 'revolve', 'static-cut', 'finish'];
const orderOf = model => Array.from(orderedRebuildFeatures(model), node => node.feature.id);
const snapshot = JSON.stringify(state);
const suppress = (model, featureId) => ({
  ...model,
  suppressedFeatures: [{featureId, output: {name: featureId, color: '#123456', visible: true}}],
});

assert.deepEqual(orderOf(state), legacyOrder);
const adjacent = planSiblingFeatureMove(state, 'revolve', 1);
assert.ok(adjacent);
assert.deepEqual(Array.from(adjacent.featureRebuildOrder), interleavedOrder);
assert.deepEqual(orderOf(adjacent), interleavedOrder);
assert.strictEqual(adjacent.rootFeatureOrder, state.rootFeatureOrder);
assert.strictEqual(adjacent.derivedFeatureOrder, state.derivedFeatureOrder);
assert.deepEqual(orderOf(planSiblingFeatureMove(state, 'rough', -1)), interleavedOrder);
assert.deepEqual(orderOf(planAnchoredFeatureMove(state, 'rough', 'revolve', 'before')), interleavedOrder);
assert.deepEqual(orderOf(planAnchoredFeatureMove(state, 'revolve', 'rough', 'after')), interleavedOrder);
assert.deepEqual(orderOf(planSiblingFeatureMove(adjacent, 'revolve', 1)), [
  'separate', 'extrude', 'rough', 'static-cut', 'revolve', 'finish',
]);

const withinRoots = planAnchoredFeatureMove(adjacent, 'extrude', 'separate', 'before');
assert.deepEqual(Array.from(withinRoots.featureRebuildOrder), [
  'extrude', 'separate', 'rough', 'revolve', 'static-cut', 'finish',
]);
assert.strictEqual(withinRoots.rootFeatureOrder, state.rootFeatureOrder);
const withinDerived = planAnchoredFeatureMove(adjacent, 'static-cut', 'rough', 'before');
assert.deepEqual(Array.from(withinDerived.featureRebuildOrder), [
  'separate', 'extrude', 'static-cut', 'rough', 'revolve', 'finish',
]);
assert.strictEqual(withinDerived.derivedFeatureOrder, state.derivedFeatureOrder);
assert.deepEqual(Array.from(orderedSketchBodyFeatures(withinDerived), n => n.feature.id), ['static-cut', 'rough', 'finish']);
const appended = updateRebuildOrder({...withinDerived, extrusions: [
  ...state.extrusions, {id: 'extra', bodyId: 'extra-body', sketchId: 'profile', depth: 2},
]});
assert.deepEqual(Array.from(appended.featureRebuildOrder), [...withinDerived.featureRebuildOrder, 'extra']);
const pruned = pruneDerivedCuts(adjacent, ['prism']);
assert.deepEqual(Array.from(pruned.featureRebuildOrder), ['separate', 'revolve', 'static-cut']);
const retargeted = updateDerivedFeatureOrder({...withinDerived, cuts: withinDerived.cuts.map(
  cut => cut.id === 'static-cut' ? {...cut, targetBodyId: 'rough-prism'} : cut,
)});
assert.deepEqual(Array.from(retargeted.featureRebuildOrder), ['separate', 'extrude', 'rough', 'static-cut', 'revolve', 'finish']);
assert.deepEqual(Array.from(retargeted.derivedFeatureOrder), state.derivedFeatureOrder);

assert.equal(planSiblingFeatureMove(adjacent, 'rough', -1), null);
assert.equal(planAnchoredFeatureMove(state, 'rough', 'extrude', 'before'), null);
assert.equal(planAnchoredFeatureMove(state, 'extrude', 'finish', 'after'), null);
assert.equal(planAnchoredFeatureMove(adjacent, 'finish', 'rough', 'before'), null);
assert.equal(planAnchoredFeatureMove(adjacent, 'revolve', 'rough', 'after'), null);
assert.equal(planAnchoredFeatureMove(adjacent, 'rough', 'rough', 'before'), null);
assert.equal(planAnchoredFeatureMove(adjacent, 'rough', 'unknown', 'before'), null);
assert.equal(planSiblingFeatureMove(suppress(state, 'revolve'), 'rough', -1), null);
assert.equal(planAnchoredFeatureMove(suppress(state, 'revolve'), 'revolve', 'static-cut', 'after'), null);
assert.equal(planAnchoredFeatureMove(suppress(state, 'static-cut'), 'revolve', 'finish', 'after'), null);
assert.equal(planAnchoredFeatureMove(suppress(state, 'static-cut'), 'revolve', 'static-cut', 'before'), null);

assert.equal(planResetRootFeatureOrder(adjacent), null);
assert.equal(planResetDerivedFeatureOrder(adjacent), null);
assert.equal(planResetRebuildOrder(state), null);
assert.equal(planResetRebuildOrder(suppress(adjacent, 'revolve')), null);
const reset = planResetRebuildOrder(suppress(adjacent, 'separate'));
assert.ok(reset);
assert.equal(Object.hasOwn(reset, 'featureRebuildOrder'), false);
assert.deepEqual(orderOf(reset), legacyOrder);
assert.strictEqual(reset.rootFeatureOrder, state.rootFeatureOrder);
assert.strictEqual(reset.derivedFeatureOrder, state.derivedFeatureOrder);
assert.equal(JSON.stringify(state), snapshot);

console.log('PASS: unified rebuild moves, dependency and suppression guards, and legacy order reset');
