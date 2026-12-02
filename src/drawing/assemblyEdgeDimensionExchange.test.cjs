const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module,file) => module._compile(ts.transpileModule(
  fs.readFileSync(file,'utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}},
).outputText,file);

const {createDocument,parseDocument,serializeDocument,validateDocument} = require('../documents/documentModel.ts');
const {createTextEntity,activeDrawingSheet} = require('./model.ts');
const {defaultDimensionDefinition} = require('./dimensions/defaults.ts');
const {evaluateDimension} = require('./dimensions/engine.ts');
const {exportDrawingDxf} = require('./exchange/vector.ts');

const native = createDocument('source');
const drawing = native.drawing;
const view = createTextEntity('geometry','');
Object.assign(view,{x:30,y:40,width:20,height:0,rotation:90,
  assemblyView:{orientation:'front',scale:2,sourceDocumentId:'source',paths:[[[0,0],[20,0]]]},
});
const dimension = createTextEntity('symbol','');
dimension.dimension = {...defaultDimensionDefinition('aligned'),
  assemblyEdge:{viewId:view.id,endpoints:[[0,0],[10,0]],orientation:'front'},
};
activeDrawingSheet(drawing).entities.push(view,dimension);
assert.throws(()=>validateDocument({...native,schemaVersion:26}),/схему 27/);
const migrated = parseDocument(serializeDocument(native));
assert.equal(migrated.schemaVersion,27);
const [restoredView,restoredDimension] = activeDrawingSheet(migrated.drawing).entities;
const measurement=evaluateDimension(restoredDimension.dimension,migrated.drawing);
assert.equal(measurement.value,10);
assert.equal(measurement.unit,'mm');
assert.deepEqual(measurement.points.map(point=>point.map(Math.round)),[[30,40],[30,60]]);
const context={documentId:'source',documentName:'test',modelItems:[]};
assert.match(exportDrawingDxf(migrated.drawing,context).text,/\r\n1\r\n10\r\n/);
const reference=restoredDimension.dimension.assemblyEdge;
restoredView.assemblyView.paths=[[[0,0],[0,20]],[[20,0],[0,0]]];
restoredView.height=20;
assert.deepEqual(evaluateDimension(restoredDimension.dimension,migrated.drawing),measurement);
restoredView.assemblyView.paths.push([[0,0],[20,0]]);
assert.throws(()=>evaluateDimension(restoredDimension.dimension,migrated.drawing),/неоднозначно/);
restoredView.assemblyView.paths.pop();
restoredView.assemblyView.orientation='right';
assert.throws(()=>evaluateDimension(restoredDimension.dimension,migrated.drawing),/ориентация/);
restoredView.assemblyView.orientation='front';
const firstSheet=activeDrawingSheet(migrated.drawing);
const secondSheet={...firstSheet,id:'second',entities:[restoredView]};
migrated.drawing.sheets.push(secondSheet);
firstSheet.entities.shift();
assert.throws(()=>evaluateDimension(restoredDimension.dimension,migrated.drawing),/отсутствует/);
firstSheet.entities.unshift(restoredView);
migrated.drawing.sheets.pop();
assert.equal(reference.viewId,restoredView.id);
restoredView.assemblyView.paths=[[[0,0],[15,0]]];
assert.throws(()=>evaluateDimension(restoredDimension.dimension,migrated.drawing));
assert.ok(exportDrawingDxf(migrated.drawing,context).warnings.some(item=>item.startsWith('Dimension could not be evaluated')));
console.log('PASS assembly edge dimension native roundtrip, rotated/scale witnesses and DXF value');
