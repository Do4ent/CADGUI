const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {checkMotion} = require('./motionCollision.ts');

const placement = (id, x = 0) => ({id, name: id, position: [x, 0, 0], rotation: [0, 0, 0]});
const instance = (id, x) => ({...placement(id, x), sourceBodyId: id});
const fixed = (leaderId, followerId, x = 0) =>
  ({leaderId, followerId, translation: [x, 0, 0], quaternion: [0, 0, 0, 1]});
const slide = (leaderId, followerId, x = 0) => ({...fixed(leaderId, followerId, x), sliderAxis: 'X', sliderOffset: 0});
const source = {
  assemblyGroups: [placement('group', 30)],
  assemblyInstances: [
    {...instance('base'), parentId: 'group'}, instance('driver'), instance('child'),
    instance('target', 41), instance('other', 41),
  ],
  assemblyFixedMates: [slide('base', 'driver', 5), fixed('driver', 'child', 3)],
  exactModel: {bodies: ['base', 'driver', 'child', 'target', 'other'].map(id => ({id, brep: id}))},
  sketchModel: {extrusions: []},
};
const request = {id: 'driver', mode: 'slide', close: false, from: 0, to: 6, steps: 3};
const box = [[0, 0, 0], [1, 1, 1]];
const knownBounds = new Map(source.exactModel.bodies.map(body => [body.id, box]));

function sweep(doc, options, bounds, volume) {
  const calls = [];
  const states = [];
  let resets = 0;
  let cancel;
  const done = new Promise(resolve => {
    cancel = checkMotion(doc, options, bounds, {
      async interferenceVolume(a, b) {
        calls.push([a, b]);
        return volume(a, b);
      },
      reset() { resets++; },
    }, state => {
      states.push(state);
      if (state.status !== 'running') resolve(state);
    });
  });
  return {calls, states, done, cancel, resets: () => resets};
}

test('world-space broad phase stops at the first positive volume', async () => {
  const before = structuredClone(source);
  const run = sweep(source, {...request, to: 8, steps: 4}, knownBounds, (a, b) => b.brep === 'target' ? 0 : 0.125);
  assert.deepEqual(await run.done, {
    status: 'hit', checked: 4, total: 5, lastClear: 4,
    hit: {ids: ['driver', 'other'], names: ['driver', 'other'], value: 6, volume: 0.125},
  });
  assert.deepEqual(run.calls.map(([a, b]) => [a.brep, b.brep, a.position, b.position]), [
    ['driver', 'target', [41, 0, 0], [41, 0, 0]],
    ['driver', 'other', [41, 0, 0], [41, 0, 0]],
  ]);
  assert.equal(run.resets(), 1);
  assert.deepEqual(source, before);
});

test('missing bounds use exact checks, with only driven versus stationary pairs', async () => {
  const run = sweep(source, {...request, from: 4, to: 0, steps: 2}, new Map(), () => 0);
  assert.deepEqual(await run.done, {status: 'clear', checked: 3, total: 3, lastClear: 0});
  assert.equal(run.calls.length, 18);
  assert.deepEqual(run.calls.filter(([a, b]) => a.brep === 'child' && b.brep === 'target')
    .map(([a]) => a.position[0]), [42, 40, 38]);
  for (const [a, b] of run.calls) {
    assert.ok(['driver', 'child'].includes(a.brep));
    assert.ok(['base', 'target', 'other'].includes(b.brep));
  }
});

test('single-pose closure holds the child subtree while checking its collision with the driver', async () => {
  const doc = {
    ...source,
    assemblyInstances: [...source.assemblyInstances, instance('grandchild')],
    assemblyFixedMates: [source.assemblyFixedMates[0], slide('driver', 'child', 3), fixed('child', 'grandchild', 4)],
    exactModel: {bodies: [...source.exactModel.bodies, {id: 'grandchild', brep: 'grandchild'}]},
  };
  const run = sweep(doc, {...request, from: 3, to: 3, steps: 0, close: true}, new Map(),
    (a, b) => b.brep === 'child' ? 1 : 0);
  assert.deepEqual(await run.done, {
    status: 'hit', checked: 1, total: 1,
    hit: {ids: ['driver', 'child'], names: ['driver', 'child'], value: 3, volume: 1},
  });
  assert.ok(run.calls.every(([a]) => a.brep === 'driver'));
  assert.deepEqual(run.calls.at(-1).map(operand => operand.position), [[38, 0, 0], [38, 0, 0]]);
});

