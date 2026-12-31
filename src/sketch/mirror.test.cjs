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
  for (const [params, expected] of [
    [{axis: 'v', offset: 2}, [[4, 0], [3, 0], [3, 1]]],
    [{axis: 'line', angle: 45, offset: 0}, [[0, 0], [0, 1], [1, 1]]],
  ]) {
    const copy = byId(mirrorSketch(initial, 'line', {...params, name: 'Turn'}, ['copy']), 'copy');
    assert.equal(copy.closed, false);
    equal(copy.constraints, [{...sketch.constraints[0], value: -90}]);
    copy.points.forEach(({x, y}, index) => {
      near(x, expected[index][0]);
      near(y, expected[index][1]);
    });
    assert.equal(solveSketch(copy).dof, solveSketch(sketch).dof);
  }
});

test('oblique reflection transforms constrained rectangles and restores wrapped frames on reflection twice', () => {
  const source = createRectangleSketch('panel', 8, 4);
  const initial = model(source);
  const offset = Math.SQRT2;
  for (const [angle, distance] of [[45, offset], [-135, -offset]]) {
    const params = {axis: 'line', angle, offset: distance, name: 'Copy'};
    const next = mirrorSketch(initial, 'panel', params, ['copy']);
    const copy = byId(next, 'copy');
    assert.equal(copy.constraintAngle, 90);
    assert.equal(copy.constraints.length, source.constraints.length);
    assert.equal(copy.constraints.find(c => c.kind === 'dx').value, 8);
    assert.equal(copy.constraints.find(c => c.kind === 'dy').value, -4);
    const solved = solveSketch(copy);
    assert.equal(solved.status, 'fully-constrained');
    solved.points.forEach(({x, y}, index) => {
      near(x, source.points[index].y - 2);
      near(y, source.points[index].x + 2);
    });
    const fixed = copy.constraints.find(c => c.kind === 'fixed');
    near(fixed.x, -2);
    near(fixed.y, 2);
    const restored = byId(mirrorSketch(next, 'copy', {...params, name: 'Restored'}, ['restored']), 'restored');
    assert.equal(restored.constraintAngle, undefined);
    assert.equal(solveSketch(restored).status, 'fully-constrained');
    restored.points.forEach(({x, y}, index) => {
      near(x, source.points[index].x);
      near(y, source.points[index].y);
    });

    for (const axis of ['u', 'v']) {
      const local = byId(mirrorSketch(next, 'copy', {axis, offset: 3, name: 'Local'}, ['local']), 'local');
      assert.equal(local.constraintAngle, -90);
      assert.equal(solveSketch(local).status, 'fully-constrained');
      assert.equal(local.constraints.find(c => c.kind === 'dx').value, axis === 'v' ? -8 : 8);
      assert.equal(local.constraints.find(c => c.kind === 'dy').value, axis === 'u' ? 4 : -4);
    }
  }
});

test('line angles at cardinal directions apply their left normal with exact coordinates', () => {
  const source = createRectangleSketch('panel', 8, 4);
  const initial = model(source);
  for (const [angle, x, y, frame] of [
    [-180, 0, -6, undefined], [-90, 6, 0, 180], [0, 0, 6, undefined],
    [90, -6, 0, 180], [180, 0, -6, undefined],
  ]) {
    const copy = byId(mirrorSketch(initial, 'panel', {axis: 'line', angle, offset: 3, name: 'Copy'}, ['copy']), 'copy');
    equal(copy.points[0], {id: 'p1', x, y});
    assert.equal(copy.constraintAngle, frame);
    assert.equal(solveSketch(copy).status, 'fully-constrained');
  }
});

