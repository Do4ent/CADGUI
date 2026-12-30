const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(
  ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText, filename,
);
const {createDocument, validateDocument, serializeDocument, parseDocument} = require('../documents/documentModel');
const {verifyParametricBodies} = require('./verifyParametricBodies');
const {defaultSheet} = require('./sheetParameters');
const sheetZ = {...defaultSheet(), web:30};
const tubeRoute = {diameter:20, wall:2, inlet:60, bends:[
  {radius:40, angle:90, straight:30}, {radius:32, angle:-45, straight:40},
]};
function sample() {
  const doc = createDocument('extended');
  assert.equal(doc.schemaVersion,47);
  doc.schemaVersion=48;
  const body={name:'Z',id:'z',brep:'CASCADE Topology V3 z',color:'#ffffff',visible:true};
  doc.exactModel.bodies.push({...body,sheetZ:{...sheetZ}},
    {...body,id:'tube',brep:'CASCADE Topology V3 tube',tubeRoute:structuredClone(tubeRoute)});
  return doc;
}

test('schema 48 round-trips both independent recipes and validates the regenerated snapshots',async()=>{
  const doc=sample();
  const copy=parseDocument(serializeDocument(doc));
  assert.deepEqual(copy,doc);
  const model=copy.exactModel;
  const rebuilt=[];
  await verifyParametricBodies(model,async request=>{
    rebuilt.push(request);
    return {brep:model.bodies[rebuilt.length-1].brep};
  });
  assert.deepEqual(rebuilt,[{op:'sheet-z',parameters:sheetZ},{op:'tube-route',parameters:tubeRoute}]);
  for(const body of model.bodies){
    await assert.rejects(verifyParametricBodies({bodies:[body]},async()=>({brep:'different'})),/BREP/);
  }
  const validated=validateDocument(copy);
  model.bodies[1].tubeRoute.bends[1].angle=75;
  assert.equal(validated.exactModel.bodies[1].tubeRoute.bends[1].angle,-45);
  assert.throws(()=>validateDocument({...doc,schemaVersion:47}),/48/);
});

test('reject mixed, malformed and unrecognized recipe parameters',()=>{
  for(const mutate of [
    (z,t)=>{z.tubeRoute=t.tubeRoute;}, z=>{z.sheetZ.web=0;},
    z=>{z.sheetZ.angle=91;}, z=>{z.sheetZ.extra=true;},
    (z,t)=>{t.tubeRoute.diameter='20';}, (z,t)=>{t.tubeRoute.bends[0].angle='90';},
    (z,t)=>{t.tubeRoute.bends=[];}, (z,t)=>{t.tubeRoute.extra=1;},
    (z,t)=>{t.tubeRoute.bends[0].extra=1;}, (z,t)=>{t.tubeRoute.bends[1].angle=0;},
  ]){
    const doc=sample();
    mutate(...doc.exactModel.bodies);
    assert.throws(()=>validateDocument(doc));
  }
});

test('only positive route clearances require schema 49',()=>{
  const doc=sample();
  const route=doc.exactModel.bodies[1].tubeRoute;
  route.minClearance=2.5;
  assert.throws(()=>validateDocument(doc),/49/);
  doc.schemaVersion=49;
  assert.deepEqual(parseDocument(serializeDocument(doc)),doc);
  for(const invalid of [-1,100001,NaN,Infinity,'2',null]){
    route.minClearance=invalid;
    assert.throws(()=>validateDocument(doc));
  }
  route.minClearance=0;
  const restored=validateDocument(doc);
  assert.equal(restored.schemaVersion,48);
  assert.deepEqual(restored.exactModel.bodies[1].tubeRoute,tubeRoute);
});

test('schema 50 owns the ordered bends and verifies the active strip shape',async()=>{
  const doc=sample();
  const body=doc.exactModel.bodies[0];
  const strip={width:50,thickness:2,inlet:60,kFactor:0.4,flat:true,
    bends:[{radius:4,angle:90,straight:30},{radius:6,angle:-60,straight:40}]};
  body.sheetStrip=strip;
  doc.schemaVersion=50;
  assert.throws(()=>validateDocument(doc),/два типа/);
  delete body.sheetZ;
  doc.exactModel.bodies[1].tubeRoute.minClearance=2;
  assert.throws(()=>validateDocument({...doc,schemaVersion:49}),/50/);
  const copy=parseDocument(serializeDocument(doc));
  assert.deepEqual(copy,doc);
  const saved=copy.exactModel.bodies[0];
  await verifyParametricBodies({bodies:[saved]},async request=>{
    assert.deepEqual(request,{op:'sheet-strip',parameters:strip});
    return {brep:body.brep};
  });
  await assert.rejects(verifyParametricBodies({bodies:[saved]},async()=>({brep:'wrong'})),/BREP/);
  strip.bends[0].angle=75;
  assert.equal(saved.sheetStrip.bends[0].angle,90);
  delete body.sheetStrip;
  assert.equal(validateDocument(doc).schemaVersion,49);
});

test('schema 51 checks surface parameters, snapshot identity and ownership',async()=>{
  const doc=sample();
  const body=doc.exactModel.bodies[0];
  const surface={kind:'loft',radius:8,endRadius:20,length:60,keep:75,extension:12};
  body.surface=surface;
  doc.schemaVersion=51;
  assert.throws(()=>validateDocument(doc),/два типа/);
  delete body.sheetZ;
  assert.throws(()=>validateDocument({...doc,schemaVersion:50}),/51/);
  const copy=parseDocument(serializeDocument(doc));
  assert.deepEqual(copy,doc);
  const saved=copy.exactModel.bodies[0];
  await verifyParametricBodies({bodies:[saved]},async request=>{
    assert.deepEqual(request,{op:'surface',parameters:surface});
    return {brep:body.brep};
  });
  await assert.rejects(verifyParametricBodies({bodies:[saved]},async()=>({brep:'wrong'})),/поверхности.*BREP/);
  surface.keep=0;
  assert.throws(()=>validateDocument(doc));
  assert.equal(saved.surface.keep,75);
  body.surface='snapshot';
  assert.deepEqual(parseDocument(serializeDocument(doc)),doc);
  await verifyParametricBodies({bodies:[body]},async()=>assert.fail('snapshot has no recipe'));
  delete body.surface;
  assert.equal(validateDocument(doc).schemaVersion,48);
});
