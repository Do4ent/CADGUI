/** Integration tests: execute the shipped backend against the actual OCCT WASM. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
function load(file,dependencies){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:name=>{if(name==='@dagrejs/graphlib'||name==='tinyqueue')return require(name);if(name in dependencies)return dependencies[name];if(name.startsWith('.'))return load(path.relative(__dirname,path.resolve(path.dirname(path.join(__dirname,file)),name+'.ts')),{});throw Error('Unexpected dependency '+name);},Float32Array,Int32Array,Uint32Array});return exports;}
(async()=>{
 const occt=await import('occt-wasm'),kernel=await occt.OcctKernel.init();
 const model=load('model.ts',{}),{ExactKernelBackend}=load('backend.ts',{'occt-wasm':occt,'./model':model,'../sketch/model':load('../sketch/model.ts',{'./nonlinear':load('../sketch/nonlinear.ts',{})})}),backend=new ExactKernelBackend(kernel);let checks=0;
 const ok=(v)=>{checks++;assert.ok(v);},equal=(a,b)=>{checks++;assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)));},near=(a,b)=>{checks++;assert.ok(Math.abs(a-b)<=1e-6*Math.max(1,Math.abs(b)),`${a} != ${b}`);};
 const request=input=>{const count=kernel.shapeCount;try{return backend.execute(input);}finally{equal(kernel.shapeCount,count);}};
 const reject=input=>{checks++;assert.throws(()=>request(input));};
 const overlap=(a,b)=>{
  const count=kernel.shapeCount;
  try{return backend.interferenceVolume(a,b);}
  finally{equal(kernel.shapeCount,count);}
 };
 const clearance=(a,b)=>{
  const count=kernel.shapeCount;
  try{return backend.clearance(a,b);}
  finally{equal(kernel.shapeCount,count);}
 };
 const preview=(a,b)=>{
  const count=kernel.shapeCount;
  try{return backend.interferencePreview(a,b);}
  finally{equal(kernel.shapeCount,count);}
 };
 const placed=(body,position=[0,0,0],quaternion=[0,0,0,1])=>({brep:body.brep,position,quaternion});
 function mesh(body){const m=body.mesh;ok(body.volume>0&&body.area>0);ok(m.positions.length>0&&m.positions.length===m.normals.length);ok(m.indices.length>0&&m.indices.length%3===0);ok(m.positions.every(Number.isFinite)&&m.normals.every(Number.isFinite));ok(m.indices.every(i=>i>=0&&i<m.positions.length/3));ok(m.faceGroups.length>0&&m.faceGroups.length%3===0);let covered=0;for(let i=0;i<m.faceGroups.length;i+=3){const start=m.faceGroups[i],count=m.faceGroups[i+1];ok(start>=0&&start%3===0&&count>0&&count%3===0&&start+count<=m.indices.length);covered+=count;}equal(covered,m.indices.length);ok(body.lines.length>0&&body.lines.length%6===0&&body.lines.every(Number.isFinite));}
 try{
 const box=request({op:'box',size:[2,3,4],origin:[0,0,0]});near(box.volume,24);near(box.area,52);equal(box.topology.solids,1);equal(box.topology.faces,6);for(let i=0;i<3;i++){near(box.bounds[0][i],0);near(box.bounds[1][i],[2,3,4][i]);}mesh(box);
 {
  const base=placed(box),s=Math.SQRT1_2;
  near(overlap(base,placed(box,[1,0,0])),12);
  equal(clearance(base,placed(box,[1,0,0])),0);
  equal(clearance(base,base),0);
  const contained=request({op:'box',size:[1,1,1],origin:[0,0,0]});
  const inside=placed(contained,[0.5,1,1]);
  equal(clearance(base,inside),0);
  equal(clearance(inside,base),0);
  near(overlap(placed(box,[2e6,0,0]),placed(box,[2e6+1,0,0])),12);
  const rotatedZ=placed(box,[3,0,0],[0,0,s,s]);
  const rotatedX=placed(box,[1,4,0],[s,0,0,s]);
  near(overlap(rotatedZ,rotatedX),12);
  near(overlap(rotatedX,rotatedZ),12);
  equal(clearance(rotatedZ,placed(box,[6,0,0],rotatedZ.quaternion)),0);
  near(clearance(rotatedZ,placed(box,[9,0,0],rotatedZ.quaternion)),3);
  const common=preview(rotatedZ,rotatedX);
  near(common.volume,12);
  equal(common.topology.solids,1);
  mesh(common);
  near(request({op:'inspect',brep:common.brep}).volume,12);
  const min=[1,0,0],max=[3,2,3];
  for(let axis=0;axis<3;axis++){
   const coords=common.mesh.positions.filter((_,index)=>index%3===axis);
   near(common.bounds[0][axis],min[axis]);
   near(common.bounds[1][axis],max[axis]);
   near(Math.min(...coords),min[axis]);
   near(Math.max(...coords),max[axis]);
  }
  const oblique=placed(box,[4,5,6],[0,0,Math.sin(Math.PI/8),Math.cos(Math.PI/8)]);
  const obliqueCommon=preview(oblique,placed(box,[4,5,7],oblique.quaternion));
  near(obliqueCommon.volume,18);
  const [low,high]=obliqueCommon.bounds;
  near((high[0]-low[0])*(high[1]-low[1])*(high[2]-low[2]),37.5);
  ok(obliqueCommon.mesh.positions.some((coord,index)=>index%3===0&&coord>low[0]+1e-5&&coord<high[0]-1e-5));

  const mark=kernel.checkpoint();
  try{
   const solid=kernel.makeBox(1,1,1);
   const compound=kernel.makeCompound([solid,kernel.translate(solid,2,0,0)]);
   const placedCompound=placed({brep:kernel.toBREP(compound)},[0,1,1]);
   const wideBox=request({op:'box',size:[4,3,4],origin:[0,0,0]});
   const inSecondSolid=request({op:'box',size:[0.5,0.5,0.5],origin:[2.25,1.25,1.25]});
   equal(clearance(placedCompound,placed(inSecondSolid)),0);
   equal(clearance(placed(inSecondSolid),placedCompound),0);
   near(clearance(placedCompound,placed(inSecondSolid,[2,0,0])),1.25);
   const disconnected=preview(placedCompound,placed(wideBox));
   equal(disconnected.topology.solids,2);
   near(disconnected.volume,2);
   mesh(disconnected);
  }finally{kernel.releaseSince(mark);}
  const offset=request({op:'box',size:[2,3,4],origin:[1,2,3]});
  near(overlap(rotatedZ,placed(offset,[5,-1,-3],[0,0,s,s])),24);
  for(const p of [[2,0,0],[2,3,0],[2,3,4],[5,0,0]]){
   equal(overlap(base,placed(box,p)),0);
   near(clearance(base,placed(box,p)),Math.max(0,p[0]-2));
   assert.throws(()=>preview(base,placed(box,p)),/общего объёмного материала/);
  }
  const round=request({op:'cylinder',radius:1,height:2,origin:[0,0,0]});
  // Both projections overlap along X and Y, while the cylinders are separate.
  equal(overlap(placed(round),placed(round,[1.5,1.5,0])),0);
  near(clearance(placed(round),placed(round,[1.5,1.5,0])),Math.hypot(1.5,1.5)-2);
  for(const invalid of [
   {...base,brep:'invalid'},
   {...base,brep:'CASCADE Topology V3\nmalformed'},
   placed(box,[Infinity,0,0]),
   placed(box,[0,0,0],[0,0,0,0]),
   placed(box,[0,0,0],[0,0,0,2]),
   placed(box,[0,0,0],[0,0,0,NaN]),
  ]){
   assert.throws(()=>overlap(base,invalid));
   assert.throws(()=>preview(base,invalid));
   assert.throws(()=>clearance(base,invalid));
  }
  console.log('PASS OCCT interference volume, exact world-space mesh, clearance, contact, and overlapping bounds');
 }
 for(const parameters of [
  {kind:'loft',radius:10,endRadius:20,length:60,keep:50,extension:20},
  {kind:'sweep',radius:10,pathRadius:40,angle:90,keep:100,extension:0},
 ]){
  const skin=request({op:'surface',parameters});
  equal(skin.topology.solids,0);equal(skin.volume,0);ok(skin.mesh.indices.length>0);
  equal(skin.topology.faces,parameters.extension?2:1);
  near(skin.area,parameters.kind==='loft'?Math.PI*(25*Math.hypot(30,5)+600):400*Math.PI**2);
  near(request({op:'inspect-surface',brep:skin.brep}).area,skin.area);
  reject({op:'inspect',brep:skin.brep});
  assert.throws(()=>overlap(placed(box),placed(skin)),/объёмные тела/);
  assert.throws(()=>clearance(placed(box),placed(skin)),/объёмные тела/);
  const text=request({op:'export-surface',brep:skin.brep});
  near(request({op:'import-surface',text}).area,skin.area);
  reject({op:'import-step',text});
 }
 reject({op:'inspect-surface',brep:box.brep});
 const cylinder=request({op:'cylinder',radius:2,height:5,origin:[0,0,0]});near(cylinder.volume,20*Math.PI);for(let i=0;i<3;i++){near(cylinder.bounds[0][i],[-2,-2,0][i]);near(cylinder.bounds[1][i],[2,2,5][i]);}mesh(cylinder);
 {
  const parameters=load("sheetParameters.ts",{}).defaultSheet();
  const built=request({op:"sheet-metal",parameters});
  near(built.volume,100*(100+2.5*Math.PI));mesh(built);
  const {verifyParametricBodies}=load("verifyParametricBodies.ts",{});
  const body={brep:built.brep,sheetMetal:parameters};
  await verifyParametricBodies({bodies:[body]},async input=>request(input));
  body.sheetMetal.angle=45;
  await assert.rejects(verifyParametricBodies({bodies:[body]},async input=>request(input)),/BREP/);
  reject({op:"sheet-metal",parameters:{...parameters,angle:0}});
  const z={...parameters,web:30};
  for(const angle of [1,45,90]){
   const formed=request({op:'sheet-z',parameters:{...z,angle}});
   mesh(formed);
   near(formed.volume,100*(130+10*angle*Math.PI/180));
   const cylinders=planarFaces(formed.brep).cylinders;
   equal(cylinders.map(c=>c.radius).sort((a,b)=>a-b).map(r=>Math.round(r)),[4,4,6,6]);
   if(angle===90){
    ok(cylinders.some(c=>Math.abs(c.origin[0]-60)<1e-6&&Math.abs(c.origin[1]-6)<1e-6));
    ok(cylinders.some(c=>Math.abs(c.origin[0]-70)<1e-6&&Math.abs(c.origin[1]-36)<1e-6));
   }
  }
  for(const patch of [{web:0},{web:NaN},{angle:91},{web:undefined},{radius:0}]){
   reject({op:'sheet-z',parameters:{...z,...patch}});
  }
  console.log('PASS OCCT Z-profile solid, reverse bend axes and volume');
 }
 {
  const route={diameter:20,wall:2,inlet:60,bends:[
   {radius:40,angle:90,straight:30},{radius:40,angle:-90,straight:40},
  ]};
  const formed=request({op:'tube-route',parameters:route});
  mesh(formed);
  near(formed.volume,36*Math.PI*(130+40*Math.PI));
  const u=request({op:'tube-route',parameters:{...route,bends:route.bends.map(b=>({...b,angle:90}))}});
  mesh(u);
  near(u.volume,formed.volume);
  ok(planarFaces(u.brep).faces.some(f=>Math.abs(f.origin[0]-20)<1e-6&&Math.abs(f.origin[1]-110)<1e-6));
  reject({op:'tube-route',parameters:{...route,bends:[]}});
 }
 const bend={kind:'bend',diameter:20,wall:2,radius:40,angle:90,inlet:60,outlet:40};
 const reducer={kind:'reducer',diameter:40,endDiameter:20,wall:2,length:60};
 for(const [parameters,expected] of [[bend,Math.PI*36*(100+20*Math.PI)],[reducer,Math.PI*56*60]]){
  const built=request({op:'tube',parameters});
  mesh(built);equal(built.topology.solids,1);near(built.volume,expected);
  const {verifyParametricBodies}=load('verifyParametricBodies.ts',{});
  const stored={bodies:[{brep:built.brep,tube:parameters}]};
  await verifyParametricBodies(stored,async input=>request(input));
  await assert.rejects(verifyParametricBodies({bodies:[{brep:box.brep,tube:parameters}]},async input=>request(input)),/BREP/);
  near(request({op:'inspect',brep:built.brep}).volume,expected);
  reject({op:'tube',parameters:{...parameters,wall:10}});
 }
 reject({op:'export-reducer-surface',parameters:bend});
 const surfaceStep=request({op:'export-reducer-surface',parameters:reducer});
 const surfaceMark=kernel.checkpoint();
 try{
  const open=kernel.importStep(surfaceStep);
  ok(kernel.isValid(open));equal(kernel.subShapeCount(open,'face'),1);equal(kernel.subShapeCount(open,'solid'),0);
  near(kernel.getSurfaceArea(open),Math.PI*30*Math.hypot(10,60));
 }finally{kernel.releaseSince(surfaceMark);}
 reject({op:'import-step',text:surfaceStep});
 function planarFaces(brep, includeEdges){const count=kernel.shapeCount;try{return backend.inspectPlanarFaces(brep, includeEdges);}finally{equal(kernel.shapeCount,count);}}
 const boxPlanes=planarFaces(box.brep);
 equal(boxPlanes.kind,'planar-faces');equal(boxPlanes.brep,box.brep);equal(planarFaces(box.brep),boxPlanes);
 equal(boxPlanes.faces.map(face=>face.faceIndex),[0,1,2,3,4,5]);
 const boxNormals=[[-1,0,0],[1,0,0],[0,-1,0],[0,1,0],[0,0,-1],[0,0,1]];
 for(const face of boxPlanes.faces){
  const normal=boxNormals[face.faceIndex];equal(face.normal,normal);
  const axis=normal.findIndex(Boolean);near(face.origin[axis],normal[axis]<0?0:[2,3,4][axis]);
 }
 assert.equal('edgeFaces' in boxPlanes, false);
 const boxCatalog=planarFaces(box.brep, true);
 equal(boxCatalog.faces, boxPlanes.faces);
 equal(boxCatalog.edgeFaces.length, box.topology.edges);
 equal(boxCatalog.edgeFaces.slice(0, 2), [[0,2],[0,5]]);
 equal(new Set(boxCatalog.edgeFaces.map(pair=>pair.join(','))).size, box.topology.edges);
 for (const pair of boxCatalog.edgeFaces) {
  equal(pair.length, 2);
  const [a,b]=pair.map(index=>boxNormals[index]);
  equal(a.reduce((sum,value,axis)=>sum+value*b[axis],0),0);
 }
 ok(planarFaces(cylinder.brep, true).edgeFaces.some(row=>row.includes(0)));
 const readAncestors=kernel.ancestorsIndexed;
 try {
  kernel.ancestorsIndexed=()=>({offsets:new Int32Array(13),values:Int32Array.of(0)});
  assert.throws(()=>planarFaces(box.brep,true),/некорректные связи/);
  kernel.ancestorsIndexed=()=>({offsets:Int32Array.from({length:13},(_,i)=>i),values:new Int32Array(12).fill(6)});
  assert.throws(()=>planarFaces(box.brep,true),/некорректные связи/);
 } finally {kernel.ancestorsIndexed=readAncestors;}
 const cylinderPlanes=planarFaces(cylinder.brep);equal(cylinderPlanes.faces.map(face=>face.faceIndex),[1,2]);
 for(const face of cylinderPlanes.faces){near(face.origin[0],0);near(face.origin[1],0);near(face.origin[2],face.faceIndex===1?5:0);equal(face.normal,[0,0,face.faceIndex===1?1:-1]);}
 equal(boxPlanes.cylinders ?? [],[]);
 function checkCylinderAxis(face,origin,direction,radius){
  ok(face);
  origin.forEach((value,i)=>near(face.origin[i],value));
  direction.forEach((value,i)=>near(face.direction[i],value));
  near(face.radius,radius);
 }
 equal(cylinderPlanes.cylinders.map(face=>face.faceIndex),[0]);
 checkCylinderAxis(cylinderPlanes.cylinders[0],[0,0,2.5],[0,0,1],2);
 const translatedCylinder=request({op:'cylinder',radius:3,height:8,origin:[7,-4,5]});
 const translatedCylinderFaces=planarFaces(translatedCylinder.brep);
 equal(translatedCylinderFaces.cylinders.map(face=>face.faceIndex),[0]);
 checkCylinderAxis(translatedCylinderFaces.cylinders[0],[7,-4,9],[0,0,1],3);
 const placementMark=kernel.checkpoint();
 let inclinedCylinderBrep,mirroredCylinderBrep;
 try{
  const side=Math.SQRT1_2;
  const rawCylinder=kernel.fromBREP(cylinder.brep);
  const located=kernel.located(rawCylinder,[side,0,side,7, 0,1,0,-4, -side,0,side,5]);
  inclinedCylinderBrep=kernel.toBREP(located);
  const mirrored=kernel.mirror(rawCylinder,{x:0,y:0,z:10},{x:0,y:0,z:1});
  mirroredCylinderBrep=kernel.toBREP(mirrored);
 }finally{kernel.releaseSince(placementMark);}
 const inclinedCylinderFaces=planarFaces(inclinedCylinderBrep);
 equal(inclinedCylinderFaces.cylinders.map(face=>face.faceIndex),[0]);
 checkCylinderAxis(inclinedCylinderFaces.cylinders[0],
  [7+2.5*Math.SQRT1_2,-4,5+2.5*Math.SQRT1_2],[Math.SQRT1_2,0,Math.SQRT1_2],2);
 const mirroredCylinderFaces=planarFaces(mirroredCylinderBrep);
 equal(mirroredCylinderFaces.cylinders.map(face=>face.faceIndex),[0]);
 checkCylinderAxis(mirroredCylinderFaces.cylinders[0],[0,0,17.5],[0,0,-1],2);
 const translatedPlanes=planarFaces(request({op:'box',size:[2,3,4],origin:[7,-4,5]}).brep);
 for(const face of translatedPlanes.faces){equal(face.normal,boxNormals[face.faceIndex]);face.origin.forEach((value,i)=>near(value,boxPlanes.faces[face.faceIndex].origin[i]+[7,-4,5][i]));}
 assert.throws(()=>planarFaces('bad'),/BREP/);
 const extrusion=request({op:'extrude-sketch',points:[[0,0],[20,0],[20,12],[0,12]],plane:'XY',origin:[3,4,5],depth:8});
 const opening=planarFaces(extrusion.brep).faces.find(face=>face.normal[2]===1);
 // A hinge uses this area centroid rather than the center of the face bounds.
 {
  const prism=request({op:'extrude-sketch',points:[[0,0],[6,0],[0,3]],plane:'XY',origin:[4,-7,2],depth:5});
  const top=planarFaces(prism.brep).faces.find(face=>face.normal[2]>0.99);
  [6,-6,7].forEach((value,i)=>near(top.origin[i],value));

  // The rectangular top has area 240 and center (13,10). An eccentric
  // through-hole removes area 4π centered at (18,12).
  const cutter=request({op:'cylinder',radius:2,height:10,origin:[18,12,4]});
  const drilled=request({op:'boolean',kind:'cut',a:extrusion.brep,b:cutter.brep});
  const cap=planarFaces(drilled.brep).faces.find(face=>face.normal[2]>0.99);
  const hole=4*Math.PI;
  near(cap.origin[0],(240*13-hole*18)/(240-hole));
  near(cap.origin[1],(240*10-hole*12)/(240-hole));
  near(cap.origin[2],13);
  console.log('PASS OCCT planar area centroids for a triangle and an eccentric through-hole');
 }
 const shellRequest={op:'shell',brep:extrusion.brep,faceIndex:opening.faceIndex,thickness:1,direction:'inward'};
 const inward=request(shellRequest),outward=request({...shellRequest,direction:'outward'});
 for(const [result,volume,bounds] of [[inward,660,[[3,4,5],[23,16,13]]],[outward,852,[[2,3,4],[24,17,13]]]]){
  near(result.volume,volume);equal(result.topology.solids,1);equal(result.bounds,bounds);mesh(result);
  near(request({op:'inspect',brep:result.brep}).volume,volume);
 }
 for(const thickness of [0,1e-6,-1,Infinity,NaN,1_000_001,7])reject({...shellRequest,thickness});
 for(const faceIndex of [-1,0.5,extrusion.topology.faces])reject({...shellRequest,faceIndex});
 reject({...shellRequest,direction:'sideways'});
 reject({...shellRequest,brep:cylinder.brep,faceIndex:0});
 near(request({op:'inspect',brep:extrusion.brep}).volume,1920);
 const tool=request({op:'cylinder',radius:1,height:5,origin:[0,0,0]}),bore=request({op:'boolean',kind:'cut',a:cylinder.brep,b:tool.brep});near(bore.volume,15*Math.PI);equal(bore.topology.solids,1);ok(bore.topology.faces>=4);mesh(bore);
 const boreCatalog=planarFaces(bore.brep,true);
 equal(boreCatalog.faces.length,2);
 equal(boreCatalog.cylinders.length,2);
 const boreFaceIndices=[...boreCatalog.faces,...boreCatalog.cylinders].map(face=>face.faceIndex);
 equal([...new Set(boreFaceIndices)].sort((a,b)=>a-b),[0,1,2,3]);
 checkCylinderAxis(boreCatalog.cylinders.find(face=>face.radius===1),[0,0,2.5],[0,0,1],1);
 checkCylinderAxis(boreCatalog.cylinders.find(face=>face.radius===2),[0,0,2.5],[0,0,1],2);
 equal(planarFaces(bore.brep).cylinders,boreCatalog.cylinders);
 const shifted=request({op:'box',size:[2,3,4],origin:[1,0,0]});for(const [kind,value] of [['fuse',36],['common',12],['cut',12]]){const result=request({op:'boolean',kind,a:box.brep,b:shifted.brep});near(result.volume,value);mesh(result);}
 const distant=request({op:'box',size:[2,3,4],origin:[10,0,0]}),disjoint=request({op:'boolean',kind:'fuse',a:box.brep,b:distant.brep});near(disjoint.volume,48);equal(disjoint.topology.solids,2);mesh(disjoint);
 near(overlap(placed(disjoint),placed(disjoint,[1,0,0])),24);
 const bevelSize=.5;
 const bevel={op:'edge-modifier',brep:box.brep,edgeIndex:0,size:bevelSize};
 for(const [kind,section] of [['fillet',1-Math.PI/4],['chamfer',.5]]){
  // Edge 0 is vertical (4 mm); edge 1 lies along the 3 mm side.
  for(const [edgeIndex,length] of [[0,4],[1,3]]){
   const result=request({...bevel,kind,edgeIndex});
   near(result.volume,24-length*bevelSize**2*section);
   equal(result.topology.solids,1);equal(result.topology.faces,7);
   ok(result.brep!==box.brep);mesh(result);
   near(request({op:'inspect',brep:result.brep}).volume,result.volume);
  }
  for(const size of [0,-1,1e-6,NaN,Infinity,1e6+1,20])reject({...bevel,kind,size});
  for(const edgeIndex of [-1,.5,NaN,Infinity,box.topology.edges])reject({...bevel,kind,edgeIndex});
  reject({...bevel,kind,brep:disjoint.brep});
  reject({...bevel,kind,brep:'bad'});
 }
 const bevelMark=kernel.checkpoint();
 try{
  const translated=kernel.translate(kernel.makeBox(2,3,4),7,-4,5);
  const compound=kernel.makeCompound([kernel.makeCompound([translated])]);
  const result=request({...bevel,kind:'chamfer',brep:kernel.toBREP(compound),edgeIndex:1});
  near(result.volume,24-3*bevelSize**2/2);
  equal(result.bounds,[[7,-4,5],[9,-1,9]]);
  const shell=kernel.getSubShapes(translated,'shell')[0];
  reject({...bevel,kind:'chamfer',brep:kernel.toBREP(shell)});
 }finally{kernel.releaseSince(bevelMark);}
 const originalFillet=kernel.fillet;
 kernel.fillet=function(solid){return this.fromBREP(this.toBREP(solid));};
 try{reject({...bevel,kind:'fillet'});}finally{kernel.fillet=originalFillet;}
 const draftStock=request({op:'box',size:[10,20,30],origin:[11,-7,13]});
 const draftFaces=planarFaces(draftStock.brep).faces;
 const side=draftFaces.find(face=>face.normal[0]===1);
 const caps=draftFaces.filter(face=>Math.abs(face.normal[2])===1);
 const draft={op:'draft',brep:draftStock.brep,faceIndex:side.faceIndex,neutralFaceIndex:caps[0].faceIndex,angle:5};
 for(const cap of caps){
  for(const angle of [5,-5]){
   const result=request({...draft,neutralFaceIndex:cap.faceIndex,angle});
   const taper=30*Math.tan(angle*Math.PI/180);
   near(result.volume,6000-taper*20*30/2);
   equal(result.topology.solids,1);equal(result.topology.faces,6);mesh(result);
   const reopened=request({op:'inspect',brep:result.brep});
   near(reopened.volume,result.volume);
   // Both caps keep their Z position, and the neutral cap keeps its X extent.
   for(const capZ of [13,43]){
    const coordinates=reopened.mesh.positions;
    const edgeX=[];
    for(let i=0;i<coordinates.length;i+=3){
     if(Math.abs(coordinates[i+2]-capZ)<1e-6)edgeX.push(coordinates[i]);
    }
    near(Math.max(...edgeX),Math.abs(cap.origin[2]-capZ)<1e-6?21:21-taper);
   }
  }
 }
 near(request({op:'inspect',brep:draftStock.brep}).volume,6000);
 for(const angle of [0,90,-90,Infinity,NaN])reject({...draft,angle});
 for(const index of [-1,.5,Infinity,NaN,draftStock.topology.faces]){
  reject({...draft,faceIndex:index});
  reject({...draft,neutralFaceIndex:index});
 }
 reject({...draft,neutralFaceIndex:draft.faceIndex});
 reject({...draft,faceIndex:caps[1].faceIndex});
 reject({...draft,brep:cylinder.brep,faceIndex:0,neutralFaceIndex:1});
 reject({...draft,brep:cylinder.brep,faceIndex:1,neutralFaceIndex:0});
 reject({...draft,brep:disjoint.brep});
 reject({...draft,brep:'bad'});
 function booleanTopology(operation,a,b,result){
  const count=kernel.shapeCount;
  try{
   return backend.inspectBooleanTopology({op:'boolean-topology',operation,a:a.brep,b:b.op==='cut-region'?b:b.brep,result:result.brep});
  }finally{equal(kernel.shapeCount,count);}
 }
 {
  const stock=request({op:'box',size:[20,20,12],origin:[10,-15,4]});
  const region={outer:{kind:'circle',center:[2,-3],radius:2},holes:[]};
  const countersink={diameter:8,angle:100};
  const coneHeight=2/Math.tan(50*Math.PI/180);
  const blindVolume=Math.PI*(coneHeight*(16+8+4)/3 + (8-coneHeight)*4);
  for(const sign of [-1,1]){
   const origin=[18,-2,sign===1?4:16];
   const operand={op:'cut-region',region,plane:'XY',origin,depth:sign*8,countersink};
   const result=request({...operand,target:stock.brep});
   near(result.volume,stock.volume-blindVolume);
   equal(result.topology.solids,1);
   const count=kernel.shapeCount;
   try{
    const history=backend.inspectBooleanTopology({
     op:'boolean-topology',operation:'cut',a:stock.brep,b:operand,result:result.brep,
    });
    const floor=history.cutToolPlanes.find(face=>face.faceIndex===history.cutEndFace);
    ok(floor);
    floor.origin.forEach((value,i)=>near(value,[20,-5,origin[2]+operand.depth][i]));
    equal(floor.normal,[0,0,sign]);
    ok(history.entries.some(entry=>entry.operand==='b'&&entry.kind==='face'&&
     entry.index===floor.faceIndex&&entry.targets.length===1));
   }finally{equal(kernel.shapeCount,count);}
   const mark=kernel.checkpoint();
   try{
    const shape=kernel.fromBREP(result.brep);
    const kinds=kernel.getSubShapes(shape,'face').map(face=>kernel.surfaceType(face));
    ok(kinds.includes('cone')&&kinds.includes('cylinder'));
   }finally{kernel.releaseSince(mark);}
  }
  const input={op:'cut-region',target:stock.brep,region,plane:'XY',origin:[18,-2,4],depth:8,countersink};
  for(const patch of [
   {plane:'XZ'},
   {region:{...region,holes:[{kind:'circle',center:[2,-3],radius:1}]}},
   {countersink:null},
   {countersink:{diameter:4,angle:90}},
   {countersink:{diameter:4.000001,angle:90}},
   {countersink:{diameter:8,angle:180}},
   {countersink:{diameter:8,angle:179.99999}},
   {countersink:{diameter:8,angle:0}},
   {countersink:{diameter:Infinity,angle:90}},
   {countersink:{diameter:8,angle:NaN}},
   {depth:coneHeight},
   {depth:coneHeight+1e-6},
   {depth:-1},
  ])reject({...input,...patch});
  console.log('PASS OCCT countersink volume, analytic faces, signed floor replay and validation');
 }
 {
  const {validateCounterbore}=load('countersink.ts',{});
  validateCounterbore(8,{diameter:8.00002,depth:7.99999},8);
  validateCounterbore(8,{diameter:10,depth:1e-5},8);
  for(const step of [
   {diameter:8.000019,depth:3},
   {diameter:10,depth:7.999991},
   {diameter:10,depth:9e-6},
  ])assert.throws(()=>validateCounterbore(8,step,8));

  const stock=request({op:'box',size:[20,20,12],origin:[10,-15,4]});
  const region={outer:{kind:'circle',center:[2,-3],radius:2},holes:[]};
  const counterbore={diameter:8,depth:3};
  const corners=[[-1,-5],[5,-5],[5,-1],[-1,-1]];
  const wire={kind:'wire',edges:corners.map((start,i)=>({
   kind:'line',start,end:corners[(i+1)%corners.length],
  }))};
  const input={op:'cut-region',target:stock.brep,region,plane:'XY',origin:[18,-2,4],depth:8,counterbore};
  for(const sign of [-1,1]){
   const origin=[18,-2,sign===1?4:16];
   for(const depth of [8,14]){
    const operand={op:'cut-region',region,plane:'XY',origin,depth:sign*depth,counterbore};
    const result=request({...operand,target:stock.brep});
    const boreLength=Math.min(depth,12);
    const removedVolume=Math.PI*(16*counterbore.depth+4*(boreLength-counterbore.depth));
    near(result.volume,stock.volume-removedVolume);
    equal(result.topology.solids,1);
    const radii=planarFaces(result.brep).cylinders.map(face=>face.radius).sort((a,b)=>a-b);
    equal(radii.length,2);
    near(radii[0],2);
    near(radii[1],4);

    const history=booleanTopology('cut',stock,operand,result);
    const shoulder=history.cutToolPlanes.find(face=>face.faceIndex===history.cutShoulderFace);
    const floor=history.cutToolPlanes.find(face=>face.faceIndex===history.cutEndFace);
    ok(shoulder&&floor&&shoulder.faceIndex!==floor.faceIndex);
    for(const [face,offset,targetCount] of [
     [shoulder,counterbore.depth,1],
     [floor,depth,depth<12?1:0],
    ]){
     face.origin.forEach((value,i)=>near(value,[20,-5,origin[2]+sign*offset][i]));
     equal(face.normal,[0,0,sign]);
     const entry=history.entries.find(entry=>entry.operand==='b'&&entry.kind==='face'&&entry.index===face.faceIndex);
     ok(entry);
     equal(entry.targets.length,targetCount);
    }
   }
  }
  for(const patch of [
   {plane:'XZ'},
   {region:{...region,holes:[{kind:'circle',center:[2,-3],radius:1}]}},
   {region:{outer:wire,holes:[]}},
   {counterbore:null},
   {counterbore:{diameter:4,depth:3}},
   {counterbore:{diameter:4.000019,depth:3}},
   {counterbore:{diameter:Infinity,depth:3}},
   {counterbore:{diameter:8,depth:NaN}},
   {counterbore:{diameter:8,depth:-3}},
   {counterbore:{diameter:8,depth:0}},
   {counterbore:{diameter:8,depth:9e-6}},
   {counterbore:{diameter:8,depth:8}},
   {counterbore:{diameter:8,depth:7.999991}},
   {counterbore:{diameter:8,depth:9}},
   {countersink:{diameter:8,angle:100}},
  ])reject({...input,...patch});
  console.log('PASS OCCT counterbore volumes, signed shoulder and floor replay, and validation');
 }
 function checkedBooleanEntries(operation,a,b,result){
  const inspection=booleanTopology(operation,a,b,result);
  equal(inspection.kind,'boolean-topology');
  for(const [operand,body] of [['a',a],['b',b]]){
   for(const [kind,field] of [['face','faces'],['edge','edges']]){
    const entries=inspection.entries.filter(entry=>entry.operand===operand&&entry.kind===kind);
    equal(entries.map(entry=>entry.index).sort((left,right)=>left-right),
     Array.from({length:body.topology[field]},(_,index)=>index));
    for(const entry of entries){
     equal(new Set(entry.targets).size,entry.targets.length);
     ok(entry.targets.every(index=>Number.isInteger(index)&&index>=0&&index<result.topology[field]));
    }
   }
  }
  return inspection.entries;
 }
 const stock=request({op:'box',size:[10,10,10],origin:[0,0,0]});
 const slab=request({op:'box',size:[2,12,12],origin:[4,-1,-1]});
 const split=request({op:'boolean',kind:'cut',a:stock.brep,b:slab.brep});
 equal(split.topology.solids,2);
 const cutEntries=checkedBooleanEntries('cut',stock,slab,split);
 for(const kind of ['face','edge']){
  ok(cutEntries.some(entry=>entry.operand==='a'&&entry.kind===kind&&entry.status==='split'&&entry.targets.length===2));
  ok(cutEntries.some(entry=>entry.operand==='b'&&entry.kind===kind&&entry.status==='deleted'&&entry.targets.length===0));
 }
 const shiftedSlab=request({op:'box',size:[2,12,12],origin:[5,-1,-1]});
 const staleCut=request({op:'boolean',kind:'cut',a:stock.brep,b:shiftedSlab.brep});
 near(staleCut.volume,split.volume);
 equal(staleCut.topology,split.topology);
 checks++;assert.throws(()=>booleanTopology('cut',stock,slab,staleCut));
 const commonA=request({op:'box',size:[2,2,2],origin:[0,0,0]});
 const commonB=request({op:'box',size:[2,2,2],origin:[1,0,0]});
 const common=request({op:'boolean',kind:'common',a:commonA.brep,b:commonB.brep});
 const mergedFaces=checkedBooleanEntries('common',commonA,commonB,common)
  .filter(entry=>entry.kind==='face'&&entry.status==='merged'&&entry.targets.length===1);
 ok(mergedFaces.some(a=>a.operand==='a'&&mergedFaces.some(b=>b.operand==='b'&&a.targets[0]===b.targets[0])));
 const fuseEntries=checkedBooleanEntries('fuse',box,distant,disjoint);
 ok(fuseEntries.every(entry=>entry.status==='unchanged'&&entry.targets.length===1));
 const restored=request({op:'inspect',brep:bore.brep});near(restored.volume,bore.volume);equal(restored.bounds,bore.bounds);mesh(restored);
 function checkPlanarMesh(result){
  const {faces,cylinders}=planarFaces(result.brep);
  const mapped=result.mesh.cylinderFaceIndices;
  equal(mapped.length,result.mesh.faceGroups.length/3);
  equal([...mapped].filter(index=>index>=0).sort((a,b)=>a-b),cylinders.map(face=>face.faceIndex));
  ok(mapped.every((index,group)=>index<0 || result.mesh.planarFaceIndices[group]===-1));
  const {planarFaceIndices,faceGroups,positions,indices}=result.mesh;
  equal(planarFaceIndices.length,faceGroups.length/3);
  equal([...planarFaceIndices].filter(index=>index>=0).sort((a,b)=>a-b),faces.map(face=>face.faceIndex));
  for(const [group,index] of planarFaceIndices.entries()){
   if(index<0)continue;
   const face=faces.find(face=>face.faceIndex===index);
   const start=faceGroups[group*3],end=start+faceGroups[group*3+1];
   for(let j=start;j<end;j++){
    const p=indices[j]*3;
    near(face.normal.reduce((distance,axis,k)=>distance+axis*(positions[p+k]-face.origin[k]),0),0);
   }
  }
 }
 // Map creation-cache and inspection groups to exact, untranslated BREP ordinals.
 for(const result of [box,cylinder,bore,restored,request({op:'inspect',brep:box.brep}),request({op:'inspect',brep:cylinder.brep})])checkPlanarMesh(result);
 const originalHash=kernel.hashCode,originalMesh=kernel.meshShape;
 kernel.hashCode=()=>assert.fail('Planar mesh mapping called kernel.hashCode');
 let expectedOrdinals;
 kernel.meshShape=function(...args){
  const mesh=originalMesh.apply(this,args);
  const {faceGroups,faceGroupsIndexed,indices}=mesh;
  equal(faceGroupsIndexed.length,faceGroups.length/3);
  // Reverse the native triangle blocks to distinguish face ordinals from group positions.
  // Keep the original OCCT triangles and force every group to have the same legacy hash.
  const reorderedGroups=new Int32Array(faceGroups.length),reorderedIndices=new Uint32Array(indices.length);
  expectedOrdinals=faceGroupsIndexed.slice().reverse();
  let offset=0;
  for(let group=0;group<expectedOrdinals.length;group++){
   const source=(expectedOrdinals.length-1-group)*3;
   const start=faceGroups[source],count=faceGroups[source+1];
   reorderedIndices.set(indices.subarray(start,start+count),offset);
   reorderedGroups.set([offset,count,1],group*3);
   offset+=count;
  }
  return {...mesh,indices:reorderedIndices,faceGroups:reorderedGroups,faceGroupsIndexed:expectedOrdinals};
 };
 try{
  for(const [body,planarOrdinals] of [[box,[0,1,2,3,4,5]],[cylinder,[1,2]]]){
   const result=request({op:'inspect',brep:body.brep});
   equal([...result.mesh.planarFaceIndices],[...expectedOrdinals].map(index=>planarOrdinals.includes(index)?index:-1));
   checkPlanarMesh(result);
  }
 }finally{kernel.meshShape=originalMesh;kernel.hashCode=originalHash;}
 const step=request({op:'export-step',brep:bore.brep});ok(typeof step==='string'&&step.includes('ISO-10303-21'));const imported=request({op:'import-step',text:step});near(imported.volume,bore.volume);mesh(imported);
 // Independent real kernel STEP writer creates both mm and inch inputs; no simulated geometry.
 const handle=kernel.makeBox(25.4,12.7,5.08);try{for(const unit of ['mm','inch']){const input=kernel.exportStep(handle,{unit,schema:'AP214'}),result=request({op:'import-step',text:input});near(result.bounds[1][0],25.4);near(result.bounds[1][1],12.7);near(result.bounds[1][2],5.08);near(result.volume,25.4*12.7*5.08);}}finally{kernel.release(handle);}
 for(const input of [{op:'box',size:[0,3,4],origin:[0,0,0]},{op:'box',size:[NaN,3,4],origin:[0,0,0]},{op:'cylinder',radius:0,height:5,origin:[0,0,0]},{op:'cylinder',radius:2,height:Infinity,origin:[0,0,0]},{op:'inspect',brep:'bad'},{op:'inspect',brep:'CASCADE Topology V3\nmalformed'},{op:'import-step',text:'bad'},{op:'import-step',text:'ISO-10303-21;\nnot a STEP file\nEND-ISO-10303-21;'},{op:'boolean',kind:'common',a:box.brep,b:distant.brep}])reject(input);
 // Repeated deserialize/tessellate requests must not retain temporary native handles.
 for(let i=0;i<12;i++){const result=request({op:'inspect',brep:box.brep});near(result.volume,24);}equal(kernel.shapeCount,0);
 console.log(`PASS: ${checks} actual OCCT WASM backend analytic geometry, booleans, edge modifiers, shells, drafts, mesh ranges, BREP/STEP and arena cleanup checks`);
 }finally{kernel[Symbol.dispose]();}
})().catch(error=>{console.error(error);process.exitCode=1;});
