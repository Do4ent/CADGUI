const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const DxfParser = require('dxf-parser');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {sheetDxf} = require('./sheetDxf');
const {defaultSheet} = require('./sheetParameters');

function verifyFlatPattern(parameters, expectedLength, expectedBend) {
  const {width} = parameters;
  const drawing = new DxfParser().parseSync(sheetDxf(parameters));
  assert.equal(drawing.header.$INSUNITS, 4);
  assert.ok(drawing.tables.layer.layers.CUT);
  assert.ok(drawing.tables.layer.layers.BEND);
  assert.equal(drawing.entities.length, 2);
  const outline = drawing.entities.find(entity => entity.layer === 'CUT');
  const bend = drawing.entities.find(entity => entity.layer === 'BEND');
  assert.equal(outline.type, 'LWPOLYLINE');
  assert.equal(outline.shape, true);
  assert.deepEqual(outline.vertices.map(({x, y}) => [x, y]), [
    [0, 0], [expectedLength, 0], [expectedLength, width], [0, width],
  ]);
  assert.equal(bend.type, 'LINE');
  assert.deepEqual(bend.vertices, [
    {x: expectedBend, y: 0, z: 0},
    {x: expectedBend, y: width, z: 0},
  ]);
}

const defaults = defaultSheet();
verifyFlatPattern(defaults, 60 + 2.4 * Math.PI + 40, 60 + 1.2 * Math.PI);
verifyFlatPattern({...defaults, width: 23, inlet: 75, outlet: 27, angle: 180, kFactor: 0}, 75 + 4 * Math.PI + 27, 75 + 2 * Math.PI);
verifyFlatPattern({...defaults, width: 23, inlet: 75, outlet: 27, angle: 180, kFactor: 1}, 75 + 6 * Math.PI + 27, 75 + 3 * Math.PI);
assert.throws(() => sheetDxf({...defaults, kFactor: 1.1}), /K-фактор/);
assert.throws(() => sheetDxf({...defaults, width: NaN}), /параметры/);
console.log('PASS sheet flat-pattern DXF units, cut outline, bend center, K-factor and validation');

const {stripDxf} = require('./sheetDxf');
const {stripMetrics} = require('./sheetStrip');
const reference = require('../../tests/sheet-metal/mixed-reference.json');
const strip = {width:50, thickness:2, inlet:60, kFactor:0.4, flat:false, bends:[
  {radius:4, angle:90, straight:30}, {radius:6, angle:-60, straight:40}, {radius:3, angle:45, straight:25},
]};
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-6, `${a} vs ${b}`);
near(stripMetrics(strip).volume, reference.volume);
for (const flat of [false,true]) {
  const drawing = new DxfParser().parseSync(stripDxf({...strip,flat}));
  const [cut,...marks] = drawing.entities;
  assert.equal(cut.layer,'CUT');
  assert.equal(cut.shape,true);
  near(cut.vertices[2].x,reference.flatLength);
  near(cut.vertices[2].y,reference.width);
  assert.equal(marks.length,reference.bendCenters.length);
  marks.forEach(({layer,vertices},i) => {
    assert.equal(layer,'BEND');
    near(vertices[0].x,reference.bendCenters[i]);
    near(vertices[1].x,reference.bendCenters[i]);
    near(vertices[0].y,0);
    near(vertices[1].y,reference.width);
  });
}
console.log('PASS mixed strip DXF against FreeCAD SheetMetal measurements in both states');
