const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {defaultSheet, validateSheet, sheetMetrics} = require('./sheetParameters');
const {defaultTube} = require('./tubeParameters');
const {createDocument, validateDocument, serializeDocument, parseDocument} = require('../documents/documentModel');
const {zSheetMetrics} = require('./sheetZ');
const {sheetDxf, zSheetDxf} = require('./sheetDxf');
const DxfParser = require('dxf-parser');
const sheet = defaultSheet();
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-6, `${a} vs ${b}`);
for (const ref of require('../../tests/sheet-metal/reference.json')) {
  const params = {...sheet, angle:ref.angle, kFactor:ref.kFactor};
  const {volume, flatLength, bendCenter} = sheetMetrics(params);
  const {entities} = new DxfParser().parseSync(sheetDxf(params));
  const outline = entities.find(e => e.layer === 'CUT');
  const bend = entities.find(e => e.layer === 'BEND');
  near(volume, ref.volume);
  near(flatLength, ref.flatLength);
  near(bendCenter, ref.bendCenter);
  near(outline.vertices[2].x, ref.flatLength);
  near(outline.vertices[2].y, ref.width);
  near(bend.vertices[0].x, ref.bendCenter);
}
for (const patch of [{angle:181},{angle:0},{width:0},{inlet:null},{extra:1},{radius:-1},
                     {thickness:Infinity},{kFactor:-0.01},{kFactor:'0.3'},{outlet:NaN}]) {
  assert.throws(() => validateSheet({...sheet,...patch}));
}
for (const kFactor of [0, 0.4, 1]) {
  const z = {...sheet, web:30, kFactor};
  const metrics = zSheetMetrics(z);
  const allowance = (4 + 2*kFactor) * Math.PI / 2;
  near(metrics.flatLength, 130 + 2*allowance);
  near(metrics.volume, 100*(130 + 5*Math.PI));
  const {entities} = new DxfParser().parseSync(zSheetDxf(z));
  const outline = entities.find(e => e.layer === 'CUT');
  assert.equal(outline.shape, true);
  near(outline.vertices[2].x, metrics.flatLength);
  near(outline.vertices[2].y, 50);
  const marks = entities.filter(e => e.layer === 'BEND');
  assert.equal(marks.length, 2);
  if (kFactor === 0.4) {
    const ref = require('../../tests/sheet-metal/z90-reference.json');
    near(metrics.volume, ref.volume);
    near(metrics.flatLength, ref.flatLength);
    near(outline.vertices[2].x, ref.flatLength);
    near(outline.vertices[2].y, ref.width);
    assert.equal(ref.bendCenters.length, marks.length);
    ref.bendCenters.forEach((center,i) => {
      near(metrics.bendCenters[i], center);
      near(marks[i].vertices[0].x, center);
      near(marks[i].vertices[1].x, center);
    });
  }
  [60 + allowance/2, 90 + 1.5*allowance].forEach((x,i) => {
    near(marks[i].vertices[0].x,x);
    near(marks[i].vertices[1].x,x);
    near(marks[i].vertices[0].y,0);
    near(marks[i].vertices[1].y,50);
  });
}
assert.throws(() => zSheetDxf({...sheet, web:-1}));
assert.throws(() => validateSheet({...sheet, web:30}));
console.log('PASS Z-profile DXF, bend allowances and K-independent volume');
const doc = createDocument('Sheet');
const body = {id:'sheet', name:'Plate', brep:'CASCADE Topology V3', color:'#ffffff', visible:true, sheetMetal:sheet};
doc.exactModel.bodies.push(body);
const restored = parseDocument(serializeDocument(doc));
assert.equal(restored.schemaVersion, 47);
assert.deepEqual(restored.exactModel.bodies[0].sheetMetal, sheet);
assert.throws(() => validateDocument({...doc, schemaVersion:36}), /37/);
body.tube = defaultTube('bend');
assert.throws(() => validateDocument(doc));
delete body.tube;
delete body.sheetMetal;
assert.equal(validateDocument({...doc,schemaVersion:36}).schemaVersion,47);
console.log('PASS single-bend schema and FreeCAD SheetMetal measurements');
