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
const {angleConflicts} = require('./angleConflicts');

function angle(id, from, to, value) {
  const [a, b] = from;
  const [c, d] = to;
  return {id, kind: 'angle', a, b, c, d, value};
}

const first = ['a', 'b'];
const second = ['c', 'd'];
const third = ['e', 'f'];
const fourth = ['g', 'h'];

test('returns only constraints on the contradictory cycle, in document order', () => {
  const edges = [
    angle('ab', first, second, 30),
    angle('branch', first, fourth, 22),
    {id: 'length', kind: 'distance', a: 'a', b: 'b', value: 12},
    angle('ca', third, first, -80),
    angle('bc', second, third, 35),
  ];
  assert.deepEqual(angleConflicts(edges), ['ab', 'ca', 'bc']);
  assert.deepEqual(angleConflicts(edges.slice(0, -1)), []);
});

test('accepts cyclic 360-degree wraps and correctly compares reversed endpoints', () => {
  const edges = [
    angle('ab', first, second, 390),
    angle('bc', [...second].reverse(), third, -145),
    angle('ca', [...first].reverse(), [...third].reverse(), 65),
  ];
  assert.deepEqual(angleConflicts(edges), []);
  assert.deepEqual(angleConflicts([...edges.slice(0, -1), {...edges[2], value: 245}]), ['ab', 'bc', 'ca']);
});

test('uses the accumulated native solver tolerance for the actual cycle', () => {
  const radiansToDegrees = 180 / Math.PI;
  const edges = [
    angle('lead', fourth, first, 20),
    angle('ab', first, second, 30),
    angle('bc', second, third, 35),
  ];
  assert.deepEqual(angleConflicts([...edges, angle('ac', first, third, 65 + 2.9e-8 * radiansToDegrees)]), []);
  assert.deepEqual(angleConflicts([...edges, angle('ac', first, third, 65 + 3.1e-8 * radiansToDegrees)]), ['ab', 'bc', 'ac']);
});

test('includes tangency only when neither of its two perpendicular directions fits', () => {
  const edges = [
    {id: 'tangent', kind: 'tangent', center: 'a', point: 'b', other: 'c'},
    angle('line', ['c', 'b'], third, 15),
  ];
  for (const value of [105, -75, 465]) {
    assert.deepEqual(angleConflicts([...edges, angle('link', first, third, value)]), []);
  }
  assert.deepEqual(angleConflicts([...edges, angle('link', first, third, 90)]), ['tangent', 'line', 'link']);
});

test('leaves direct dimensions and degenerate or nonfinite rows outside cycle checks', () => {
  assert.deepEqual(angleConflicts([
    angle('ab', first, second, 30),
    angle('other ab', first, second, 50),
    angle('self', first, [...first].reverse(), 60),
    angle('point', ['e', 'e'], third, 60),
    angle('invalid', first, third, Infinity),
    angle('bc', second, third, 35),
    {id: 'horizontal', kind: 'horizontal', a: 'a', b: 'b'},
    {id: 'vertical', kind: 'vertical', a: 'c', b: 'd'},
  ]), []);
});

test('a tangent and a driving angle on the same pair must be perpendicular', () => {
  const tangent = {id:'t', kind:'tangent', center:'a', point:'b', other:'c'};
  for (const degrees of [-90, 90, 270]) {
    assert.deepEqual(angleConflicts([tangent, angle('drive', ['b','c'], ['a','b'], degrees)]), []);
  }
  assert.deepEqual(angleConflicts([tangent, angle('drive', ['b','c'], ['a','b'], 45)]), ['t','drive']);
});
