const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => module._compile(
  ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText,
  filename,
);
const {lengthConflicts} = require('./lengthConflicts');
const distance = (id, a, b, value) => ({id, kind:'distance', a, b, value});
const equal = (id, a, b, c, d) => ({id, kind:'equal-length', a, b, c, d});

test('equal-length chains report the shortest supporting path in document order', () => {
  const constraints = [
    equal('branch', 'a', 'b', 'g', 'h'),
    equal('second', 'f', 'e', 'd', 'c'),
    distance('one', 'b', 'a', 5),
    equal('detour', 'g', 'h', 'c', 'd'),
    distance('unrelated', 'i', 'j', 9),
    equal('first', 'c', 'd', 'a', 'b'),
    distance('two', 'e', 'f', 6),
  ];
  assert.deepEqual(lengthConflicts(constraints), ['second', 'one', 'first', 'two']);
});

test('chain tolerance includes both driving constraints and every equality', () => {
  const constraints = [
    distance('one', 'a', 'b', 5),
    equal('first', 'a', 'b', 'c', 'd'),
    equal('second', 'c', 'd', 'e', 'f'),
  ];
  const conflict = delta => lengthConflicts([...constraints, distance('two', 'e', 'f', 5 + delta)]);
  assert.deepEqual(conflict(3.9e-8), []);
  assert.deepEqual(conflict(4.1e-8), ['one', 'first', 'second', 'two']);
});

test('triangle inequalities cover every longest side and tolerate degenerate triangles', () => {
  const conflict = (ab, bc, ca) => lengthConflicts([
    distance('ab', 'a', 'b', ab),
    distance('bc', 'b', 'c', bc),
    distance('ca', 'c', 'a', ca),
    distance('other', 'x', 'y', 20),
  ]);
  assert.deepEqual(conflict(2, 3, 5), []);
  assert.deepEqual(conflict(2, 3, 5 + 2.9e-8), []);
  assert.deepEqual(conflict(2, 3, 5 + 3.1e-8), ['ab', 'bc', 'ca']);
  assert.deepEqual(conflict(6, 2, 3), ['ab', 'bc', 'ca']);
  assert.deepEqual(conflict(3, 6, 2), ['ab', 'bc', 'ca']);
});

test('driving distances can bound a triangle through equal-length constraints', () => {
  const conflict = long => lengthConflicts([
    equal('short link', 'a', 'b', 'x', 'y'),
    distance('short driver', 'x', 'y', 2),
    distance('other side', 'b', 'c', 3),
    equal('long link', 'z', 'w', 'a', 'c'),
    distance('long driver', 'w', 'z', long),
    equal('irrelevant link', 'z', 'w', 'i', 'j'),
  ]);
  assert.deepEqual(conflict(5 + 4.9e-8), []);
  assert.deepEqual(conflict(5 + 5.1e-8), [
    'short link', 'short driver', 'other side', 'long link', 'long driver',
  ]);
});

test('unbounded sides and unrelated or coincident segment references produce no proof', () => {
  assert.deepEqual(lengthConflicts([
    distance('ab', '__proto__', 'b', 2),
    distance('bc', 'b', 'c', 3),
    distance('zero', 'c', 'c', 6),
    equal('degenerate', 'c', 'c', 'c', '__proto__'),
    equal('self', 'b', 'c', 'c', 'b'),
  ]), []);
});

const {solveNonlinearSketch} = require('./nonlinear');
const arc = {kind: 'arc', center: 'center', start: 'start', end: 'end', ccw: true};
const mixed = {
  kind: 'mixed',
  segments: [{...arc, id: 'arc'}, {id: 'chord', kind: 'line', start: 'end', end: 'start'}],
};
const arcPoints = [
  {id: 'center', x: 0, y: 0},
  {id: 'start', x: 5, y: 0},
  {id: 'end', x: 2.5, y: 5 * Math.sqrt(3) / 2},
];

test('a standalone arc proves that incompatible endpoint radii conflict', () => {
  const constraints = [
    distance('start radius', 'start', 'center', 5),
    {id: 'center anchor', kind: 'fixed', pointId: 'center', x: 0, y: 0},
    distance('end radius', 'center', 'end', 6),
  ];
  assert.equal(solveNonlinearSketch({geometry: arc, points: arcPoints, constraints}).status, 'inconsistent');
  assert.deepEqual(lengthConflicts(constraints), []);
  assert.deepEqual(lengthConflicts(constraints, arc), ['start radius', 'end radius']);

  const compatible = [constraints[0], constraints[1], {...constraints[2], value: 5}];
  assert.equal(solveNonlinearSketch({geometry: arc, points: arcPoints, constraints: compatible}).status, 'under-constrained');
  assert.deepEqual(lengthConflicts(compatible, arc), []);
});

test('each implicit radius equality consumes one native solver residual tolerance', () => {
  const epsilon = 1e-8;
  const constraints = [
    distance('start radius', 'start', 'center', 5),
    distance('end radius', 'center', 'end', 5 + 2.9 * epsilon),
  ];
  const points = [
    arcPoints[0],
    {id: 'start', x: 5 + 0.97 * epsilon, y: 0},
    {id: 'end', x: 0, y: 5 + 1.93 * epsilon},
  ];
  assert.equal(solveNonlinearSketch({geometry: arc, points, constraints}).status, 'under-constrained');
  assert.deepEqual(lengthConflicts(constraints, arc), []);
  assert.deepEqual(lengthConflicts([
    constraints[0], {...constraints[1], value: 5 + 3.1 * epsilon},
  ], arc), ['start radius', 'end radius']);
});

test('a mixed arc can join explicit equal-length links without introducing a synthetic evidence ID', () => {
  const constraints = [
    equal('chord equals end radius', 'start', 'end', 'center', 'end'),
    distance('start radius', 'center', 'start', 5),
    distance('chord length', 'start', 'end', 6),
  ];
  assert.equal(solveNonlinearSketch({geometry: mixed, points: arcPoints, constraints}).status, 'inconsistent');
  assert.deepEqual(lengthConflicts(constraints), []);
  assert.deepEqual(lengthConflicts(constraints, mixed), ['chord equals end radius', 'start radius', 'chord length']);

  const compatible = [constraints[0], constraints[1], {...constraints[2], value: 5}];
  assert.equal(solveNonlinearSketch({geometry: mixed, points: arcPoints, constraints: compatible}).status, 'under-constrained');
  assert.deepEqual(lengthConflicts(compatible, mixed), []);
});

test('closed length chains without diagonals include only supporting constraints', () => {
  const polygon = long => [
    distance('closing','d','__proto__',long),
    distance('first','__proto__','b',2),
    distance('branch','b','e',9),
    equal('transfer','c','b','x','y'),
    distance('second','y','x',3),
    distance('third','d','c',4),
  ];
  assert.deepEqual(lengthConflicts(polygon(8)), []);
  assert.deepEqual(lengthConflicts(polygon(9 + 4.9e-8)), []);
  assert.deepEqual(lengthConflicts(polygon(9 + 5.1e-8)), ['closing','first','transfer','second','third']);
  assert.deepEqual(lengthConflicts(polygon(10).slice(1)), []);
});

test('a five-sided loop reports the dimension that prevents closure', () => {
  const sides = ['a','b','c','d','e'].map((a,i,ids) =>
    distance(a,a,ids[(i+1)%ids.length],i===3 ? 5 : 1));
  assert.deepEqual(lengthConflicts(sides), ['a','b','c','d','e']);
  sides[3].value = 1;
  assert.deepEqual(lengthConflicts(sides), []);
});
