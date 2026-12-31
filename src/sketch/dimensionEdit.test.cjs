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

const {editDimension, sketchDimensions} = require('./dimensionEdit.ts');
const {createCircleSketch, createRectangleSketch, createSketchModelState, upsertSketch} = require('./model.ts');

const modelWith = sketch => upsertSketch(createSketchModelState(), sketch);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} ≠ ${expected}`);

test('preset widths and heights are edited as magnitudes with the original direction', () => {
  const rectangle = createRectangleSketch('rect', 20, 10);
  const mirrored = {
    ...rectangle,
    points: rectangle.points.map(point => ({...point, x: -point.x, y: -point.y})),
    constraints: rectangle.constraints.map(constraint =>
      constraint.id === 'width' || constraint.id === 'height'
        ? {...constraint, value: -constraint.value}
        : constraint),
  };
  const sibling = createCircleSketch('other', 3);
  const state = {
    ...upsertSketch(modelWith(mirrored), sibling),
    extrusions: [{id: 'extrusion', sketchId: 'rect', bodyId: 'solid', depth: 5}],
    featureRebuildOrder: ['extrusion'],
  };
  const before = structuredClone(state);
  assert.deepEqual(sketchDimensions(mirrored).map(({id, value, unit}) => [id, value, unit]), [
    ['width', 20, 'мм'],
    ['height', 10, 'мм'],
  ]);

  const edited = editDimension(editDimension(state, 'rect', 'width', 32), 'rect', 'height', 13);
  assert.deepEqual(state, before);
  assert.deepEqual(edited.extrusions, state.extrusions);
  assert.deepEqual(edited.featureRebuildOrder, state.featureRebuildOrder);
  assert.deepEqual(edited.sketches[1], state.sketches[1]);
  const [next] = edited.sketches;
  assert.deepEqual(next.constraints.slice(0, -2), mirrored.constraints.slice(0, -2));
  assert.deepEqual(next.constraints.slice(-2).map(c => c.value), [-32, -13]);
  near(next.points.find(p => p.id === 'p3').x, -32);
  near(next.points.find(p => p.id === 'p3').y, -13);
});

test('general coordinate differences retain their sign and accept zero', () => {
  const sketch = {
    ...createRectangleSketch('rect'),
    constraints: [
      {id: 'horizontalOffset', kind: 'dx', a: 'p2', b: 'p1', value: -20},
      {id: 'verticalOffset', kind: 'dy', a: 'p4', b: 'p1', value: -10},
    ],
  };
  assert.deepEqual(sketchDimensions(sketch).map(dimension => dimension.value), [-20, -10]);
  const state = modelWith(sketch);
  const next = editDimension(editDimension(state, 'rect', 'horizontalOffset', 8), 'rect', 'verticalOffset', 0);
  assert.deepEqual(sketchDimensions(next.sketches[0]).map(dimension => dimension.value), [8, 0]);
});

test('distances and circle radii solve using their existing supports', () => {
  const circle = createCircleSketch('curve', 5);
  circle.constraints.find(c => c.id === 'radius').id = 'r';
  assert.deepEqual(sketchDimensions(circle), [{id: 'r', label: 'Радиус эскиза', value: 5, unit: 'мм'}]);
  const [next] = editDimension(modelWith(circle), 'curve', 'r', 12).sketches;
  assert.deepEqual(next.geometry, circle.geometry);
  near(next.points.find(p => p.id === 'rim').x, 12);

  const rectangle = createRectangleSketch('rect', 20, 10);
  const open = {
    ...rectangle,
    closed: false,
    constraints: [{id: 'length', kind: 'distance', a: 'p1', b: 'p2', value: 20}],
  };
  const [edited] = editDimension(modelWith(open), 'rect', 'length', 8).sketches;
  assert.deepEqual(sketchDimensions(edited), [{id: 'length', label: 'Расстояние', value: 8, unit: 'мм'}]);
  near(edited.points[1].x - edited.points[0].x, 8);
});

test('directed angles preserve the sign and solve in degrees', () => {
  const sketch = {
    ...createRectangleSketch('angular', 10, 10),
    closed: false,
    constraints: [
      {id: 'turn', kind: 'angle', a: 'p1', b: 'p2', c: 'p2', d: 'p3', value: 90},
    ],
  };
  const [edited] = editDimension(modelWith(sketch), 'angular', 'turn', -25).sketches;
  assert.deepEqual(sketchDimensions(edited), [{id: 'turn', label: 'Угол', value: -25, unit: '°'}]);
  const [a, b, c] = edited.points;
  const raw = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
  near(Math.atan2(Math.sin(raw), Math.cos(raw)) * 180 / Math.PI, -25);
  assert.throws(() => editDimension(modelWith(sketch), 'angular', 'turn', 181), /180°/);
});

test('rejected bounds, IDs and conflicts leave the model untouched', () => {
  const rectangle = createRectangleSketch('rect', 20, 10);
  rectangle.constraints.push({id: 'duplicate', kind: 'dx', a: 'p1', b: 'p2', value: 20});
  const state = modelWith(rectangle);
  const before = structuredClone(state);
  for (const value of [0, -1, 1_000_001]) {
    assert.throws(() => editDimension(state, 'rect', 'width', value), /от 0,00001/);
  }
  for (const value of [Infinity, NaN]) {
    assert.throws(() => editDimension(state, 'rect', 'width', value), /конечное число/);
  }
  assert.throws(() => editDimension(state, 'missing', 'width', 8), /Эскиз.*не найден/);
  assert.throws(() => editDimension(state, 'rect', 'fix', 8), /Размер.*не найден/);
  assert.throws(() => editDimension(state, 'rect', 'width', 8), /Конфликтующие ограничения: width, duplicate/);
  assert.deepEqual(state, before);
});

test('existing profile validation rejects a solved edit that degenerates a linked extrusion', () => {
  const sketch = createRectangleSketch('rect');
  sketch.constraints.find(c => c.id === 'width').id = 'signed-width';
  const state = {
    ...modelWith(sketch),
    extrusions: [{id: 'extrusion', sketchId: 'rect', bodyId: 'solid', depth: 5}],
  };
  const before = structuredClone(state);
  assert.throws(() => editDimension(state, 'rect', 'signed-width', 0), /нулевое ребро/);
  assert.deepEqual(state, before);
});

test('rotated projections drive linear and nonlinear sketches in the same frame', () => {
  const {solveSketch} = require('./model');
  for (const extra of [[], [{id:'side',kind:'distance',a:'p1',b:'p4',value:10}]]) {
    const source = createRectangleSketch('r');
    const angle = 33 * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    const rotated = {...source, constraintAngle:33, constraints:[...source.constraints,...extra],
      points:source.points.map(({id,x,y})=>({id,x:c*x-s*y,y:s*x+c*y}))};
    const edited = editDimension(modelWith(rotated),'r','width',28).sketches[0];
    const result = solveSketch(edited);
    assert.equal(result.status,'fully-constrained');
    near(result.points[1].x,28*c);
    near(result.points[1].y,28*s);
    near(result.points[3].x,-10*s);
    near(result.points[3].y,10*c);
  }
  for (const constraintAngle of [-181,-180,181,NaN,Infinity,'54',null]) {
    assert.throws(()=>solveSketch({...createRectangleSketch('r'),constraintAngle}));
  }
});
