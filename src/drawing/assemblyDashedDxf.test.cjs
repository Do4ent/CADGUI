const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module,file) => module._compile(ts.transpileModule(
  fs.readFileSync(file,'utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}},
).outputText,file);

const {createDrawingDocument, createTextEntity, activeDrawingSheet} = require('./model.ts');
const {exportDrawingDxf} = require('./exchange/vector.ts');
const drawing = createDrawingDocument();
const sheet = activeDrawingSheet(drawing);
const view = createTextEntity('geometry','');
Object.assign(view,{x:15,y:20,width:10,height:8,assemblyView:{
  orientation:'front',scale:1,sourceDocumentId:'source',
  paths:[[[0,0],[10,0]]],hiddenPaths:[[[0,8],[10,8]]],
}});
sheet.entities.push(view);
const context = {documentId:'test',documentName:'test',modelItems:[]};
function records() {
  const lines = exportDrawingDxf(drawing,context).text.trimEnd().split('\r\n');
  const records = [];
  let record;
  for(let i=0;i<lines.length;i+=2) {
    const code = Number(lines[i]);
    if(code===0){record={tag:lines[i+1],pairs:[]};records.push(record);}
    else record.pairs.push([code,lines[i+1]]);
  }
  return records;
}
const output = records();
const style = output.find(record=>record.tag==='LTYPE');
assert.ok(style);
assert.ok(style.pairs.some(([code,value])=>code===2&&value==='BENDCORE_HIDDEN'));
assert.deepEqual(style.pairs.filter(([code])=>code===49).map(([,value])=>Number(value)),[2,-1]);

const [solid,hidden] = output.filter(record=>record.tag==='LINE');
assert.ok(solid && hidden);
assert.ok(!solid.pairs.some(([code])=>code===6));
assert.ok(hidden.pairs.some(([code,value])=>code===6&&value==='BENDCORE_HIDDEN'));
assert.equal(Number(new Map(solid.pairs).get(20)),sheet.height-20);
assert.equal(Number(new Map(hidden.pairs).get(20)),sheet.height-28);
view.assemblyView.hiddenPaths=[];
assert.ok(!records().some(record=>record.tag==='LTYPE'));
view.assemblyView.hiddenPaths=[[[0,8],[10,8]]];
view.overrides={...view.overrides,printable:false};
assert.ok(!records().some(record=>record.tag==='LTYPE'||record.tag==='LINE'));
console.log('PASS hidden assembly DXF registers a dashed linetype only for printable hidden paths');
