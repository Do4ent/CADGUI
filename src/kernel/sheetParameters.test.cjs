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
const {sheetDxf} = require('./sheetDxf');
const DxfParser = require('dxf-parser');
const sheet = defaultSheet();
for (const ref of require('../../tests/sheet-metal/reference.json')) {
  const params = {...sheet, angle:ref.angle, kFactor:ref.kFactor};
  const {volume, flatLength, bendCenter} = sheetMetrics(params);
  const {entities} = new DxfParser().parseSync(sheetDxf(params));
  const outline = entities.find(e => e.layer === 'CUT');
  const bend = entities.find(e => e.layer === 'BEND');
  const near = (a,b) => assert.ok(Math.abs(a-b)<1e-6, `${a} vs ${b}`);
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
const doc = createDocument('Sheet');
const body = {id:'sheet', name:'Plate', brep:'CASCADE Topology V3', color:'#ffffff', visible:true, sheetMetal:sheet};
doc.exactModel.bodies.push(body);
const restored = parseDocument(serializeDocument(doc));
assert.equal(restored.schemaVersion, 40);
assert.deepEqual(restored.exactModel.bodies[0].sheetMetal, sheet);
assert.throws(() => validateDocument({...doc, schemaVersion:36}), /37/);
body.tube = defaultTube('bend');
assert.throws(() => validateDocument(doc));
delete body.tube;
delete body.sheetMetal;
assert.equal(validateDocument({...doc,schemaVersion:36}).schemaVersion,40);
console.log('PASS single-bend schema and FreeCAD SheetMetal measurements');