test('invalid range, unavailable body, and kernel failure return an error', async () => {
  const invalid = sweep(source, {...request, steps: 201}, knownBounds, () => 0);
  assert.equal((await invalid.done).status, 'error');
  assert.equal(invalid.calls.length, 0);

  const missing = {...source, exactModel: {bodies: source.exactModel.bodies.filter(body => body.id !== 'target')}};
  const incomplete = sweep(missing, request, knownBounds, () => 0);
  assert.match((await incomplete.done).error, /target/);
  assert.equal(incomplete.calls.length, 0);

  const kernelError = sweep(source, request, knownBounds, () => {throw Error('OCCT');});
  assert.deepEqual(await kernelError.done, {status: 'error', checked: 3, total: 4, lastClear: 4, error: 'OCCT'});

  const surfaceOnly = {...source, exactModel: {bodies: source.exactModel.bodies.map(body =>
    ['driver', 'child'].includes(body.id) ? {...body, surface: 'snapshot'} : body)}};
  assert.equal((await sweep(surfaceOnly, request, knownBounds, () => 0).done).status, 'error');
});

test('cancellation resets once and suppresses a late positive reply', async () => {
  let reply;
  const run = sweep(source, request, new Map(), () => new Promise(resolve => {reply = resolve;}));
  run.cancel();
  run.cancel();
  assert.deepEqual(await run.done, {status: 'cancelled', checked: 0, total: 4});
  reply(1);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(run.states.length, 2);
  assert.equal(run.calls.length, 1);
  assert.equal(run.resets(), 1);
});

test('reverse hinge scan stops at the first positive sampled angle and rejects out-of-range endpoints', async () => {
  const hinge = {...fixed('base', 'driver', 5), hingeAxis:'Z', hingeAngle:0, angularLimits:[-90, 90]};
  const doc = {...source, assemblyFixedMates:[hinge, source.assemblyFixedMates[1]]};
  const reverse = {...request, mode:'rotate', from:90, to:-90, steps:4};
  const run = sweep(doc, reverse, new Map(), (a, b) =>
    a.brep === 'driver' && b.brep === 'target' && Math.abs(a.quaternion[2]) < 0.1 ? 2 : 0);
  const state = await run.done;
  assert.equal(state.hit.value, 0);
  assert.equal(state.lastClear, 45);
  assert.equal(state.checked, 3);
  const invalid = sweep(doc, {...reverse, from:91}, new Map(), () => 0);
  assert.equal((await invalid.done).status, 'error');
  assert.equal(invalid.calls.length, 0);
});

test('adaptive search brackets an interior overlap in either travel direction', async () => {
  const overlap = (a, b) => a.brep === 'driver' && b.brep === 'target' &&
    a.position[0] > 40.25 && a.position[0] < 41.75 ? 1 : 0;
  for (const [from, to, edge] of [[0, 10, 5.25], [10, 0, 6.75]]) {
    const range = {...request, from, to, steps: 1};
    assert.equal((await sweep(source, range, knownBounds, overlap).done).status, 'clear');
    const run = sweep(source, {...range, adaptive: true}, knownBounds, overlap);
    const result = await run.done;
    const sign = Math.sign(to - from);
    assert.equal(result.status, 'hit');
    assert.ok(sign * (result.hit.value - edge) > 0);
    assert.ok(sign * (edge - result.lastClear) >= 0);
    assert.ok(Math.abs(result.hit.value - result.lastClear) <= 10 / 4096);
    assert.ok(run.states.every(s => s.checked <= s.total));
    assert.equal(run.resets(), 1);
  }
});

test('adaptive search skips separated sweeps and falls back when bounds are missing', async () => {
  const range = {...request, to: 0.5, steps: 1, adaptive: true};
  const far = sweep(source, range, knownBounds, () => 0);
  assert.equal((await far.done).checked, 2);
  assert.equal(far.calls.length, 0);
  const unknown = sweep(source, range, new Map(), () => 0);
  assert.deepEqual(await unknown.done, {status: 'clear', checked: 17, total: 17, lastClear: 0.5});
  const initial = await sweep(source, range, new Map(), () => 1).done;
  assert.equal(initial.checked, 1);
  assert.equal(initial.status, 'hit');
  assert.equal(initial.lastClear, undefined);
});