test('line reflection preserves the point and constraint counts at the model limits', () => {
  const points = Array.from({length: 32}, (_, i) => ({id: `p${i}`, x: i, y: 0}));
  const constraints = points.flatMap(({id, x, y}, i) => Array.from({length: 4}, (_, j) => ({
    id: `fix-${i}-${j}`, kind: 'fixed', pointId: id, x, y,
  })));
  const source = {...createRectangleSketch('panel'), closed: false, points, constraints};
  const next = mirrorSketch(model(source), source.id, {axis: 'line', angle: 30, offset: 0, name: 'Copy'}, ['copy']);
  const copy = byId(next, 'copy');
  assert.equal(copy.points.length, 32);
  assert.equal(copy.constraints.length, 128);
  assert.equal(solveSketch(copy).status, 'fully-constrained');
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
    const next = mirrorSketch(initial, source.id, {axis: 'line', angle: 45, offset: 2, name: 'Reflected shape'}, ['copy']);
    const copy = byId(next, 'copy');
    const original = sketchRegion(initial, source.id).outer;
    const mirrored = sketchRegion(next, copy.id).outer;
    const originalArea = boundarySignedArea(original);
    if (source.id === 'circle') {
      equal(copy.geometry, circle.geometry);
      near(mirrored.center[0], -2 * Math.SQRT2);
      near(mirrored.center[1], 2 * Math.SQRT2);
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
        equal(copy.constraints.filter(c => c.kind !== 'fixed'), mixed.constraints.filter(c => c.kind !== 'fixed'));
        const fixed = copy.constraints.find(c => c.kind === 'fixed');
        near(fixed.x, -2 * Math.SQRT2);
        near(fixed.y, 2 * Math.SQRT2);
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

test('oblique reflection transforms linked hole origins and local geometry in each plane', () => {
  for (const [plane, [u, v]] of [['XY', [0, 1]], ['XZ', [0, 2]], ['YZ', [1, 2]]]) {
    const origin = [14, -20, 10];
    const holeOrigin = [...origin];
    holeOrigin[u] += 4;
    holeOrigin[v] -= 3;
    const source = {...createCircleSketch('outer', 15), name: 'Parent', plane, origin, holes: ['hole']};
    const hole = {...createCircleSketch('hole', 2), name: 'Hole', plane, origin: holeOrigin};
    const initial = model(source, hole);
    const params = {axis: 'line', angle: 45, offset: Math.SQRT2, name: 'Copy'};
    const next = mirrorSketch(initial, 'outer', params, ['copy', 'copy-hole']);
    const copyHole = byId(next, 'copy-hole');
    const expectedOrigin = [...origin];
    expectedOrigin[u] -= 5;
    expectedOrigin[v] += 6;
    copyHole.origin.forEach((value, index) => near(value, expectedOrigin[index]));
    near(copyHole.points[1].x, 0);
    near(copyHole.points[1].y, 2);
    const boundary = sketchRegion(next, 'copy').holes[0];
    near(boundary.center[0], -5);
    near(boundary.center[1], 6);
    near(boundary.radius, 2);
    const restored = mirrorSketch(next, 'copy', {...params, name: 'Restored'}, ['restored', 'restored-hole']);
    byId(restored, 'restored-hole').origin.forEach((value, index) => near(value, holeOrigin[index]));
  }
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
  for (const angle of [undefined, NaN, Infinity, -180.001, 180.001, '45']) {
    assert.throws(() => mirrorSketch(initial, 'panel', {...params, axis: 'line', angle}, ['copy']), /угол прямой/);
  }
  assert.throws(() => mirrorSketch(initial, 'missing', params, ['copy']));
  assert.throws(() => mirrorSketch({...initial, sketches: [{...source, holes: ['missing']}]}, 'panel', params, ['copy']));
  const unsupported = {...source, geometry: {kind: 'spline'}};
  assert.throws(() => mirrorSketch({...initial, sketches: [unsupported]}, 'panel', params, ['copy']));
  const full = model(...Array.from({length: 20}, (_, i) => ({...source, id: 'panel' + i})));
  assert.throws(() => mirrorSketch(full, 'panel0', params, ['copy']));
  equal(initial, snapshot);
});

test('a small nonzero angle remains significant on a long fixed segment', () => {
  const points = [{id:'a', x:0, y:-500000}, {id:'b', x:0, y:500000}];
  const source = {...createRectangleSketch('long'), closed:false, points, constraints:[
    ...points.map(({id,x,y})=>({id:'fix-'+id,kind:'fixed',pointId:id,x,y})),
    {id:'parallel',kind:'vertical',a:'a',b:'b'},
  ]};
  const next = mirrorSketch(model(source), 'long', {axis:'line',angle:4e-13,offset:0,name:'Tilt'}, ['tilt']);
  const copy = byId(next,'tilt');
  assert.equal(copy.constraintAngle,8e-13);
  assert.equal(solveSketch(copy).status,'fully-constrained');
});

const {detachMirror, removeSketch, upsertSketch} = load('model.ts');
const {editDimension} = load('dimensionEdit.ts');
const linked = {axis:'line',angle:32,offset:-2,linked:true,name:'First'};

test('linked chains refresh by ID, preserve snapshots and detach at any root', () => {
  const first = mirrorSketch(model(createRectangleSketch('r')), 'r', linked, ['a']);
  const chain = mirrorSketch(first, 'a', {...linked,name:'Second'}, ['b']);
  const withSnapshot = mirrorSketch(chain, 'a', {...linked,name:'Static',linked:false}, ['c']);
  assert.ok(!byId(withSnapshot,'c').mirrorLink);
  const original = data(withSnapshot);
  const edited = editDimension({...withSnapshot,sketches:[...withSnapshot.sketches].reverse()}, 'r','width',24);
  near(byId(edited,'b').points[1].x,24);
  near(byId(edited,'c').points[1].x,20);
  equal(withSnapshot,original);
  assert.throws(()=>editDimension(edited,'a','width',22),/зеркальную связь/);
  const detached = detachMirror(edited,'a');
  const resized = editDimension(detached,'r','width',30);
  near(byId(resized,'b').points[1].x,24);
  near(byId(editDimension(resized,'a','width',26),'b').points[1].x,26);
  const frozen = validateSketchModelState(removeSketch(edited,'r'));
  assert.ok(!byId(frozen,'a').mirrorLink);
  assert.equal(byId(frozen,'b').mirrorLink.sourceId,'a');
  equal(byId(frozen,'a').points,byId(edited,'a').points);
});

test('linked holes retain identity, move with sources and detach as a group', () => {
  const outer = {...createRectangleSketch('r'), holes:['h']};
  const hole = {...createCircleSketch('h',1),origin:[5,5,0]};
  const first = mirrorSketch(model(outer,hole),'r',linked,['a','ah']);
  assert.equal(byId(first,'ah').mirrorLink.ownerId,'a');
  const updated = upsertSketch(first,{...hole,origin:[7,5,0]});
  const ordinary = mirrorSketch(model(outer,{...hole,origin:[7,5,0]}),'r',{...linked,linked:false},['a','ah']);
  equal(sketchRegion(updated,'a'),sketchRegion(ordinary,'a'));
  assert.throws(()=>upsertSketch(updated,{...outer,holes:[]}));
  assert.throws(()=>upsertSketch(updated,{...hole,origin:[0,0,0]}));
  assert.throws(()=>removeSketch(updated,'ah'));
  assert.throws(()=>detachMirror(updated,'ah'));
  for(const changed of [detachMirror(updated,'a'),removeSketch(updated,'r'),
    removeSketch(updated,'h'),removeSketch(updated,'a')]) {
    const next = validateSketchModelState(changed);
    assert.ok(next.sketches.every(item=>!item.mirrorLink));
    equal(byId(next,'ah').origin,byId(updated,'ah').origin);
  }
  const orphan = data(updated);
  byId(orphan,'ah').mirrorLink.ownerId = 'r';
  assert.throws(()=>validateSketchModelState(orphan));
});

test('linked mirror inputs reject cycles, stale snapshots and invalid or missing references', () => {
  const state = mirrorSketch(model(createRectangleSketch('r')),'r',linked,['a']);
  for (const patch of [{sourceId:'a'},{sourceId:'missing'},{offset:4},{axis:'x'},{angle:181},{extra:true}]) {
    const bad = data(state);
    Object.assign(byId(bad,'a').mirrorLink,patch);
    assert.throws(()=>validateSketchModelState(bad));
  }
  const cycle = data(state);
  byId(cycle,'r').mirrorLink = {...byId(cycle,'a').mirrorLink,sourceId:'a'};
  assert.throws(()=>validateSketchModelState(cycle),/Циклическая/);
  const stale = data(state);
  byId(stale,'r').constraints.find(c=>c.id==='width').value=26;
  assert.throws(()=>validateSketchModelState(stale),/не соответствует/);
});

test('link validation solves reflected coordinates at the same tolerance as stored geometry', () => {
  const point = {...createRectangleSketch('p'),closed:false,points:[{id:'q',x:9e-9,y:9e-9}],
    constraints:[{id:'anchor',kind:'fixed',pointId:'q',x:0,y:0}]};
  const state = mirrorSketch(model(point),'p',{...linked,angle:22.5,offset:0},['a']);
  equal(byId(state,'a').points,[{id:'q',x:0,y:0}]);
  equal(validateSketchModelState(data(state)),state);
});
