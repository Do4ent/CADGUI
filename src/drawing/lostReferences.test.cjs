const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {defaultDimensionDefinition} = require('./dimensions/defaults.ts');
const {findLostReferences} = require('./lostReferences.ts');
const {activeDrawingSheet, createDrawingDocument, createTextEntity} = require('./model.ts');

const drawing = createDrawingDocument();
const first = activeDrawingSheet(drawing);
const second = {...first, id: 'secondary-sheet', name: 'Secondary', entities: []};
drawing.sheets.push(second);
const context = {documentName: 'Assembly', documentId: 'assembly', modelItems: []};

function addEntity(sheet, kind, props) {
  const entity = {...createTextEntity(kind, ''), ...props};
  sheet.entities.push(entity);
  return entity;
}

const viewDefinition = {orientation: 'front', scale: 1, sourceDocumentId: 'assembly', paths: [[[0, 0], [9, 0]]]};
const view = addEntity(second, 'geometry', {assemblyView: viewDefinition});
const foreignView = addEntity(first, 'geometry', {
  assemblyView: {...viewDefinition, sourceDocumentId: 'another-assembly'},
});

function addEdge(viewId, endpoints, frozen) {
  return addEntity(second, 'symbol', {
    dimension: {...defaultDimensionDefinition('aligned'), assemblyEdge: {viewId, orientation: 'front', endpoints}, frozen},
    annotation: {type: 'dimension', sourceId: viewId, fields: {mode: 'driven-2d'}},
  });
}

const valid = addEdge(view.id, [[0, 0], [9, 0]]);
const stale = addEdge(view.id, [[0, 0], [6, 0]]);
const wrongSheet = addEdge(foreignView.id, [[0, 0], [9, 0]]);
const missing = addEdge('missing-view', [[0, 0], [9, 0]]);
const frozen = addEdge('missing-view', [[0, 0], [9, 0]], {value: 9, unit: 'mm', points: [[0, 0], [9, 0]]});

const brokenBom = addEntity(second, 'symbol', {bomPosition: {tableId: 'missing-bom', sourceBodyId: 'body'}});
const brokenAnnotation = addEntity(first, 'symbol', {
  annotation: {type: 'flag', fields: {}, sourceId: 'missing-object'},
});
const brokenReference = addEntity(first, 'text', {reference: {kind: 'sheet', targetId: 'missing-sheet'}});
const brokenFieldAndLeader = addEntity(second, 'leader', {
  paragraphs: [{runs: [{text: '', field: {kind: 'model', key: 'name', targetId: 'missing-model-item'}}]}],
  leaders: [{id: 'leader-branch', points: [[0, 0], [1, 1]], shape: 'polyline', arrow: 'closed',
    arrowSize: 1, landing: 0, attachment: {entityId: 'missing-note'}}],
});
const brokenDimension = addEntity(first, 'symbol', {
  dimension: {...defaultDimensionDefinition('aligned'), refs: [{entityId: 'missing-line'}]},
});
const healthyLinks = addEntity(first, 'text', {
  reference: {kind: 'note', targetId: valid.id},
  paragraphs: [{runs: [
    {text: '', field: {kind: 'sheet', key: 'name', targetId: second.id}},
    {text: '', field: {kind: 'model', key: 'name', targetId: 'old-model-item', frozen: 'Snapshot'}},
  ]}],
});
const unrelatedIssue = addEntity(second, 'symbol', {
  x: -100,
  annotation: {type: 'hole', fields: {mode: 'derived'}},
});

const before = structuredClone(drawing);
const issues = findLostReferences(drawing, context);
assert.deepEqual(drawing, before);

function codes(entity) {
  return issues.filter(issue => issue.entityId === entity.id).map(issue => issue.code).sort();
}

assert.deepEqual(codes(foreignView), ['broken-assembly-view-source']);
assert.deepEqual(codes(brokenBom), ['broken-bom-position']);
assert.deepEqual(codes(brokenAnnotation), ['broken-annotation-source']);
assert.deepEqual(codes(brokenReference), ['broken-reference']);
assert.deepEqual(codes(brokenFieldAndLeader), ['broken-field', 'broken-leader']);
assert.deepEqual(codes(brokenDimension), ['dimension-source']);
for (const dimension of [stale, wrongSheet, missing]) {
  assert.deepEqual(codes(dimension), ['broken-assembly-edge-dimension']);
}
for (const entity of [valid, frozen, view, healthyLinks, unrelatedIssue]) {
  assert.deepEqual(codes(entity), []);
}
assert.equal(issues.length, 10);
for (const issue of issues) {
  assert.equal(issue.severity, 'error');
  assert.ok(drawing.sheets.find(sheet => sheet.id === issue.sheetId)
    ?.entities.some(entity => entity.id === issue.entityId));
}

assert.ok(findLostReferences(drawing, context, false).some(issue =>
  issue.code === 'broken-assembly-view-source' && issue.entityId === view.id));
assert.ok(!findLostReferences(drawing).some(issue => issue.code === 'broken-assembly-view-source'));

stale.dimension.assemblyEdge.endpoints = [[0, 0], [9, 0]];
assert.ok(!findLostReferences(drawing, context).some(issue => issue.entityId === stale.id));
console.log('PASS lost references across sheets include live drawing links and unavailable assembly views');
