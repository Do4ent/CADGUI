const fs=require('fs'),ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
const {zSheetSolid,zSheetMetrics}=require('../../src/kernel/sheetZ.ts');
const {zSheetDxf}=require('../../src/kernel/sheetDxf.ts');
const {sheetSolid}=require('../../src/kernel/sheetSolid.ts'), {sheetDxf}=require('../../src/kernel/sheetDxf.ts');
const {defaultSheet,sheetMetrics}=require('../../src/kernel/sheetParameters.ts');
(async()=>{
 fs.mkdirSync(process.argv[2],{recursive:true});
 const occt=await import('occt-wasm'), k=await occt.OcctKernel.init();
 for(const [angle,kFactor] of [[90,.4],[45,.3],[135,.5],[180,.4]]){
  const p={...defaultSheet(),angle,kFactor};
  const shape=sheetSolid(k,p), prefix=require('node:path').join(process.argv[2],String(angle));
  fs.writeFileSync(prefix+'.step',k.exportStep(shape,{unit:'mm',schema:'AP214'}));
  fs.writeFileSync(prefix+'.dxf',sheetDxf(p));
  fs.writeFileSync(prefix+'.json',JSON.stringify({...p,...sheetMetrics(p)}));
 }
 const z={...defaultSheet(),web:30};
 const prefix=require('node:path').join(process.argv[2],'z90');
 fs.writeFileSync(prefix+'.step',k.exportStep(zSheetSolid(k,z),{unit:'mm',schema:'AP214'}));
 fs.writeFileSync(prefix+'.dxf',zSheetDxf(z));
 fs.writeFileSync(prefix+'.json',JSON.stringify({...z,...zSheetMetrics(z)}));
 const {stripSolid,stripMetrics}=require('../../src/kernel/sheetStrip.ts');
 const {stripDxf}=require('../../src/kernel/sheetDxf.ts');
 const strip={width:50,thickness:2,inlet:60,kFactor:0.4,flat:false,bends:[
  {radius:4,angle:90,straight:30},{radius:6,angle:-60,straight:40},{radius:3,angle:45,straight:25},
 ]};
 const mixed=require('node:path').join(process.argv[2],'mixed');
 fs.writeFileSync(mixed+'.step',k.exportStep(stripSolid(k,strip),{unit:'mm',schema:'AP214'}));
 fs.writeFileSync(mixed+'.dxf',stripDxf(strip));
 fs.writeFileSync(mixed+'.json',JSON.stringify({...strip,...stripMetrics(strip)}));
 k[Symbol.dispose]();
})()
