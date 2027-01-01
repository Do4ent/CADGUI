const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {activeInterferenceInstances, planAssemblyInterference} = require('./assemblyInterference.ts');
const {checkPatternPairs} = require('./patternInterference.ts');

const placement = (id, x, parentId) => ({id, name: id, position: [x, 0, 0], rotation: [0, 0, 0], parentId});
const instance = (id, sourceBodyId, x, parentId) => ({...placement(id, x, parentId), sourceBodyId});
const body = (id, visible = true) => ({id, name: id, brep: id, visible, color: '#123456'});
const doc = {
  assemblyGroups: [placement('outer', 5), placement('inner', 3, 'outer')],
  assemblyInstances: [
    instance('nested', 'hidden', 2, 'inner'),
    instance('sliver', 'solid', 50),
    instance('far', 'solid', 25),
    instance('unknown', 'unbounded', 40),
    instance('touching', 'solid', 8),
    instance('surface', 'surface', 10),
    instance('missing', 'missing', 10),
    instance('suppressed', 'suppressed-output', 10),
  ],
  assemblyFixedMates: [{
    leaderId: 'nested', followerId: 'sliver', translation: [2 - 5e-7, 0, 0], quaternion: [0, 0, 0, 1],
  }],
  exactModel: {bodies: [body('hidden', false), body('solid'), body('unbounded'), {...body('surface'), surface: 'snapshot'}]},
  sketchModel: {
    extrusions: [{id: 'extrude', bodyId: 'suppressed-output'}],
    suppressedFeatures: [{featureId: 'extrude', output: {name: 'Suppressed', visible: true, color: '#123456'}}],
  },
};
const box = [[0, 0, 0], [2, 2, 2]];
const bounds = new Map([['hidden', box], ['solid', box]]);
const pairIds = pair => pair.map(item => item.id);

const active = activeInterferenceInstances(doc);
assert.deepEqual(active.map(item => item.id), ['nested', 'sliver', 'far', 'unknown', 'touching', 'surface', 'missing']);
const plan = planAssemblyInterference(doc, bounds);
assert.equal(plan.total, 21);
assert.equal(plan.skipped, 11);
assert.deepEqual(plan.world.get('nested').position, [10, 0, 0]);
assert.deepEqual(plan.world.get('sliver').position, [12 - 5e-7, 0, 0]);
assert.deepEqual(plan.pairs.map(pairIds), [
  ['sliver', 'nested'],
  ['unknown', 'nested'],
  ['unknown', 'sliver'],
  ['unknown', 'far'],
  ['touching', 'unknown'],
]);

const invalidBounds = new Map([...bounds, ['unbounded', [[2, 0, 0], [1, 2, 2]]]]);
assert.deepEqual(planAssemblyInterference(doc, invalidBounds).pairs, plan.pairs);
const empty = planAssemblyInterference({...doc, assemblyInstances: undefined, assemblyFixedMates: undefined}, bounds);
assert.deepEqual([empty.total, empty.skipped, empty.pairs], [0, 0, []]);

async function checkHits() {
  const states = [];
  const hits = [];
  const volumes = [0, 7.5, 0, 2, 0];
  let call = 0;
  let resets = 0;
  checkPatternPairs(plan.pairs, plan.world, plan.bodies, {
    async interferenceVolume(a, b) {
      const [first, second] = plan.pairs[call];
      assert.deepEqual(a, {brep: first.sourceBodyId, ...plan.world.get(first.id)});
      assert.deepEqual(b, {brep: second.sourceBodyId, ...plan.world.get(second.id)});
      return volumes[call++];
    },
    reset() { resets++; },
  }, state => states.push(state), (pair, volume) => hits.push([pair, volume]));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(hits, [[plan.pairs[1], 7.5], [plan.pairs[3], 2]]);
  assert.equal(resets, 1);
  assert.deepEqual(states.at(-1), {
    checked: 5, total: 5, status: 'done', hits: 2, example: {names: ['unknown', 'nested'], volume: 7.5},
  });

  let finish;
  const cancel = checkPatternPairs(plan.pairs, plan.world, plan.bodies, {
    interferenceVolume: () => new Promise(resolve => {finish = resolve;}),
    reset() { resets++; },
  }, () => {}, hit => hits.push(hit));
  cancel();
  finish(5);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(hits.length, 2);
  assert.equal(resets, 2);
}

checkHits().then(() => console.log('PASS assembly interference planning and exact hit reporting')).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
