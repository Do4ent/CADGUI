const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const DxfParser = require('dxf-parser');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {parseDrawingDxf, exportDrawingDxf, preflightDrawingDxf} = require('./vector');
const {activeDrawingSheet, createTextEntity, plainText, textParagraphs} = require('../model');
const {createAssemblyBomTable} = require('../assemblyBomTable');
const {evaluateDimension} = require('../dimensions/engine');
const fixture = fs.readFileSync(path.join(__dirname, '../../../tests/fixtures/dxf/planar.dxf'), 'utf8');
const context = {documentName: 'Exchange', documentId: 'native', modelItems: []};
const original = parseDrawingDxf(fixture).document;
const snapshot = JSON.stringify(original);
const {text} = exportDrawingDxf(original, context, 'editable');
assert.equal(JSON.stringify(original), snapshot);
const independent = new DxfParser().parseSync(text);
const [circle, arc, first, second] = independent.entities;
assert.equal(circle.radius, 10);
assert.equal(circle.center.y, 160);
assert.equal(arc.radius, 20);
assert.ok(Math.abs(arc.startAngle - 330 * Math.PI / 180) < 1e-10);
assert.ok(Math.abs(arc.endAngle - Math.PI / 3) < 1e-10);
for (const dim of [first, second]) {
  assert.equal(dim.type, 'DIMENSION');
  assert.equal(dim.actualMeasurement, 50);
  assert.ok(independent.blocks[dim.block].entities.length > 3);
}
const tableRecord = text.split('0\r\nACAD_TABLE\r\n')[1].split('0\r\nENDSEC')[0];
assert.deepEqual(tableRecord.match(/^91\r\n.*$/gm), ['91\r\n2']);
assert.equal(independent.blocks['*T3'].entities.length, 20);

for (const document of [original, parseDrawingDxf(text).document]) {
  const items = activeDrawingSheet(document).entities;
  assert.equal(items.length, 5);
  for (const entity of items.slice(2, 4)) {
    assert.ok(Math.abs(evaluateDimension(entity.dimension, document).value - 50) < 1e-8);
  }
  assert.equal(plainText(items[4], document), 'Деталь\tКол.\nОсь\t2');
}

const sheet = activeDrawingSheet(original);
const grid = sheet.entities.at(-1);
grid.rows[1][0] = textParagraphs('Ø25\n\\P');
const round = exportDrawingDxf(original, context, 'editable');
assert.equal(plainText(activeDrawingSheet(parseDrawingDxf(round.text).document).entities.at(-1)), 'Деталь\tКол.\nØ25\n\\P\t2');
for (const key of ['width', 'height']) {
  const size = grid[key];
  grid[key] = 0;
  const fallback = exportDrawingDxf(original, context, 'editable');
  assert.ok(!fallback.text.includes('ACAD_TABLE'));
  assert.ok(fallback.warnings.some(w => w.includes('Tables become')));
  const items = activeDrawingSheet(parseDrawingDxf(fallback.text).document).entities;
  assert.ok(items.some(e => e.kind === 'text' && plainText(e) === 'Деталь'));
  grid[key] = size;
}
grid.rotation = 15;
const flat = exportDrawingDxf(original, context, 'editable');
assert.ok(!flat.text.includes('ACAD_TABLE'));
assert.ok(flat.warnings.some(w => w.includes('Tables become')));

const {entity: bom} = createAssemblyBomTable(original, [
  {sourceBodyId: 'shaft', name: 'Ось', available: true, quantity: 1, placements: [{path: [], quantity: 1}]},
]);
const balloon = createTextEntity('symbol');
balloon.bomPosition = {tableId: bom.id, sourceBodyId: 'shaft'};
balloon.annotation = {type: 'balloon', number: '1', fields: {}};
sheet.entities = [bom, balloon];
const before = JSON.stringify(original);
const bomExport = exportDrawingDxf(original, context, 'editable');
assert.ok(!bomExport.text.includes('ACAD_TABLE'));
assert.ok(bomExport.warnings.some(w => w.includes('BOM')));
const bomLoss = preflightDrawingDxf(original, context, 'editable');
assert.match(bomLoss.degraded.find(issue => issue.entityId === bom.id).reasons.join(' '), /Спецификация/);
assert.match(bomLoss.degraded.find(issue => issue.entityId === balloon.id).reasons.join(' '), /Связь со спецификацией/);
const imported = parseDrawingDxf(fixture, original);
assert.equal(JSON.stringify(original), before);
assert.equal(imported.document.sheets.length, 2);
assert.deepEqual(imported.document.sheets[0], sheet);
assert.equal(plainText(balloon, imported.document), '1');
assert.ok(!activeDrawingSheet(imported.document).entities.some(e => e.bom || e.bomPosition));
assert.throws(() => parseDrawingDxf('0\nSECTION\n2\nENTITIES\n0\nSOLID\n0\nENDSEC\n0\nEOF\n', original), /SOLID/);
assert.equal(JSON.stringify(original), before);
console.log('PASS external DXF curves, dimensions, editable cells, block graphics, BOM and import isolation');

