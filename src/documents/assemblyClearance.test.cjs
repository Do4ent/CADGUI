const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {checkClearances} = require('./assemblyClearance.ts');
const instances = ['a', 'b', 'c'].map(id => ({id, name: id, sourceBodyId: 'solid'}));
const world = new Map(instances.map(({id}, i) => [id, {position: [i, 0, 0], quaternion: [0, 0, 0, 1]}]));
const bodies = new Map([['solid', {brep: 'source'}]]);
const tick = () => new Promise(resolve => setImmediate(resolve));

async function scan(options, distances) {
  let resets = 0;
  const calls = [], updates = [];
  const stop = checkClearances(instances, world, bodies, options, {
    async clearance(a, b) {
      calls.push([a.position[0], b.position[0]]);
      return distances.shift();
    },
    reset() { resets++; },
  }, (state, results) => updates.push({state, results}));
  await tick();
  stop(true);
  assert.equal(resets, 1);
  return {...updates.at(-1), calls};
}

(async () => {
  const all = await scan({mode:'all'}, [3, 6, 1]);
  assert.deepEqual(all.calls, [[0, 1], [0, 2], [1, 2]]);
  assert.deepEqual(all.results.map(row => row.distance), [1, 3, 6]);
  assert.equal(all.state.status, 'done');
  const limit = await scan({mode:'limit', limit:3}, [3, 6, 0]);
  assert.deepEqual(limit.results, [{ids:['b','c'], names:['b','c'], distance:0, violation:true}]);
  assert.equal(limit.state.checked, 3);
  assert.deepEqual((await scan({mode:'pair',a:'c',b:'a'}, [6])).calls, [[2,0]]);
  assert.equal((await scan({mode:'pair',a:'a',b:'a'}, [])).state.status, 'error');
  assert.equal((await scan({mode:'limit',limit:0}, [])).state.status, 'error');
  const failed = await scan({mode:'all'}, [1, NaN, 2]);
  assert.equal(failed.state.status, 'error');
  assert.equal(failed.results.length, 1);
  let release, resets = 0;
  const updates = [];
  const stop = checkClearances(instances, world, bodies, {mode:'all'}, {
    clearance: () => new Promise(resolve => { release = resolve; }),
    reset: () => resets++,
  }, state => updates.push(state));
  release(1);
  await tick();
  stop(true);
  release(2);
  await tick();
  assert.equal(resets, 1);
  assert.deepEqual(updates.map(s => s.status), ['running', 'running', 'stopped']);
  assert.equal(updates.at(-1).checked, 1);

  const largeAssembly = Array.from({length: 1000}, (_, index) => ({
    id: `part-${index}`, name: `Part ${index}`, sourceBodyId: 'solid',
  }));
  const largeWorld = new Map(largeAssembly.map(({id}, index) =>
    [id, {position: [index, 0, 0], quaternion: [0, 0, 0, 1]}]));
  let occurrenceReads = 0;
  const trackedAssembly = new Proxy(largeAssembly, {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) occurrenceReads++;
      return Reflect.get(target, key, receiver);
    },
  });
  let releaseFirst, largeResets = 0;
  const largeUpdates = [], largeCalls = [];
  const stopLargeScan = checkClearances(trackedAssembly, largeWorld, bodies, {mode: 'all'}, {
    clearance(a, b) {
      largeCalls.push([a.position[0], b.position[0]]);
      return new Promise(resolve => { releaseFirst = resolve; });
    },
    reset() { largeResets++; },
  }, (state, results) => largeUpdates.push({state, results}));
  assert.deepEqual(largeUpdates, [{state: {status: 'running', checked: 0, total: 499500}, results: []}]);
  assert.ok(occurrenceReads <= largeAssembly.length, `Unexpected up-front occurrence reads: ${occurrenceReads}`);
  stopLargeScan(true);
  releaseFirst(1);
  await tick();
  assert.deepEqual(largeCalls, [[0, 1]]);
  assert.equal(largeResets, 1);
  assert.deepEqual(largeUpdates.map(({state}) => state.status), ['running', 'stopped']);
  assert.equal(largeUpdates.at(-1).state.checked, 0);
  console.log('PASS selected, sorted and threshold clearance scans, failures and cancellation');
})().catch(error => { console.error(error); process.exitCode = 1; });
