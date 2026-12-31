const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => module._compile(
  ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText,
  filename,
);

const {createRectangleSketch} = require('./model');
const {linearDiagnostics} = require('./linearDiagnostics');

const rectangle = createRectangleSketch('rectangle');
const dx = (id, a, b, value) => ({id, kind: 'dx', a, b, value});
const dy = (id, a, b, value) => ({id, kind: 'dy', a, b, value});
const fixed = (id, pointId, x, y) => ({id, kind: 'fixed', pointId, x, y});
const relation = (id, kind, a, b) => ({id, kind, a, b});
const diagnose = (constraints, changes) => linearDiagnostics({...rectangle, constraints, ...changes});
const empty = {conflicts: [], redundant: []};
const width = dx('width-a', 'p1', 'p2', 6);
const otherWidth = dx('width-b', 'p1', 'p2', 8);

assert.deepEqual(linearDiagnostics(rectangle), empty);
assert.deepEqual(diagnose([...rectangle.constraints, otherWidth]), {
  conflicts: ['width', 'width-b'],
  redundant: [],
});
assert.deepEqual(diagnose([width, otherWidth]), {
  conflicts: ['width-a', 'width-b'],
  redundant: [],
});
assert.deepEqual(diagnose([width, {...otherWidth, value: 6}]), {
  conflicts: [],
  redundant: ['width-b'],
});
assert.deepEqual(diagnose([width, dx('reverse', 'p2', 'p1', -6 + 5e-9)]), {
  conflicts: [],
  redundant: ['reverse'],
});

assert.deepEqual(diagnose([
  width,
  dx('off-path', 'p2', 'p4', 9),
  dy('other-axis', 'p1', 'p3', 7),
  dx('second-edge', 'p3', 'p2', -2),
  dx('closes-cycle', 'p3', 'p1', -10),
]), {conflicts: ['width-a', 'second-edge', 'closes-cycle'], redundant: []});

assert.deepEqual(diagnose([
  fixed('first-point', 'p1', 2, 3),
  fixed('second-point', 'p2', 8, 9),
  relation('horizontal', 'horizontal', 'p1', 'p2'),
]), {conflicts: ['first-point', 'second-point', 'horizontal'], redundant: []});

assert.deepEqual(diagnose([
  fixed('first-point', 'p1', 2, 3),
  width,
  fixed('partial-fixed', 'p2', 8, 9),
  fixed('duplicate-fixed', 'p2', 8, 9),
]), {conflicts: [], redundant: ['duplicate-fixed']});

assert.deepEqual(diagnose([
  relation('vertical', 'vertical', 'p1', 'p2'),
  relation('partial-coincident', 'coincident', 'p1', 'p2'),
  relation('duplicate-coincident', 'coincident', 'p2', 'p1'),
  dy('y-conflict', 'p2', 'p1', -2),
]), {conflicts: ['partial-coincident', 'y-conflict'], redundant: ['duplicate-coincident']});

for (const nonlinear of [
  {id: 'distance', kind: 'distance', a: 'p1', b: 'p2', value: 6},
  {id: 'equal-length', kind: 'equal-length', a: 'p1', b: 'p2', c: 'p3', d: 'p4'},
  {id: 'angle', kind: 'angle', a: 'p1', b: 'p2', c: 'p3', d: 'p4', value: 90},
  {id: 'tangent', kind: 'tangent', center: 'p1', point: 'p2', other: 'p3'},
]) {
  assert.deepEqual(diagnose([width, otherWidth, nonlinear]), empty);
}
assert.deepEqual(diagnose([width, otherWidth], {geometry: {kind: 'circle', center: 'p1', rim: 'p2'}}), empty);
assert.deepEqual(diagnose([width, otherWidth], {holes: ['hole']}), empty);

console.log('PASS: linear sketch diagnostics');

const {projectedLengthConflicts} = require('./linearDiagnostics');
const checkLength = (constraints, value, a='a', b='b') => projectedLengthConflicts({
  ...rectangle, constraints: [...constraints, {id:'length', kind:'distance', a, b, value}],
});
const projections = [dx('x', 'b', 'a', -3), dy('y', 'a', 'b', 4), dy('unrelated', 'q', 'r', 5)];
assert.deepEqual(checkLength(projections, 5), []);
assert.deepEqual(checkLength(projections, 5 + 2e-8), []);
assert.deepEqual(checkLength(projections, 6), ['x','y','length']);
assert.deepEqual(checkLength(projections, 3.5), ['y','length']);
assert.deepEqual(checkLength(projections.slice(0, 1), 8), []);
assert.deepEqual(checkLength([fixed('p','a',2,1),fixed('q','b',5,5)], 7), ['p','q','length']);
assert.deepEqual(checkLength([dx('u','a','c',-1),dx('v','c','b',-3)], 3), ['u','v','length']);
assert.deepEqual(checkLength([dx('u','a','c',-1),dx('v','c','b',-3)], 4 - 2.9e-8), []);

// Fixed coordinates stay in plane space while signed offsets follow the rotated axes.
const rotatedPair = [fixed('a0','p1',2,3), fixed('b0','p2',2,9), width];
assert.deepEqual(diagnose(rotatedPair,{constraintAngle:90}),{conflicts:[],redundant:['width-a']});
assert.deepEqual(diagnose(rotatedPair,{constraintAngle:-90}).conflicts,['a0','b0','width-a']);