const preflightDoc = parseDrawingDxf(fixture).document;
const active = activeDrawingSheet(preflightDoc);
const [exactCircle, exactArc, exactDimension, , editableGrid] = active.entities;
assert.match(preflightDrawingDxf(preflightDoc, context, 'editable').degraded
  .find(issue => issue.entityId === editableGrid.id).reasons.join(' '), /форматирования/);
editableGrid.overrides.height = 3;
const cleanNote = createTextEntity('text', 'Plain');
const hiddenNote = createTextEntity('text', 'Hidden');
hiddenNote.overrides.visible = false;
const nonPrintable = createTextEntity('text', 'Non-printable');
nonPrintable.overrides.printable = false;
const omittedEllipse = createTextEntity('geometry');
omittedEllipse.geometry = {type: 'ellipse'};
const ellipseWithLeader = createTextEntity('geometry');
ellipseWithLeader.geometry = {type: 'ellipse'};
ellipseWithLeader.leaders = [{id: 'branch', points: [[2, 2], [4, 4]], shape: 'polyline', arrow: 'none', arrowSize: 0, landing: 0}];
const emptyLine = createTextEntity('geometry');
emptyLine.geometry = {type: 'line', points: [[2, 2]]};
const emptyGrid = createTextEntity('table');
emptyGrid.rows = [[]];
const richNote = createTextEntity('text', 'Rich');
richNote.overrides.underline = true;
const linkedGrid = createTextEntity('table');
linkedGrid.rows = [[[{runs: [{text: '', field: {kind: 'document', key: 'name'}, script: 'super'}]}]]];
const missingDimension = structuredClone(active.entities[2]);
missingDimension.id = 'missing-dimension';
missingDimension.dimension.refs[0] = {entityId: 'missing-source'};
const inactiveNote = createTextEntity('text', 'Inactive');
preflightDoc.sheets.push({...active, id: 'inactive', entities: [inactiveNote]});
active.entities.push(cleanNote, hiddenNote, nonPrintable, omittedEllipse, ellipseWithLeader, emptyLine, emptyGrid, richNote, linkedGrid, missingDimension);
const preflightBefore = JSON.stringify(preflightDoc);
const editableBefore = exportDrawingDxf(preflightDoc, context, 'editable');
const compatibleBefore = exportDrawingDxf(preflightDoc, context, 'compatible');
const editableLoss = preflightDrawingDxf(preflightDoc, context, 'editable');
const compatibleLoss = preflightDrawingDxf(preflightDoc, context);
for (const result of [editableLoss, compatibleLoss]) {
  assert.deepEqual(result.omitted.map(issue => issue.entityId),
    [hiddenNote, nonPrintable, omittedEllipse, emptyLine, emptyGrid, inactiveNote].map(entity => entity.id));
  assert.equal(result.omitted.at(-1).sheetId, 'inactive');
  assert.equal(result.degraded.some(issue => issue.entityId === cleanNote.id), false);
  assert.match(result.degraded.find(issue => issue.entityId === ellipseWithLeader.id).reasons.join(' '), /эллипс.*выноска/i);
  assert.match(result.degraded.find(issue => issue.entityId === richNote.id).reasons.join(' '), /форматирования/);
  assert.match(result.degraded.find(issue => issue.entityId === linkedGrid.id).reasons.join(' '), /Связанные поля/);
  assert.match(result.degraded.find(issue => issue.entityId === missingDimension.id).reasons.join(' '), /не вычисляется/);
  for (const {reasons} of [...result.omitted, ...result.degraded]) {
    assert.ok(reasons.length > 0);
    assert.ok(reasons.every(reason => /[А-Яа-яЁё]/.test(reason)));
  }
}
for (const entity of [exactCircle, exactArc, exactDimension, editableGrid]) {
  const editableIssue = editableLoss.degraded.find(issue => issue.entityId === entity.id);
  assert.equal(editableIssue, undefined);
  assert.equal(compatibleLoss.degraded.some(issue => issue.entityId === entity.id), true);
}
assert.equal(JSON.stringify(preflightDoc), preflightBefore);
assert.deepEqual(exportDrawingDxf(preflightDoc, context, 'editable'), editableBefore);
assert.deepEqual(exportDrawingDxf(preflightDoc, context, 'compatible'), compatibleBefore);

exactArc.geometry.endAngle = exactArc.geometry.startAngle;
assert.match(preflightDrawingDxf(preflightDoc, context, 'editable').omitted.find(issue => issue.entityId === exactArc.id).reasons.join(' '), /дуга/);
assert.ok(!exportDrawingDxf(preflightDoc, context, 'editable').text.includes('\r\nARC\r\n'));
editableGrid.rotation = 15;
assert.match(preflightDrawingDxf(preflightDoc, context, 'editable').degraded.find(issue => issue.entityId === editableGrid.id).reasons.join(' '), /Структура ячеек/);
console.log('PASS DXF mode-specific preflight, exact export branches, per-entity reasons and source isolation');
