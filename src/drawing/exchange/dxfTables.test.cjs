const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const ts = require('typescript');
const DxfParser = require('dxf-parser');
const {Cell, CellAlignment, DxfWriter, point3d} = require('@tarikjabiri/dxf');

require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText, file);

const {readTable} = require('./dxfTables.ts');
const {decodeDxfText} = require('./vector.ts');
const {createDrawingDocument, validateDrawingDocument} = require('../model.ts');

function writerTable(texts = ['Part', '', 'A\\PB', 'Ø'], options = {}) {
  const writer = new DxfWriter();
  const cell = texts.map(cellText => new Cell({
    cellText, cellTextHeight: 2.5, cellAlignment: CellAlignment.TopLeft, ...options,
  }));
  writer.addTable('*T1', point3d(15, 35, 0), 2, 2, [10, 20], [30, 40], {
    cell, horizontalDirectionVector: point3d(0, 1, 0),
  });
  const source = writer.stringify();
  const lines = source.split(/\r?\n/);
  const start = lines.findIndex((value, index) => index % 2 === 0 && value === '0' && lines[index + 1] === 'ACAD_TABLE');
  const record = [];
  for (let index = start; index < lines.length - 1; index += 2) {
    const code = Number(lines[index]);
    if (index !== start && code === 0) break;
    record.push({code, value: lines[index + 1]});
  }
  return {source, record};
}

const read = (record, warnings = new Set()) => readTable(record, 210, warnings, decodeDxfText);
const cellText = entity => entity.rows.map(row => row.map(cell => cell.map(p => p.runs[0].text).join('\n')));

test('imports a DXF Writer table as editable native paragraphs', () => {
  const {source, record} = writerTable();
  assert.ok(new DxfParser().parseSync(source));
  const warnings = new Set();
  const entity = read(record, warnings);
  assert.equal(entity.kind, 'table');
  assert.equal(entity.bom, undefined);
  assert.deepEqual([entity.x, entity.y, entity.width, entity.height, entity.rotation], [15, 175, 70, 30, -90]);
  assert.deepEqual(cellText(entity), [['Part', ''], ['A\nB', 'Ø']]);
  assert.equal(entity.rows[0][0][0].runs[0].format.height, 2.5);
  assert.ok([...warnings].some(message => message.includes('uniform grid')));
  assert.ok([...warnings].some(message => message.includes('Original table styles')));
  const document = createDrawingDocument();
  document.sheets[0].entities.push(entity);
  assert.doesNotThrow(() => validateDrawingDocument(document));
});

test('accepts legacy chunks and prioritizes stored display text', () => {
  const {record} = writerTable();
  const firstText = record.findIndex(group => group.code === 1);
  record[firstText].value = 'raw value';
  assert.equal(cellText(read(record))[0][0], 'Part');
  const legacy = record.filter(group => ![301, 302, 304].includes(group.code));
  legacy.splice(firstText - 1, 0, {code: 2, value: 'prefix '}, {code: 3, value: 'middle '});
  assert.equal(cellText(read(legacy))[0][0], 'prefix middle raw value');
});

test('rejects invalid counts, geometry, cell content and unsupported cell kinds', () => {
  const mutations = [
    record => {record.find(group => group.code === 91).value = '3';},
    record => {record.find(group => group.code === 92).value = '1001';},
    record => {record.find(group => group.code === 141).value = '0';},
    record => {record.find(group => group.code === 142).value = 'Infinity';},
    record => {record.find(group => group.code === 10).value = '';},
    record => {record.find(group => group.code === 30).value = '1';},
    record => {record.find(group => group.code === 302).value = '\\U+0001';},
    record => {record.splice(record.findIndex(group => group.code === 171) + 1, 0, {code: 171, value: '1'});},
  ];
  for (const mutate of mutations) {
    const {record} = writerTable();
    mutate(record);
    assert.equal(read(record), undefined);
  }
  for (const options of [{cellType: 2}, {cellMerged: true}]) {
    const {record} = writerTable(undefined, options);
    const warnings = new Set();
    assert.equal(read(record, warnings), undefined);
    assert.ok([...warnings].some(message => message.includes('merges, blocks or linked fields')));
  }
});
