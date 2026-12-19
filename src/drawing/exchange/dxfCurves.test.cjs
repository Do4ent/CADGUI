const assert=require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const ts=require('typescript');
const {DxfWriter,point3d}=require('@tarikjabiri/dxf');
const DxfParser=require('dxf-parser');

require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
}).outputText,file);
const {readCurve,writeCurve}=require('./dxfCurves.ts');
const {createDrawingDocument,createTextEntity,validateDrawingDocument}=require('../model.ts');

const height=210;
const read=(record,warnings=new Set())=>readCurve(record,height,warnings,value=>value);
const parseRecords=source=>{
 const lines=source.trim().split(/\r?\n/);
 const markers=[];
 for(let i=0;i<lines.length;i+=2){
  if(Number(lines[i])===0&&['ARC','CIRCLE'].includes(lines[i+1]))markers.push(i);
 }
 return markers.map(index=>{
  const record=[{code:0,value:lines[index+1]}];
  for(let i=index+2;Number(lines[i])!==0;i+=2)record.push({code:Number(lines[i]),value:lines[i+1]});
  return record;
 });
};
function write(entity,doc=createDrawingDocument()){
 const pairs=[],warnings=new Set();
 const handled=writeCurve(entity,height,(code,value)=>pairs.push(code,value),doc,warnings);
 const source=[0,'SECTION',2,'ENTITIES',...pairs,0,'ENDSEC',0,'EOF'].join('\n');
 return {handled,warnings:[...warnings],source};
}
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-10,`Expected ${expected}, received ${actual}`);
const degrees=angle=>angle*180/Math.PI;

test('reads independent writer circles and counterclockwise arcs including wrapped sweeps',()=>{
 const writer=new DxfWriter();
 writer.addCircle(point3d(-12,30,0),4.25);
 writer.addArc(point3d(15,35,0),9,350,10);
 writer.addArc(point3d(15,35,0),9,20,280);
 const entities=parseRecords(writer.stringify()).map(record=>read(record));
 const doc=createDrawingDocument();
 doc.sheets[0].entities=entities;
 validateDrawingDocument(doc);
 const [circle,arc,major]=entities;
 assert.deepEqual([circle.x,circle.y,circle.width,circle.height],[-16.25,175.75,8.5,8.5]);
 assert.deepEqual(circle.geometry,{type:'ellipse'});
 assert.deepEqual([arc.x,arc.y],[15,175]);
 assert.deepEqual(arc.geometry,{type:'arc',radius:9,startAngle:10,endAngle:-10,clockwise:false});
 assert.deepEqual(major.geometry,{type:'arc',radius:9,startAngle:340,endAngle:80,clockwise:false});

 for(const entity of entities){
  const output=write(entity,doc);
  assert.equal(output.handled,true);
  assert.deepEqual(output.warnings,[]);
  const [reimported]=parseRecords(output.source).map(record=>read(record));
  assert.deepEqual(reimported.geometry,entity.geometry);
  assert.equal(reimported.x,entity.x);
  assert.equal(reimported.y,entity.y);
 }
});

test('writes a native rotated circle using the resolved anchor and center',()=>{
 const entity=createTextEntity('geometry');
 Object.assign(entity,{x:40,y:50,width:10,height:10,rotation:90,geometry:{type:'ellipse'}});
 const doc=createDrawingDocument();
 doc.styles[0].anchor='top-center';
 const output=write(entity,doc);
 assert.deepEqual(output.warnings,[]);
 const [circle]=new DxfParser().parseSync(output.source).entities;
 assert.equal(circle.type,'CIRCLE');
 close(circle.center.x,35);
 close(circle.center.y,160);
 assert.equal(circle.radius,5);
});

test('writes native rotated arcs with the expected reflected endpoint order',()=>{
 const entity=createTextEntity('geometry');
 Object.assign(entity,{x:40,y:50,width:10,height:10,rotation:30,geometry:{
  type:'arc',points:[[0,2]],radius:5,startAngle:300,endAngle:390,clockwise:true
 }});
 for(const clockwise of [true,false]){
  entity.geometry.clockwise=clockwise;
  const output=write(entity);
  assert.deepEqual(output.warnings,[]);
  const [arc]=new DxfParser().parseSync(output.source).entities;
  assert.equal(arc.type,'ARC');
  close(arc.center.x,39);
  close(arc.center.y,160-Math.sqrt(3));
  assert.equal(arc.radius,5);
  close(degrees(arc.startAngle),clockwise?300:30);
  close(degrees(arc.endAngle),clockwise?30:300);
 }
 entity.geometry.endAngle=660;
 const [fullCircle]=new DxfParser().parseSync(write(entity).source).entities;
 assert.equal(fullCircle.type,'CIRCLE');
});

test('handles reversed planar extrusion and omits invalid or nonplanar curves',()=>{
 const writer=new DxfWriter();
 writer.addArc(point3d(15,35,0),9,350,10,{extrusion:point3d(0,0,-1)});
 const [record]=parseRecords(writer.stringify());
 const arc=read(record);
 assert.equal(arc.x,-15);
 assert.deepEqual(arc.geometry,{type:'arc',radius:9,startAngle:170,endAngle:190,clockwise:true});
 for(const [code,value] of [[10,''],[40,'0'],[51,'350'],[30,'10'],[230,'0']]){
  assert.equal(read(record.map(pair=>pair.code===code?{code,value}:pair)),undefined);
 }
 assert.equal(read(record.filter(pair=>pair.code!==20)),undefined);
 arc.geometry.endAngle=arc.geometry.startAngle;
 assert.deepEqual(write(arc).warnings,['DXF arc with invalid or zero sweep omitted.']);
 const ellipse=createTextEntity('geometry');
 ellipse.geometry={type:'ellipse'};
 assert.equal(write(ellipse).handled,false);
});
