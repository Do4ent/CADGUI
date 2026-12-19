const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const DxfParser = require('dxf-parser');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {parseDrawingDxf, exportDrawingDxf} = require('./vector');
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
const imported = parseDrawingDxf(fixture, original);
assert.equal(JSON.stringify(original), before);
assert.equal(imported.document.sheets.length, 2);
assert.deepEqual(imported.document.sheets[0], sheet);
assert.equal(plainText(balloon, imported.document), '1');
assert.ok(!activeDrawingSheet(imported.document).entities.some(e => e.bom || e.bomPosition));
assert.throws(() => parseDrawingDxf('0\nSECTION\n2\nENTITIES\n0\nSOLID\n0\nENDSEC\n0\nEOF\n', original), /SOLID/);
assert.equal(JSON.stringify(original), before);
console.log('PASS external DXF curves, dimensions, editable cells, block graphics, BOM and import isolation');
