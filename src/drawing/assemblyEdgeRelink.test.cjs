const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module,file) => module._compile(ts.transpileModule(
  fs.readFileSync(file,'utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}},
).outputText,file);

const {createDrawingDocument,createTextEntity,activeDrawingSheet,validateDrawingDocument} = require('./model.ts');
const {defaultDimensionDefinition} = require('./dimensions/defaults.ts');
const {evaluateDimension} = require('./dimensions/engine.ts');
const {relinkAssemblyEdgeDimension} = require('./dimensions/operations.ts');

const drawing = createDrawingDocument();
const sheet = activeDrawingSheet(drawing);
const view = createTextEntity('geometry','');
Object.assign(view,{x:20,y:25,width:20,height:0,assemblyView:{
  orientation:'top',scale:2,sourceDocumentId:'model',paths:[[[0,0],[20,0]]],
}});
const oldRef = {viewId:'removed-view',endpoints:[[0,0],[3,0]],orientation:'front'};
const newRef = {viewId:view.id,endpoints:[[0,0],[10,0]],orientation:'top'};
const marker = createTextEntity('symbol','');
const aligned=defaultDimensionDefinition('aligned');
marker.dimension={...aligned,assemblyEdge:oldRef,offset:-12,
  style:{...aligned.style,color:'#226688',textHeight:4.2},format:{...aligned.format,prefix:'L='}};
marker.annotation={type:'dimension',sourceId:oldRef.viewId,fields:{mode:'driven-2d'}};
sheet.entities.push(view,marker);

const snapshot=structuredClone(drawing);
assert.throws(()=>evaluateDimension(marker.dimension,drawing));
const relinked=relinkAssemblyEdgeDimension(drawing,marker.id,newRef);
assert.deepEqual(drawing,snapshot);
assert.deepEqual(relinked.ids,[marker.id]);
const fixed=activeDrawingSheet(validateDrawingDocument(relinked.document)).entities[1];
assert.equal(fixed.id,marker.id);
assert.equal(fixed.annotation.sourceId,view.id);
assert.deepEqual(fixed.dimension.assemblyEdge,newRef);
assert.deepEqual(fixed.dimension.style,marker.dimension.style);
assert.deepEqual(fixed.dimension.format,marker.dimension.format);
assert.equal(fixed.dimension.offset,-12);
assert.equal(evaluateDimension(fixed.dimension,relinked.document).value,10);
const reversed={...newRef,endpoints:[[10,0],[0,0]]};
assert.equal(relinkAssemblyEdgeDimension(relinked.document,marker.id,reversed).document,relinked.document);
view.overrides.visible=false;
assert.throws(()=>relinkAssemblyEdgeDimension(drawing,marker.id,newRef),/видимое ребро/);
delete view.overrides.visible;
assert.throws(()=>relinkAssemblyEdgeDimension(drawing,marker.id,{...newRef,endpoints:[[0,0],[9,0]]}));
assert.throws(()=>relinkAssemblyEdgeDimension(drawing,view.id,newRef));
marker.locked=true;
assert.throws(()=>relinkAssemblyEdgeDimension(drawing,marker.id,newRef));
marker.locked=false;
marker.dimension.frozen={value:3,unit:'mm',points:[[0,0],[3,0]]};
assert.throws(()=>relinkAssemblyEdgeDimension(drawing,marker.id,newRef));
delete marker.dimension.frozen;
const second={...structuredClone(sheet),id:'sheet-other',entities:[view]};
sheet.entities.shift();
drawing.sheets.push(second);
assert.throws(()=>relinkAssemblyEdgeDimension(drawing,marker.id,newRef));
drawing.activeSheetId=second.id;
assert.throws(()=>relinkAssemblyEdgeDimension(drawing,marker.id,newRef));
console.log('PASS relinking keeps identity/style/offset, rejects locked, frozen, stale and cross-sheet cases');
