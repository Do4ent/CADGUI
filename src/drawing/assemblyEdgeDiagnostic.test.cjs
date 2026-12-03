const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module,file) => module._compile(ts.transpileModule(
  fs.readFileSync(file,'utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}},
).outputText,file);

const {diagnoseDrawing} = require('./diagnostics.ts');
const {defaultDimensionDefinition} = require('./dimensions/defaults.ts');
const {relinkAssemblyEdgeDimension} = require('./dimensions/operations.ts');
const {createDrawingDocument,createTextEntity,activeDrawingSheet} = require('./model.ts');

const drawing = createDrawingDocument();
const inactive = {...structuredClone(activeDrawingSheet(drawing)),id:'secondary-sheet',name:'Secondary'};
drawing.sheets.push(inactive);
const view = createTextEntity('geometry','');
Object.assign(view,{width:9,height:0,assemblyView:{
  orientation:'front',scale:1,sourceDocumentId:'model',paths:[[[0,0],[9,0]]],
}});
const oldRef = {viewId:view.id,endpoints:[[0,0],[6,0]],orientation:'front'};
const marker = createTextEntity('symbol','');
marker.dimension={...defaultDimensionDefinition('aligned'),assemblyEdge:oldRef};
marker.annotation={type:'dimension',sourceId:view.id,fields:{mode:'driven-2d'}};
inactive.entities.push(view,marker);

function faults(doc) {
  return diagnoseDrawing(doc).filter(item=>item.code==='broken-assembly-edge-dimension');
}
const broken = faults(drawing);
assert.equal(broken.length,1);
assert.equal(broken[0].severity,'error');
assert.equal(broken[0].sheetId,inactive.id);
assert.equal(broken[0].entityId,marker.id);
assert.notEqual(drawing.activeSheetId,inactive.id);
assert.throws(()=>relinkAssemblyEdgeDimension(drawing,marker.id,
  {...oldRef,endpoints:[[0,0],[9,0]]}));

const repaired = relinkAssemblyEdgeDimension({...drawing,activeSheetId:inactive.id},marker.id,
  {...oldRef,endpoints:[[0,0],[9,0]]}).document;
assert.deepEqual(faults({...repaired,activeSheetId:drawing.activeSheetId}),[]);
assert.equal(faults(drawing).length,1);
inactive.entities.shift();
assert.equal(faults(drawing)[0].entityId,marker.id);
console.log('PASS assembly edge diagnostics identify the owning sheet and clear after repair');
