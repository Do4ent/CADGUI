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
