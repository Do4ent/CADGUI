const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module,file) => module._compile(ts.transpileModule(
  fs.readFileSync(file,'utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}},
).outputText,file);

const {createAssemblyBomTable, refreshAssemblyBomTable} = require('./assemblyBomTable.ts');
const {createDrawingDocument, createTextEntity, plainText, validateDrawingDocument} = require('./model.ts');

const document = createDrawingDocument();
const original = structuredClone(document);
const rows = [
  {sourceBodyId:'a',name:'Корпус',quantity:2,available:true,placements:[
    {path:[],quantity:1},{path:['Крышка','Узел'],quantity:1},
  ]},
  {sourceBodyId:'b',name:'Шток',quantity:1,available:false,placements:[
    {path:['Крышка'],quantity:1},
  ]},
];
const snapshot = createAssemblyBomTable(document,rows);
const cellText = cell => cell.map(paragraph => paragraph.runs.map(run => run.text).join('')).join('\n');
assert.equal(snapshot.exceedsSheet,false);
assert.deepEqual(document,original);
assert.deepEqual(snapshot.entity.rows.map(row=>row.map(cellText)),[
  ['Поз.','Деталь','Количество','Размещение'],
  ['1','Корпус','2','Корень сборки × 1\nКрышка / Узел × 1'],
  ['2','Шток\nИсходное тело недоступно','1','Крышка × 1'],
]);
rows[0].quantity = 10;
assert.equal(cellText(snapshot.entity.rows[1][2]),'2');
document.sheets[0].entities.push(snapshot.entity);
assert.deepEqual(validateDrawingDocument(JSON.parse(JSON.stringify(document))),document);
const distinguish = createAssemblyBomTable(document,[rows[0],{...rows[0],sourceBodyId:'same-name'}]);
assert.equal(cellText(distinguish.entity.rows[1][1]),'Корпус\na');
assert.equal(cellText(distinguish.entity.rows[2][1]),'Корпус\nsame-name');
const manyRows = Array.from({length:100},()=>rows[0]);
const tall = createAssemblyBomTable(document,manyRows);
assert.ok(tall.exceedsSheet);
assert.equal(tall.entity.rows.length,101);
const long = createAssemblyBomTable(document,[{...rows[0],name:'Д'.repeat(200)}]);
assert.ok(long.exceedsSheet);
assert.throws(()=>createAssemblyBomTable(document,[]),/нет вхождений/);
console.log('PASS native drawing BOM snapshot, sizing, overflow warning and full row retention');

const table = snapshot.entity;
table.x = 35;
table.y = 22;
table.width = 136;
table.name = 'Ручное имя';
table.overrides = {...table.overrides, color:'#ff0000'};
table.rows[1][1] = [{runs:[{text:'Ручная правка'}]}];
const balloon = createTextEntity('symbol','');
Object.assign(balloon,{annotation:{type:'balloon',fields:{}},bomPosition:{tableId:table.id,sourceBodyId:'a'}});
const sheet = document.sheets[0];
sheet.entities.push(balloon);
const before = structuredClone(document);
const inserted = {...rows[0],sourceBodyId:'new',name:'Новая деталь'};
const refreshed = refreshAssemblyBomTable(document,table.id,[inserted,rows[1],rows[0]]);
assert.deepEqual(document,before);
assert.deepEqual(refreshed.entity.bom.rows.map(row=>row.sourceBodyId),['a','b','new']);
for (const key of ['id','name','x','y','width','rotation','styleId','overrides']) {
  assert.deepEqual(refreshed.entity[key],table[key]);
}
assert.equal(cellText(refreshed.entity.rows[1][1]),'Корпус');
assert.equal(cellText(refreshed.entity.rows[1][2]),'10');

const removed = refreshAssemblyBomTable(document,table.id,[rows[1]]);
sheet.entities[0] = removed.entity;
assert.equal(plainText(balloon,validateDrawingDocument(document)), '?');
const empty = refreshAssemblyBomTable(document,table.id,[]);
assert.equal(empty.entity.rows.length,1);
sheet.entities[0] = empty.entity;
assert.deepEqual(validateDrawingDocument(document).sheets[0].entities[0].bom.rows,[]);
sheet.entities[0] = {...table, rotation:90, x:0};
assert.equal(refreshAssemblyBomTable(document,table.id,rows).exceedsSheet,true);
sheet.entities[0] = {...table, width:7};
assert.equal(refreshAssemblyBomTable(document,table.id,rows).exceedsSheet,true);
const columns={count:2,gap:80,dynamic:false};
sheet.entities[0] = {...table,columns};
const withColumns=refreshAssemblyBomTable(document,table.id,rows);
assert.deepEqual(withColumns.entity.columns,columns);
assert.ok(Number.isFinite(withColumns.entity.height));
sheet.entities[0] = {...table, locked:true};
assert.throws(()=>refreshAssemblyBomTable(document,table.id,rows),/незаблокированную/);
assert.throws(()=>refreshAssemblyBomTable(document,'not-on-sheet',rows),/текущем листе/);
console.log('PASS drawing BOM refresh retains table identity, rebuilds position cells, and validates empty snapshots');
