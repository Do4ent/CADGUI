const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(
 fs.readFileSync(file,'utf8'),
 {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}},
).outputText,file);

const {createAssemblyBomTable}=require('./assemblyBomTable.ts');
const {countVisibleBomPositions,createAssemblyBomBalloon,relinkAssemblyBomBalloon}=require('./assemblyBomBalloon.ts');
const {createDrawingDocument,plainText,resolveDrawingBomRow,validateDrawingDocument}=require('./model.ts');
const {diagnoseDrawing}=require('./diagnostics.ts');
const {createDocument,validateDocument}=require('../documents/documentModel.ts');

const drawing=createDrawingDocument();
const snapshot=createAssemblyBomTable(drawing,[
 {sourceBodyId:'a',name:'Вал',quantity:1,available:true,placements:[{path:[],quantity:1}]},
 {sourceBodyId:'b',name:'Фланец',quantity:2,available:true,placements:[{path:[],quantity:2}]},
]).entity;
drawing.sheets[0].entities.push(snapshot);
const reference={tableId:snapshot.id,sourceBodyId:'b'};
const balloon=createAssemblyBomBalloon(drawing,reference,[297,210]);
drawing.sheets[0].entities.push(balloon);
assert.equal(plainText(balloon,drawing),'2');
assert.ok(balloon.x>=0&&balloon.x+balloon.width<=297&&balloon.y>=0&&balloon.y+balloon.height<=210);
assert.deepEqual(balloon.leaders[0].points[0],[297,210]);
assert.throws(()=>createAssemblyBomBalloon(drawing,reference,[Infinity,0]),/точку/);
assert.throws(()=>createAssemblyBomBalloon(drawing,{...reference,sourceBodyId:'lost'},[50,50]),/недоступна/);
const native={...createDocument('bom','Assembly'),drawing};
assert.equal(validateDocument(native).schemaVersion,28);
assert.throws(()=>validateDocument({...native,schemaVersion:22}),/схему 23/);
assert.equal(validateDocument({...native,drawing:createDrawingDocument(),schemaVersion:22}).schemaVersion,28);
assert.deepEqual(validateDrawingDocument(JSON.parse(JSON.stringify(drawing))),drawing);

const corrupt=structuredClone(drawing);
corrupt.sheets[0].entities[0].rows[2][0][0].runs[0].text='88';
assert.throws(()=>validateDrawingDocument(corrupt),/read-only/);
const duplicate=structuredClone(drawing);
duplicate.sheets[0].entities[0].bom.rows[1].sourceBodyId='a';
assert.throws(()=>validateDrawingDocument(duplicate),/duplicate/i);

const other=structuredClone(drawing);
other.sheets.push({...other.sheets[0],id:'other',entities:[other.sheets[0].entities.shift()]});
assert.equal(plainText(balloon,other),'?');
assert.ok(diagnoseDrawing(other).some(item=>item.code==='broken-bom-position'));
assert.equal(plainText(balloon,drawing),'2');
const newReference={tableId:snapshot.id,sourceBodyId:'a'};
assert.equal(relinkAssemblyBomBalloon(drawing,balloon.id,reference),drawing);
assert.throws(()=>relinkAssemblyBomBalloon(drawing,balloon.id,{...reference,sourceBodyId:'lost'}));
assert.throws(()=>relinkAssemblyBomBalloon(other,balloon.id,reference));
assert.throws(()=>relinkAssemblyBomBalloon(other,balloon.id,reference,'other'));
const locked=structuredClone(drawing);
locked.sheets[0].entities[1].locked=true;
assert.throws(()=>relinkAssemblyBomBalloon(locked,balloon.id,newReference));

const twoSheets={...drawing,activeSheetId:'other',sheets:[
 drawing.sheets[0],{...drawing.sheets[0],id:'other',entities:[]},
]};
assert.throws(()=>relinkAssemblyBomBalloon(twoSheets,balloon.id,newReference));
assert.equal(relinkAssemblyBomBalloon(twoSheets,balloon.id,reference,drawing.activeSheetId),twoSheets);
const result=relinkAssemblyBomBalloon(twoSheets,balloon.id,newReference,drawing.activeSheetId);
const repaired=result.sheets[0].entities.find(entity=>entity.id===balloon.id);
assert.deepEqual(repaired,{...balloon,bomPosition:newReference});
assert.equal(plainText(repaired,result),'1');
assert.equal(result.activeSheetId,drawing.activeSheetId);
assert.equal(twoSheets.activeSheetId,'other');
assert.equal(plainText(balloon,twoSheets),'2');
assert.deepEqual(validateDrawingDocument(JSON.parse(JSON.stringify(result))),result);
const secondTable={...structuredClone(snapshot),id:'other-table',locked:true};
const sourceSheet={...drawing.sheets[0],entities:[secondTable,snapshot,balloon]};
assert.deepEqual(resolveDrawingBomRow(sourceSheet,reference),{table:snapshot,rowIndex:2,position:'2'});
assert.deepEqual(resolveDrawingBomRow(sourceSheet,{...reference,tableId:secondTable.id}),
 {table:secondTable,rowIndex:2,position:'2'});
assert.equal(resolveDrawingBomRow(sourceSheet,{...reference,sourceBodyId:'unknown'}),undefined);
assert.equal(resolveDrawingBomRow(other.sheets[0],reference),undefined);
const coverage=structuredClone(drawing);
const coverageSheet=coverage.sheets[0];
const coverageMarker=(id,options={})=>({...structuredClone(balloon),id,...options});
const otherTable={...structuredClone(snapshot),id:'other-table'};
coverageSheet.entities.push(otherTable,
 coverageMarker('locked-visible',{locked:true}),
 coverageMarker('hidden',{overrides:{...balloon.overrides,visible:false}}),
 coverageMarker('orphan',{bomPosition:{...reference,sourceBodyId:'missing'}}),
 coverageMarker('other-marker',{bomPosition:{...reference,tableId:otherTable.id}}),
);
coverage.sheets.push({...coverageSheet,id:'second-sheet',entities:[coverageMarker('off-sheet')]});
assert.deepEqual([...countVisibleBomPositions(coverage,coverageSheet,snapshot.id)],[['a',0],['b',2]]);
assert.deepEqual([...countVisibleBomPositions(coverage,coverageSheet,otherTable.id)],[['a',0],['b',1]]);
assert.deepEqual([...countVisibleBomPositions(coverage,coverage.sheets[1],snapshot.id)],[]);
console.log('PASS native BOM position validation, sheet scope, geometry and broken-link diagnostics');
