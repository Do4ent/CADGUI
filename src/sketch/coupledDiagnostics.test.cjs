const assert = require('node:assert/strict');
const fs = require('node:fs');
const {performance} = require('node:perf_hooks');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => module._compile(
  ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText,
  filename,
);

const {constraintPoints, dependentElements, isolateConflict} = require('./coupledDiagnostics');
const {createRectangleSketch, solveSketch} = require('./model');
const length = (id, a, b, value) => ({id, kind:'distance', a, b, value});
const fixed = (id, pointId, x, y) => ({id, kind:'fixed', pointId, x, y});
const angle = {id:'angle', kind:'angle', a:'p1', b:'p2', c:'p2', d:'p3', value:60};
const sketch = {
  ...createRectangleSketch('coupled', 2, 3),
  constraints: [
    length('first', 'p1', 'p2', 2),
    fixed('unrelated', 'p4', 0, 3),
    length('second', 'p2', 'p3', 3),
    length('diagonal', 'p1', 'p3', Math.sqrt(13)),
    angle,
  ],
};
const snapshot = JSON.stringify(sketch);
const isolatedIds = ['first', 'second', 'diagonal', 'angle'];
assert.equal(solveSketch(sketch).status, 'inconsistent');
const start = performance.now();
assert.deepEqual(isolateConflict(sketch, solveSketch), {ids: isolatedIds, limited: false});
const elapsed = performance.now() - start;
assert.equal(JSON.stringify(sketch), snapshot);
const isolated = {...sketch, constraints: sketch.constraints.filter(c => isolatedIds.includes(c.id))};
for (const removed of isolated.constraints) {
  const control = {...isolated, constraints: isolated.constraints.filter(c => c !== removed)};
  assert.notEqual(solveSketch(control).status, 'inconsistent');
}

const none = {ids: [], limited: false};
const compatible = {...sketch, constraints: [...sketch.constraints.slice(0, -1), {...angle, value:90}]};
assert.notEqual(solveSketch(compatible).status, 'inconsistent');
assert.deepEqual(isolateConflict(compatible, solveSketch), none);
const invalid = {...sketch, constraints:[length('bad', 'p1', 'missing', 4)]};
assert.deepEqual(isolateConflict(invalid, solveSketch), none);
const singular = {
  ...sketch,
  points: sketch.points.map(point => ({...point, x:0, y:0})),
  constraints:[length('singular', 'p1', 'p2', 4)],
};
assert.equal(solveSketch(singular).status, 'inconsistent');
assert.deepEqual(isolateConflict(singular, solveSketch), none);

const invalidControl = isolateConflict(isolated, trial => {
  if (!trial.constraints.some(c => c.id === 'angle')) throw Error('invalid control');
  return solveSketch(trial);
});
assert.deepEqual(invalidControl, none);
const singularControl = isolateConflict(isolated, trial => {
  if (!trial.constraints.some(c => c.id === 'angle')) {
    return solveSketch({...trial, points: singular.points});
  }
  return solveSketch(trial);
});
assert.deepEqual(singularControl, none);

// Removing the diagonal changes the outcome of an earlier deletion.
const retries = [];
const nonmonotone = isolateConflict({...isolated, constraints: isolated.constraints.slice(1)}, trial => {
  const ids = trial.constraints.map(c => c.id).join(',');
  retries.push(ids);
  const fails = ['second,diagonal,angle', 'second,angle', 'angle'].includes(ids);
  return {
    ...solveSketch({...trial, constraints:[]}),
    status: fails ? 'inconsistent' : 'under-constrained',
    residual: fails ? 1 : 0,
  };
});
assert.deepEqual(nonmonotone, none);
assert.ok(retries.includes('angle'), 'an earlier deletion was checked again against the final subset');

const neverSolve = () => assert.fail('Size-limited sketches must not reach the solver');
const tooMany = {
  ...sketch,
  constraints: Array.from({length: 17}, (_, i) => fixed('fixed' + i, 'p1', i, 0)),
};
assert.deepEqual(isolateConflict(tooMany, neverSolve), {ids: [], limited: true});
const tooManyPoints = {
  ...sketch,
  points: Array.from({length: 11}, (_, i) => ({id: 'p' + i, x: i, y: 0})),
};
assert.deepEqual(isolateConflict(tooManyPoints, neverSolve), {ids: [], limited: true});

assert.deepEqual(constraintPoints(angle), ['p1', 'p2', 'p3']);
assert.deepEqual(constraintPoints(sketch.constraints[1]), ['p4']);
assert.deepEqual(constraintPoints({id:'t', kind:'tangent', center:'c', point:'b', other:'d'}), ['c', 'b', 'd']);
assert.deepEqual(dependentElements(sketch, 'p2'), {points:['p1', 'p2', 'p3'], constraints:isolatedIds});
assert.deepEqual(dependentElements(sketch, 'p4'), {points:['p4'], constraints:['unrelated']});
assert.deepEqual(dependentElements(sketch, 'missing'), {points:[], constraints:[]});

const mixed = {
  ...sketch,
  points: ['c', 'a', 'b', 'd', 'e', 'f'].map(id => ({id, x:0, y:0})),
  geometry: {
    kind:'mixed',
    segments:[
      {id:'arc', kind:'arc', center:'c', start:'a', end:'b', ccw:true},
      {id:'line', kind:'line', start:'b', end:'d'},
    ],
  },
  constraints: [
    fixed('remote', 'f', 0, 0),
    {id:'propagate', kind:'horizontal', a:'e', b:'a'},
    fixed('alone', 'd', 0, 0),
  ],
};
assert.deepEqual(dependentElements(mixed, 'c'), {points:['c', 'a', 'b', 'e'], constraints:['propagate']});
assert.deepEqual(dependentElements(mixed, 'd'), {points:['d'], constraints:['alone']});
assert.deepEqual(dependentElements({
  ...mixed,
  geometry: {kind:'circle', center:'c', rim:'a'},
}, 'c'), {points:['c', 'a', 'e'], constraints:['propagate']});

console.log(`PASS coupled nonlinear isolation, controls, size limits and dependency traversal (fixture ${elapsed.toFixed(1)} ms)`);
