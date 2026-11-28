const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

require.extensions['.ts'] = (module,file) => module._compile(ts.transpileModule(
  fs.readFileSync(file,'utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}},
).outputText,file);

const {activeDrawingSheet,createDrawingDocument,createTextEntity,plainText} = require('./model.ts');
const {createAssemblyBomTable} = require('./assemblyBomTable.ts');
const {exportDrawingDxf,parseDrawingDxf} = require('./exchange/vector.ts');

const drawing = createDrawingDocument();
const sheet = activeDrawingSheet(drawing);
const rows = ['origin','detail'].map(sourceBodyId => ({
  sourceBodyId,name:sourceBodyId,available:true,quantity:1,placements:[{path:[],quantity:1}],
}));
const {entity:table} = createAssemblyBomTable(drawing,rows);
const position = createTextEntity('symbol','');
Object.assign(position,{
  x:135,
  y:135,
  bomPosition:{tableId:table.id,sourceBodyId:'detail'},
  annotation:{type:'balloon',number:'99',fields:{}},
});
sheet.entities.push(table,position);

const context = {documentName:'',documentId:'dxf',modelItems:[]};
function exportedLabel() {
  const {text} = exportDrawingDxf(drawing,context);
  const {document} = parseDrawingDxf(text);
  const entity = activeDrawingSheet(document).entities.find(item => item.x === position.x && item.y === position.y);
  assert.ok(entity,'expected exported balloon label at its insertion point');
  return plainText(entity);
}
assert.equal(plainText(position,drawing), '2');
assert.equal(exportedLabel(), '2');

sheet.entities.shift();
assert.equal(plainText(position,drawing), '?');
assert.equal(exportedLabel(), '?');
sheet.entities.unshift(table);
assert.equal(exportedLabel(), '2');

console.log('PASS linked BOM position DXF exports derived and broken labels');
