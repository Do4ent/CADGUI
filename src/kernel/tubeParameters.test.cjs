const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {defaultTube, tubeMetrics, validateTube} = require('./tubeParameters');
const {createDocument, validateDocument, serializeDocument, parseDocument} = require('../documents/documentModel');
const bend = defaultTube('bend');
const reducer = defaultTube('reducer');
assert.equal(tubeMetrics(bend).cutLength, 100 + 20 * Math.PI);
assert.equal(tubeMetrics(reducer).volume, Math.PI * 2 * 28 * 60);
for (const patch of [
  {wall: 10}, {wall: 0}, {radius: 10}, {angle: 181}, {angle: 0},
  {angle: NaN}, {inlet: Infinity}, {outlet: '20'}, {kind: 'other'}, {extra: 1},
]) assert.throws(() => validateTube({...bend, ...patch}));
assert.throws(() => validateTube({...reducer, endDiameter: 40}));
assert.throws(() => validateTube({...reducer, endDiameter: 4}));
assert.throws(() => validateTube({...reducer, length: 0.01, diameter: 100000}));
assert.doesNotThrow(() => validateTube({...bend, diameter: 0.03, wall: 0.01}));
assert.doesNotThrow(() => validateTube({...bend, diameter: 0.15, wall: 0.07}));
const doc = createDocument('Tube');
doc.exactModel.bodies.push({id:'tube', name:'Elbow', brep:'CASCADE Topology V3', color:'#ffffff', visible:true, tube:bend});
const restored = parseDocument(serializeDocument(doc));
assert.equal(restored.schemaVersion, 42);
assert.deepEqual(restored.exactModel.bodies[0].tube, bend);
assert.throws(() => validateDocument({...doc, schemaVersion:35}), /36/);
const body = doc.exactModel.bodies[0];
body.tube.wall = 11;
assert.throws(() => validateDocument(doc));
assert.equal(restored.exactModel.bodies[0].tube.wall, 2);
delete body.tube;
const migrated = validateDocument({...doc, schemaVersion:35});
assert.equal(migrated.schemaVersion, 42);
assert.deepEqual(migrated.exactModel.bodies, [body]);
console.log('PASS tube input validation, metrics, schema 36 persistence and lossless schema 35 migration');
