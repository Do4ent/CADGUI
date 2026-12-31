const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const {test} = require('node:test');

const modules = new Map();
function load(filename) {
  filename = path.resolve(__dirname, filename);
  if (modules.has(filename)) return modules.get(filename);
  const exports = {};
  modules.set(filename, exports);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    require(name) {
      return name.startsWith('.') ? load(path.resolve(path.dirname(filename), name + '.ts')) : require(name);
    },
  });
  return exports;
}

const {mirrorSketch} = load('mirror.ts');
const {
  boundarySignedArea, createArcSketch, createCircleSketch, createMixedSketch,
  createRectangleSketch, curvedProfile, sketchRegion, solveSketch, validateSketchModelState,
} = load('model.ts');
const data = value => JSON.parse(JSON.stringify(value));
const equal = (actual, expected) => assert.deepEqual(data(actual), data(expected));
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`);
const model = (...sketches) => validateSketchModelState({version: 1, units: 'mm', sketches, extrusions: []});
const byId = (state, id) => state.sketches.find(sketch => sketch.id === id);
const coordinates = sketch => sketch.points.map(({x, y}) => [x, y]);

test('both local axes reflect points, fixed supports and only the corresponding signed dimension', () => {
  const polygon = {...createRectangleSketch('panel', 8, 4), plane: 'YZ', origin: [13, 30, -10]};
  const initial = validateSketchModelState({
    ...model(polygon), extrusions: [{id: 'extrude', sketchId: 'panel', bodyId: 'body', depth: 5}],
  });
  const snapshot = data(initial);
  for (const [axis, offset, expected, width, height] of [
    ['u', -3, [[0, -6], [8, -6], [8, -10], [0, -10]], 8, -4],
    ['v', 2, [[4, 0], [-4, 0], [-4, 4], [4, 4]], -8, 4],
  ]) {
    const params = {axis, offset, name: 'Reflected panel'};
    const next = mirrorSketch(initial, 'panel', params, ['copy']);
    const copy = byId(next, 'copy');
    equal(coordinates(copy), expected);
    equal(copy.origin, polygon.origin);
    assert.equal(copy.plane, polygon.plane);
    assert.equal(solveSketch(copy).status, 'fully-constrained');
    equal(copy.constraints.find(c => c.kind === 'fixed'), {
      id: 'fix', kind: 'fixed', pointId: 'p1', x: expected[0][0], y: expected[0][1],
    });
    assert.equal(copy.constraints.find(c => c.kind === 'dx').value, width);
    assert.equal(copy.constraints.find(c => c.kind === 'dy').value, height);
    equal(next.extrusions, initial.extrusions);
    equal(byId(next, 'panel'), polygon);
    const restored = byId(mirrorSketch(next, 'copy', {...params, name: 'Restored panel'}, ['restored']), 'restored');
    equal(restored, {...polygon, id: 'restored', name: 'Restored panel'});
    copy.constraints[0].a = 'changed';
    copy.points[0].x = 99;
    assert.equal(byId(next, 'panel').constraints[0].a, 'p1');
    assert.equal(byId(next, 'panel').points[0].x, 0);
  }
  equal(initial, snapshot);
});

test('open polylines retain directed angle supports and reverse the signed angle', () => {
  const sketch = {
    ...createRectangleSketch('line'),
    closed: false,
    points: [{id: 'a', x: 0, y: 0}, {id: 'b', x: 1, y: 0}, {id: 'c', x: 1, y: 1}],
    constraints: [{id: 'angle', kind: 'angle', a: 'a', b: 'b', c: 'b', d: 'c', value: 90}],
  };
  const initial = model(sketch);
  const copy = byId(mirrorSketch(initial, 'line', {axis: 'v', offset: 2, name: 'Turn'}, ['copy']), 'copy');
  assert.equal(copy.closed, false);
  equal(copy.constraints, [{...sketch.constraints[0], value: -90}]);
  equal(coordinates(copy), [[4, 0], [3, 0], [3, 1]]);
  assert.equal(solveSketch(copy).dof, solveSketch(sketch).dof);
});

test('circular and mixed geometry retain local references and reverse arc traversal', () => {
  const arc = {
    ...createArcSketch('arc', 4),
    constraints: [],
    points: [{id: 'center', x: 0, y: 0}, {id: 'start', x: 4, y: 0}, {id: 'end', x: 0, y: -4}],
  };
  const mixed = createMixedSketch('mixed', 10, 4);
  const circle = createCircleSketch('circle', 3);
  const initial = model(arc, mixed, circle);
  for (const source of [arc, mixed, circle]) {
    const next = mirrorSketch(initial, source.id, {axis: 'u', offset: 2, name: 'Reflected shape'}, ['copy']);
    const copy = byId(next, 'copy');
    const original = sketchRegion(initial, source.id).outer;
    const mirrored = sketchRegion(next, copy.id).outer;
    const originalArea = boundarySignedArea(original);
    if (source.id === 'circle') {
      equal(copy.geometry, circle.geometry);
      equal(mirrored.center, [0, 4]);
      near(mirrored.radius, 3);
      near(boundarySignedArea(mirrored), originalArea);
    } else {
      near(boundarySignedArea(mirrored), -originalArea);
      if (source.id === 'arc') {
        equal(copy.geometry, {...arc.geometry, ccw: false});
        near(curvedProfile(copy).sweep, -curvedProfile(arc).sweep);
      } else {
        equal(copy.geometry.segments, mixed.geometry.segments.map(segment =>
          segment.kind === 'arc' ? {...segment, ccw: false} : segment));
        equal(copy.constraints, mixed.constraints.map(constraint =>
          constraint.kind === 'fixed' ? {...constraint, y: 4} : constraint));
      }
    }
  }
});

test('linked holes are copied independently with their world positions reflected in each plane', () => {
  for (const [plane, axes] of [['XY', [0, 1]], ['XZ', [0, 2]], ['YZ', [1, 2]]]) {
    for (const axis of ['u', 'v']) {
      const origin = [14, -20, 10];
      const holeOrigin = [...origin];
      holeOrigin[axes[0]] += 4;
      holeOrigin[axes[1]] -= 3;
      const source = {...createCircleSketch('outer', 15), name: 'Parent', plane, origin, holes: ['hole']};
      const hole = {...createCircleSketch('hole', 2), name: 'Hole', plane, origin: holeOrigin};
      const initial = model(source, hole, {...hole, id: 'other', name: 'Hole (зеркало)'});
      const next = mirrorSketch(initial, 'outer', {axis, offset: 2, name: ' Copy '}, ['copy', 'copy-hole']);
      const copy = byId(next, 'copy');
      const copyHole = byId(next, 'copy-hole');
      const reflected = axes[axis === 'u' ? 1 : 0];
      const expectedOrigin = [...holeOrigin];
      expectedOrigin[reflected] = 2 * (origin[reflected] + 2) - holeOrigin[reflected];
      assert.equal(copy.name, 'Copy');
      equal(copy.origin, origin);
      equal(copy.holes, ['copy-hole']);
      equal(byId(next, 'outer').holes, ['hole']);
      equal(copyHole.origin, expectedOrigin);
      assert.equal(copyHole.name, 'Hole (зеркало 2)');
      const region = sketchRegion(next, copy.id);
      equal(region.holes[0].center, axis === 'u' ? [4, 7] : [0, -3]);
      near(region.holes[0].radius, 2);
    }
  }
});

test('links preserve hole order when multiple hole copies need distinct names', () => {
  const outer = {...createRectangleSketch('panel'), holes: ['right', 'left']};
  const left = {...createCircleSketch('left', 1), origin: [5, 5, 0]};
  const right = {...createCircleSketch('right', 2), origin: [15, 5, 0]};
  const initial = model(outer, left, right);
  const params = {axis: 'v', offset: 0, name: 'Copy'};
  assert.throws(() => mirrorSketch(initial, 'panel', params, ['copy', 'hole-1', 'hole-1']));
  const next = mirrorSketch(initial, 'panel', params, ['copy', 'hole-1', 'hole-2']);
  const copies = next.sketches.slice(3);
  equal(copies.map(sketch => sketch.id), ['copy', 'hole-1', 'hole-2']);
  equal(copies[0].holes, ['hole-1', 'hole-2']);
  assert.notEqual(copies[1].name, copies[2].name);
  equal(sketchRegion(next, 'copy').holes, [
    {kind: 'circle', center: [-15, 5], radius: 2},
    {kind: 'circle', center: [-5, 5], radius: 1},
  ]);
});

test('invalid parameters, IDs, sources and model limits fail atomically', () => {
  const source = createRectangleSketch('panel');
  const initial = model(source);
  const snapshot = data(initial);
  const params = {axis: 'u', offset: 0, name: 'Copy'};
  assert.doesNotThrow(() => mirrorSketch(initial, 'panel', {...params, name:'x'.repeat(256)}, ['copy']));
  for (const invalid of [{axis: 'x'}, {offset: NaN}, {offset: Infinity}, {offset: 1e6}, {name: ''},
    {name: ' '.repeat(2)}, {name: 'x'.repeat(257)}, {name: source.name.toLowerCase()}]) {
    assert.throws(() => mirrorSketch(initial, 'panel', {...params, ...invalid}, ['copy']));
  }
  for (const ids of [[], [''], ['panel'], ['copy', 'extra']]) {
    assert.throws(() => mirrorSketch(initial, 'panel', params, ids));
  }
  assert.throws(() => mirrorSketch(initial, 'missing', params, ['copy']));
  assert.throws(() => mirrorSketch({...initial, sketches: [{...source, holes: ['missing']}]}, 'panel', params, ['copy']));
  const unsupported = {...source, geometry: {kind: 'spline'}};
  assert.throws(() => mirrorSketch({...initial, sketches: [unsupported]}, 'panel', params, ['copy']));
  const full = model(...Array.from({length: 20}, (_, i) => ({...source, id: 'panel' + i})));
  assert.throws(() => mirrorSketch(full, 'panel0', params, ['copy']));
  equal(initial, snapshot);
});
