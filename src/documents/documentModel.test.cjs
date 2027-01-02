const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
function load(filename, mocks = {}) {
 const target = filename.endsWith('.ts') ? filename : filename + '.ts';
 const module = {exports:{}};
 const source = fs.readFileSync(target,'utf8');
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,
  {localStorage:mocks.localStorage,crypto:require('node:crypto').webcrypto,exports:module.exports,require:id=>mocks[id] ?? (id.startsWith('.')?load(path.resolve(path.dirname(target),id),mocks):require(id)),structuredClone});
 return module.exports;
}
const exportsObject = load(path.join(__dirname,'documentModel.ts'));
const {createDocument, validateDocument, parseDocument, serializeDocument} = exportsObject;
const plain = value => JSON.parse(JSON.stringify(value));
const item = {id:'a', name:'Box', kind:'box', pos:[0,1,-2], size:[1,2,3], color:'#123abc', visible:true, group:'Parts'};
const document = {...createDocument('doc', 'Example'), items:[item]};
assert.equal(Object.hasOwn(parseDocument(serializeDocument(document)).items[0],'rotation'),false);
const rotatedItem={...item,rotation:[-360,0,45.5]};
const rotatedDocument={...document,items:[rotatedItem]};
assert.deepEqual(plain(parseDocument(serializeDocument(rotatedDocument))).items,[rotatedItem]);
const checkedRotation=validateDocument(rotatedDocument).items[0].rotation;
assert.notEqual(checkedRotation,rotatedItem.rotation);
for(const rotation of [null,[0,0],[0,0,0,0],[NaN,0,0],[0,Infinity,0],[0,0,'10'],[-361,0,0],Array(3)]){
 assert.throws(()=>validateDocument({...document,items:[{...item,rotation}]}),/Malformed document component/);
}
const oldPipeItem={...item,kind:'pipe',size:[6,5,6]};
const oldPipeDocument={...document,items:[oldPipeItem]};
assert.deepEqual(plain(parseDocument(serializeDocument(oldPipeDocument))).items,[oldPipeItem]);
assert.ok(!Object.hasOwn(parseDocument(serializeDocument(oldPipeDocument)).items[0],'innerRadius'));
const pipeWithBore={...oldPipeItem,innerRadius:2};
assert.deepEqual(plain(parseDocument(serializeDocument({...document,items:[pipeWithBore]}))).items,[pipeWithBore]);
for(const innerRadius of [0,-1,3,4,NaN,Infinity,'2',null,undefined]){
 assert.throws(()=>validateDocument({...document,items:[{...oldPipeItem,innerRadius}]}),/Внутренний радиус/);
}
assert.throws(()=>validateDocument({...document,items:[{...item,innerRadius:0.25}]}),/Внутренний радиус/);
assert.throws(()=>validateDocument({...document,items:[{...pipeWithBore,size:[3,5,3]}]}),/Внутренний радиус/);
const sourceBody = {id:'assembly-source',name:'Assembly body',brep:'CASCADE Topology V1 test',color:'#456789',visible:true};
const orderingBody = id=>({...sourceBody,id});
const orderingState = {
 ...document.sketchModel,
 fusions:[{id:'combine',bodyId:'combined',aBodyId:'left',bBodyId:'right'}],
 bodyBooleans:[{id:'remove',bodyId:'removed',aBodyId:'other-left',bBodyId:'other-right',operation:'cut'}],
};
const orderedDocument = {
 ...document,
 exactModel:{...document.exactModel,bodies:['left','right','other-left','other-right','combined','removed'].map(orderingBody)},
 sketchModel:{...orderingState,derivedFeatureOrder:['remove','combine']},
};
const reopenedOrder = plain(parseDocument(serializeDocument(orderedDocument)));
assert.deepEqual(reopenedOrder.sketchModel.derivedFeatureOrder,['remove','combine']);
assert.throws(()=>validateDocument({...orderedDocument,schemaVersion:27}),/схему 28/);
const migratedOrder = validateDocument({...orderedDocument,schemaVersion:27,sketchModel:orderingState});
assert.ok(!Object.hasOwn(migratedOrder.sketchModel,'derivedFeatureOrder'));
for(const derivedFeatureOrder of [[],['combine'],['combine','combine'],['remove','unknown'],['remove','combine','unknown']]){
 assert.throws(()=>validateDocument({...orderedDocument,sketchModel:{...orderingState,derivedFeatureOrder}}),/порядок перестроения/);
}
const dependentOrder = {...orderedDocument.sketchModel,bodyBooleans:[
 {...orderingState.bodyBooleans[0],aBodyId:'combined'},
]};
assert.throws(()=>validateDocument({...orderedDocument,sketchModel:dependentOrder}),/учитывать их зависимости/);
console.log('PASS schema28 derived order persistence, migration, membership and dependency validation');

const {createRectangleSketch,detachMirror,pruneSketchExtrusions,removeSketch,removeSketchRevolution,validateSketchModelState} = load(path.resolve(__dirname,'../sketch/model.ts'));
const {mirrorSketch} = load(path.resolve(__dirname,'../sketch/mirror.ts'));
const capSourceSketch = createRectangleSketch('cap-source',20,20);
const rotatedDoc = {...document,schemaVersion:54,sketchModel:{...document.sketchModel,
 sketches:[{...capSourceSketch,constraintAngle:63}]}};
for (const schemaVersion of [1, 4, 47, 53]) {
 assert.throws(()=>validateDocument({...rotatedDoc,schemaVersion}),/схему 54/);
}
const savedRotated = parseDocument(serializeDocument(rotatedDoc));
assert.equal(savedRotated.schemaVersion,54);
assert.equal(savedRotated.sketchModel.sketches[0].constraintAngle,63);
assert.equal(validateDocument({...document,schemaVersion:54}).schemaVersion,47);
const mirrorSource = {...document.sketchModel,sketches:[capSourceSketch]};
const linkedMirror = mirrorSketch(mirrorSource,capSourceSketch.id,
  {axis:'line',angle:32,offset:8,name:'Linked mirror',linked:true},['mirror']);
const linkedMirrorDoc = {...document,schemaVersion:55,sketchModel:linkedMirror};
assert.equal(exportsObject.sceneSchema(document.exactModel,undefined,linkedMirror),55);
for (const schemaVersion of [1,4,5,47,54]) {
  assert.throws(()=>validateDocument({...linkedMirrorDoc,schemaVersion}),/схему 55/);
}
assert.throws(()=>validateDocument({...document,schemaVersion:54,sketchModel:{
  ...mirrorSource,sketches:[{...capSourceSketch,mirrorLink:null}],
}}),/схему 55/);
const savedMirror = parseDocument(serializeDocument(linkedMirrorDoc));
assert.equal(savedMirror.schemaVersion,55);
assert.deepEqual(plain(savedMirror.sketchModel.sketches.find(sketch=>sketch.id==='mirror').mirrorLink),
  {sourceId:capSourceSketch.id,axis:'line',angle:32,offset:8});
const detachedMirrorDoc = parseDocument(serializeDocument({
  ...linkedMirrorDoc,sketchModel:detachMirror(savedMirror.sketchModel,'mirror'),
}));
assert.equal(detachedMirrorDoc.schemaVersion,54);
assert.ok(!Object.hasOwn(detachedMirrorDoc.sketchModel.sketches.find(sketch=>sketch.id==='mirror'),'mirrorLink'));
assert.equal(validateDocument({...document,schemaVersion:55}).schemaVersion,47);
const capCutSketch = createRectangleSketch('cap-cut-profile',5,5);
const capExtrusion = {id:'source-extrusion',sketchId:capSourceSketch.id,bodyId:'cap-body',depth:-10};
const targetCap = {featureId:capExtrusion.id,role:'end-cap'};
const capCut = {id:'cap-cut',sketchId:capCutSketch.id,bodyId:'cap-cut-body',targetBodyId:capExtrusion.bodyId,depth:5,targetCap};
const capCutDocument = {
 ...document,
 exactModel:{...document.exactModel,bodies:[capExtrusion.bodyId,capCut.bodyId].map(orderingBody)},
 sketchModel:{...document.sketchModel,sketches:[capSourceSketch,capCutSketch],extrusions:[capExtrusion],cuts:[capCut]},
};
const capCutWith = patch => ({...capCutDocument,sketchModel:{...capCutDocument.sketchModel,cuts:[{...capCut,...patch}]}});
assert.equal(capCutDocument.schemaVersion,47);
const {createHole,editHole} = load(path.resolve(__dirname,'../sketch/hole.ts'));
const blindModel = createHole({...document.sketchModel,sketches:[capSourceSketch],extrusions:[capExtrusion]},
  {...targetCap,x:4,y:3,diameter:2,depth:5},{cutId:capCut.id,bodyId:capCut.bodyId,sketchId:capCutSketch.id});
const blindDoc = {...capCutDocument,schemaVersion:53,sketchModel:blindModel};
assert.equal(exportsObject.sceneSchema(blindDoc.exactModel,undefined,blindModel),53);
for (const schemaVersion of [1, 4, 5, 47, 52]) {
  assert.throws(()=>validateDocument({...blindDoc,schemaVersion}),/схему 53/);
}
const throughParams = {...targetCap,x:4,y:3,diameter:2,depth:5,through:true};
const throughModel = editHole(blindModel,capCut.id,throughParams);
const throughDoc = {...blindDoc,schemaVersion:56,sketchModel:throughModel};
assert.equal(exportsObject.sceneSchema(throughDoc.exactModel,undefined,throughModel),56);
for (const schemaVersion of [1,4,5,47,53,54,55]) {
  assert.throws(()=>validateDocument({...throughDoc,schemaVersion}),/схему 56/);
}
const savedThrough = parseDocument(serializeDocument(throughDoc));
assert.equal(savedThrough.schemaVersion,56);
const throughCut = savedThrough.sketchModel.cuts[0];
assert.equal(throughCut.depth,Math.abs(capExtrusion.depth));
assert.equal(throughCut.throughHole,true);
assert.ok(!Object.hasOwn(throughCut,'blindHole'));
for (const patch of [{throughHole:false},{blindHole:true},{targetCap:null}]) {
  assert.throws(()=>validateDocument({...throughDoc,sketchModel:{...throughModel,cuts:[{...throughCut,...patch}]}}));
}
const backToBlind = editHole(savedThrough.sketchModel,capCut.id,{...throughParams,through:false});
assert.equal(validateDocument({...throughDoc,sketchModel:backToBlind}).schemaVersion,53);
assert.equal(validateDocument({...capCutDocument,schemaVersion:56}).schemaVersion,47);
console.log('PASS schema56 through hole persistence, depth, compatibility and downgrade');
for (const through of [false,true]) {
  const sinkParams={...throughParams,through,countersink:{diameter:4,angle:90}};
  const sketchModel=editHole(blindModel,capCut.id,sinkParams);
  const sinkDoc={...throughDoc,schemaVersion:57,sketchModel};
  for (const schemaVersion of [1,47,53,56]) {
    assert.throws(()=>validateDocument({...sinkDoc,schemaVersion}),/схему 57/);
  }
  const saved=parseDocument(serializeDocument(sinkDoc));
  assert.equal(saved.schemaVersion,57);
  const [cut]=saved.sketchModel.cuts;
  assert.deepEqual(plain(cut.countersink),sinkParams.countersink);
  for (const countersink of [null,false,{}, {diameter:4,angle:'90'}, {diameter:4,angle:90,extra:true}]) {
    assert.throws(()=>validateDocument({...sinkDoc,sketchModel:{...sketchModel,cuts:[{...cut,countersink}]}}));
  }
  const {throughHole,blindHole,...unmarked}=cut;
  assert.throws(()=>validateDocument({...sinkDoc,sketchModel:{...sketchModel,cuts:[unmarked]}}),/зенковка/);
  const cleared=editHole(saved.sketchModel,cut.id,{...throughParams,through});
  assert.equal(validateDocument({...sinkDoc,sketchModel:cleared}).schemaVersion,through?56:53);
}
console.log('PASS schema57 countersink persistence, strict validation and removal');

for (const through of [false, true]) {
  const counterbore = {diameter: 4, depth: 2};
  const sketchModel = editHole(blindModel, capCut.id, {...throughParams, through, counterbore});
  const boreDoc = {...throughDoc, schemaVersion: 58, sketchModel};
  assert.equal(exportsObject.sceneSchema(boreDoc.exactModel, undefined, sketchModel), 58);
  for (const schemaVersion of [1, 47, 53, 56, 57]) {
    assert.throws(() => validateDocument({...boreDoc, schemaVersion}), /схему 58/);
  }
  const saved = parseDocument(serializeDocument(boreDoc));
  assert.equal(saved.schemaVersion, 58);
  const [cut] = saved.sketchModel.cuts;
  assert.deepEqual(plain(cut.counterbore), counterbore);
  assert.equal(Object.hasOwn(cut, through ? 'blindHole' : 'throughHole'), false);
  assert.equal(cut[through ? 'throughHole' : 'blindHole'], true);

  const withCut = candidate => ({...boreDoc, sketchModel: {...sketchModel, cuts: [candidate]}});
  const {throughHole, blindHole, targetCap: support, ...unmarked} = cut;
  assert.throws(() => validateDocument(withCut({...unmarked, targetCap: support})));
  assert.throws(() => validateDocument(withCut(unmarked)));
  assert.throws(() => validateDocument(withCut({...cut, throughHole: true, blindHole: true})));
  assert.throws(() => validateDocument(withCut({...cut, countersink: {diameter: 4, angle: 90}})));
  for (const invalid of [
    undefined, null, false, [], {}, {diameter: 4}, {depth: 2},
    {diameter: '4', depth: 2}, {diameter: 4, depth: '2'}, {diameter: 4, depth: 2, extra: true},
  ]) {
    assert.throws(() => validateDocument(withCut({...cut, counterbore: invalid})));
  }
  assert.throws(() => validateDocument({...withCut({...cut, counterbore: null}), schemaVersion: 57}), /схему 58/);

  const cleared = editHole(saved.sketchModel, cut.id, {...throughParams, through});
  const reopened = parseDocument(serializeDocument({...boreDoc, sketchModel: cleared}));
  assert.equal(reopened.schemaVersion, through ? 56 : 53);
  assert.equal(Object.hasOwn(reopened.sketchModel.cuts[0], 'counterbore'), false);
}
assert.equal(validateDocument({...capCutDocument, schemaVersion: 58}).schemaVersion, 47);
console.log('PASS schema58 counterbore persistence, strict validation and removal');
for (const through of [false,true]) {
  const thread={size:'M6',depth:3,hand:through?'left':'right'};
  const params={...throughParams,through,x:8,y:8,diameter:5,thread,counterbore:{diameter:8,depth:1}};
  const sketchModel=editHole(blindModel,capCut.id,params);
  const threadDoc={...throughDoc,schemaVersion:59,sketchModel};
  for (const schemaVersion of [1,47,53,56,57,58]) {
    assert.throws(()=>validateDocument({...threadDoc,schemaVersion}),/схему 59/);
  }
  const saved=parseDocument(serializeDocument(threadDoc));
  assert.equal(saved.schemaVersion,59);
  const [cut]=saved.sketchModel.cuts;
  assert.deepEqual(plain(cut.thread),thread);
  const withCut=candidate=>({...threadDoc,sketchModel:{...sketchModel,cuts:[candidate]}});
  for (const invalid of [undefined,null,false,[],{}, {...thread,size:'M7'}, {...thread,hand:'LH'},
    {...thread,depth:'3'}, {...thread,depth:cut.depth}, {...thread,modeled:true}]) {
    assert.throws(()=>validateDocument(withCut({...cut,thread:invalid})));
  }
  const {throughHole,blindHole,counterbore,...unmarked}=cut;
  assert.throws(()=>validateDocument(withCut(unmarked)));
  const {thread:removed,...withoutThread}=params;
  const cleared=editHole(saved.sketchModel,cut.id,withoutThread);
  assert.equal(validateDocument({...threadDoc,sketchModel:cleared}).schemaVersion,58);
}
console.log('PASS schema59 metric thread annotation validation, persistence and removal');

const savedBlindDoc = parseDocument(serializeDocument(blindDoc));
assert.equal(savedBlindDoc.schemaVersion,53);
assert.equal(savedBlindDoc.sketchModel.cuts[0].blindHole,true);
assert.equal(validateDocument({...capCutDocument,schemaVersion:53}).schemaVersion,47);
assert.deepEqual(plain(parseDocument(serializeDocument(capCutDocument))).sketchModel.cuts,[capCut]);
assert.throws(()=>parseDocument(JSON.stringify({...capCutDocument,schemaVersion:28})),/схему 29/);
const legacyCut = {id:capCut.id,sketchId:capCut.sketchId,bodyId:capCut.bodyId,targetBodyId:capCut.targetBodyId,depth:-5};
const legacyCutDocument = {...capCutDocument,schemaVersion:28,sketchModel:{...capCutDocument.sketchModel,cuts:[legacyCut]}};
assert.deepEqual(plain(parseDocument(JSON.stringify(legacyCutDocument))).sketchModel.cuts,[legacyCut]);
for(const invalid of [undefined,null,[],{featureId:capExtrusion.id},{...targetCap,faceIndex:0},{...targetCap,role:'other'},
 {...targetCap,featureId:''},{...targetCap,featureId:'missing'}]){
 assert.throws(()=>validateDocument(capCutWith({targetCap:invalid})));
}
assert.throws(()=>validateDocument(capCutWith({targetBodyId:'unrelated'})),/опора на грань/);
for(const depth of [-1,-1e-5,0,1e-6,1e6+1,NaN])assert.throws(()=>validateDocument(capCutWith({depth})));
assert.equal(validateDocument(capCutWith({depth:1e-5})).sketchModel.cuts[0].depth,1e-5);
assert.equal(validateDocument(capCutWith({depth:1e6})).sketchModel.cuts[0].depth,1e6);
assert.throws(()=>validateDocument({...capCutDocument,sketchModel:{
 ...capCutDocument.sketchModel,sketches:[capSourceSketch,{...capCutSketch,plane:'XZ'}],
}}),/опора на грань/);
const suppressedCapCutDocument = {
 ...capCutDocument,
 exactModel:document.exactModel,
 sketchModel:{...capCutDocument.sketchModel,suppressedFeatures:[capExtrusion.id,capCut.id].map(featureId=>({
  featureId,groupId:capExtrusion.id,output:{name:featureId,color:'#456789',visible:true},
 }))},
};
assert.deepEqual(plain(parseDocument(serializeDocument(suppressedCapCutDocument))).sketchModel.cuts,[capCut]);
console.log('PASS schema29 extrusion cap cut targets, validation, suppression and legacy cuts');

const rootRevolution = {id:'root-revolution',sketchId:capCutSketch.id,bodyId:'revolved-body',axis:'u',offset:-10,angle:180};
const otherExtrusion = {...capExtrusion,id:'other-extrusion',bodyId:'other-body'};
const rootState = {
 ...capCutDocument.sketchModel,
 extrusions:[capExtrusion,otherExtrusion],
 revolutions:[rootRevolution],
};
const mixedOrder = [otherExtrusion.id,rootRevolution.id,capExtrusion.id];
const rootDocument = {
 ...capCutDocument,
 exactModel:{...document.exactModel,bodies:[...capCutDocument.exactModel.bodies,orderingBody(otherExtrusion.bodyId),orderingBody(rootRevolution.bodyId)]},
 sketchModel:{...rootState,rootFeatureOrder:mixedOrder},
};
const reopenedRoots = plain(parseDocument(serializeDocument(rootDocument)));
assert.deepEqual(reopenedRoots.sketchModel,plain(rootDocument.sketchModel));
assert.throws(()=>validateDocument({...rootDocument,schemaVersion:29}),/схему 30/);
const migratedRoots = plain(parseDocument(JSON.stringify({...rootDocument,schemaVersion:29,sketchModel:rootState})));
assert.equal(migratedRoots.schemaVersion,47);
assert.deepEqual(migratedRoots.sketchModel,plain(rootState));
assert.ok(!Object.hasOwn(migratedRoots.sketchModel,'rootFeatureOrder'));
for(const rootFeatureOrder of [undefined,null,'roots',[],mixedOrder.slice(1),[...mixedOrder,'extra'],
 [capExtrusion.id,rootRevolution.id,capExtrusion.id],[capCut.id,rootRevolution.id,capExtrusion.id],
 [otherExtrusion.bodyId,rootRevolution.id,capExtrusion.id]]){
 assert.throws(()=>validateDocument({...rootDocument,sketchModel:{...rootState,rootFeatureOrder}}));
}
const prunedRoots = pruneSketchExtrusions(rootDocument.sketchModel,[capExtrusion.bodyId]);
assert.deepEqual(plain(validateSketchModelState(prunedRoots).rootFeatureOrder),mixedOrder.slice(0,2));
assert.deepEqual(plain(prunedRoots.cuts),[]);
assert.deepEqual(plain(removeSketchRevolution(rootDocument.sketchModel,rootRevolution.id).rootFeatureOrder),
 [otherExtrusion.id,capExtrusion.id]);
assert.deepEqual(plain(removeSketch(rootDocument.sketchModel,capSourceSketch.id).rootFeatureOrder),[rootRevolution.id]);
const allRootBodies = [capExtrusion.bodyId,otherExtrusion.bodyId,rootRevolution.bodyId];
assert.deepEqual(plain(validateSketchModelState(pruneSketchExtrusions(rootDocument.sketchModel,allRootBodies)).rootFeatureOrder),[]);
assert.ok(!Object.hasOwn(pruneSketchExtrusions(rootState,[capExtrusion.bodyId]),'rootFeatureOrder'));
console.log('PASS schema30 root operation order round trip, validation, schema29 cap migration and pruning');

const historyFusion = {id:'history-fusion',bodyId:'history-fused-body',aBodyId:rootRevolution.bodyId,bBodyId:capCut.bodyId};
const historyBoolean = {
 id:'history-boolean',bodyId:'history-boolean-body',aBodyId:historyFusion.bodyId,bBodyId:capExtrusion.bodyId,operation:'cut',
};
const legacyHistory = {
 ...rootDocument.sketchModel,
 fusions:[historyFusion],
 bodyBooleans:[historyBoolean],
 derivedFeatureOrder:[capCut.id,historyFusion.id,historyBoolean.id],
};
const unifiedOrder = [capExtrusion.id,capCut.id,rootRevolution.id,historyFusion.id,historyBoolean.id,otherExtrusion.id];
const unifiedHistoryDocument = {
 ...rootDocument,
 exactModel:{...rootDocument.exactModel,bodies:[
  ...rootDocument.exactModel.bodies,orderingBody(historyFusion.bodyId),orderingBody(historyBoolean.bodyId),
 ]},
 sketchModel:{...legacyHistory,featureRebuildOrder:unifiedOrder},
};
const unifiedRoundTrip = plain(parseDocument(serializeDocument(unifiedHistoryDocument)));
assert.equal(unifiedRoundTrip.schemaVersion,47);
assert.deepEqual(unifiedRoundTrip.sketchModel,plain(unifiedHistoryDocument.sketchModel));
assert.throws(()=>validateDocument({...unifiedHistoryDocument,schemaVersion:30}),/схему 31/);
assert.throws(()=>validateDocument({...document,schemaVersion:4,sketchModel:{featureRebuildOrder:[]}}),/схему 31/);
const migratedHistory = plain(parseDocument(JSON.stringify({...unifiedHistoryDocument,schemaVersion:30,sketchModel:legacyHistory})));
assert.equal(migratedHistory.schemaVersion,47);
assert.deepEqual(migratedHistory.sketchModel,plain(legacyHistory));
assert.deepEqual(plain(validateDocument({...document,sketchModel:{...document.sketchModel,featureRebuildOrder:[]}})).sketchModel.featureRebuildOrder,[]);
const withUnifiedOrder = featureRebuildOrder => ({
 ...unifiedHistoryDocument,sketchModel:{...legacyHistory,featureRebuildOrder},
});
for(const invalid of [undefined,null,'history',{},[],Array(unifiedOrder.length),unifiedOrder.slice(1),
 [...unifiedOrder,'extra'],[...unifiedOrder.slice(0,-1),capExtrusion.id],[...unifiedOrder.slice(0,-1),'unknown'],
 [...unifiedOrder.slice(0,-1),24]]){
 assert.throws(()=>validateDocument(withUnifiedOrder(invalid)));
}
assert.throws(()=>validateDocument(withUnifiedOrder([capCut.id,capExtrusion.id,...unifiedOrder.slice(2)])),/учитывать их зависимости/);
assert.throws(()=>validateDocument(withUnifiedOrder([
 capExtrusion.id,capCut.id,rootRevolution.id,historyBoolean.id,historyFusion.id,otherExtrusion.id,
])),/учитывать их зависимости/);
console.log('PASS schema31 unified rebuild order round trip, schema30 migration, membership and dependency validation');

const legacyUnifiedDocument = {...unifiedRoundTrip,schemaVersion:31};
const migratedUnifiedDocument = plain(parseDocument(JSON.stringify(legacyUnifiedDocument)));
assert.deepEqual(migratedUnifiedDocument,plain(unifiedHistoryDocument));
assert.ok(!Object.hasOwn(migratedUnifiedDocument.sketchModel,'edgeModifiers'));
for(const schemaVersion of [4,5,30,31]){
 for(const edgeModifiers of [undefined,null,[],[{id:'edge-modifier'}]]){
  assert.throws(()=>validateDocument({...document,schemaVersion,sketchModel:{...document.sketchModel,edgeModifiers}}),/схему 32/);
 }
}
console.log('PASS schema32 preserves schema31 history and rejects edge modifiers in earlier schemas');

const schema32Document = {...unifiedRoundTrip,schemaVersion:32};
const schema32SketchModel = {...schema32Document.sketchModel,edgeModifiers:[]};
const migratedSchema32 = plain(parseDocument(JSON.stringify({...schema32Document,sketchModel:schema32SketchModel})));
assert.equal(migratedSchema32.schemaVersion,47);
assert.deepEqual(migratedSchema32.sketchModel,schema32SketchModel);
assert.ok(!Object.hasOwn(migratedSchema32.sketchModel,'shellFeatures'));
for(const schemaVersion of [1,4,5,31,32]){
 for(const shellFeatures of [undefined,null,[],[{id:'shell'}]]){
  assert.throws(()=>validateDocument({
   ...schema32Document,schemaVersion,sketchModel:{...schema32Document.sketchModel,shellFeatures},
  }),/схему 33/);
 }
}
console.log('PASS schema33 preserves schema32 history and rejects shell features in earlier schemas');

const schema33SketchModel = {...schema32SketchModel,shellFeatures:[]};
const schema33Document = {...schema32Document,schemaVersion:33,sketchModel:schema33SketchModel};
const migratedSchema33 = plain(parseDocument(JSON.stringify(schema33Document)));
assert.equal(migratedSchema33.schemaVersion,47);
assert.deepEqual(migratedSchema33.sketchModel,schema33SketchModel);
assert.ok(!Object.hasOwn(migratedSchema33.sketchModel,'draftFeatures'));
for(const schemaVersion of [1,4,5,32,33]){
 for(const draftFeatures of [undefined,null,[],[{id:'draft'}]]){
  assert.throws(()=>validateDocument({
   ...schema32Document,schemaVersion,sketchModel:{...schema32SketchModel,draftFeatures},
  }),/схему 34/);
 }
}
console.log('PASS schema34 preserves schema33 history and rejects draft features in earlier schemas');

const wall = JSON.stringify([
 capExtrusion.id,capSourceSketch.id,'side',...[capSourceSketch.points[0].id,capSourceSketch.points[1].id].sort(),
]);
const cap = JSON.stringify([capExtrusion.id,capSourceSketch.id,'start-cap']);
const modifier = {id:'fillet',bodyId:'rounded',sourceBodyId:capExtrusion.bodyId,
 edgeKey:'edge:'+JSON.stringify([cap,wall].sort()),kind:'fillet',size:1};
const directModifierDocument = {
 ...capCutDocument,
 exactModel:{...capCutDocument.exactModel,bodies:[capExtrusion.bodyId,modifier.bodyId].map(orderingBody)},
 sketchModel:{...capCutDocument.sketchModel,cuts:[],edgeModifiers:[modifier]},
};
const derivedModifier = {...modifier,sourceBodyId:capCut.bodyId};
const derivedModifierDocument = {
 ...capCutDocument,
 exactModel:{...capCutDocument.exactModel,bodies:[...capCutDocument.exactModel.bodies,orderingBody(modifier.bodyId)]},
 sketchModel:{...capCutDocument.sketchModel,edgeModifiers:[derivedModifier]},
};
const directRoundTrip = plain(parseDocument(serializeDocument(directModifierDocument)));
assert.equal(directRoundTrip.schemaVersion,47);
assert.deepEqual(directRoundTrip.sketchModel.edgeModifiers,[modifier]);
for(const schemaVersion of [32,33,34]){
 assert.throws(()=>parseDocument(JSON.stringify({...directModifierDocument,schemaVersion})),/схему 35/);
 const migratedModifier = plain(parseDocument(JSON.stringify({...derivedModifierDocument,schemaVersion})));
 assert.deepEqual(migratedModifier,plain(derivedModifierDocument));
}
console.log('PASS schema35 direct extrusion modifier round trip and legacy derived modifier migration');





const occurrence = {id:'occurrence',sourceBodyId:sourceBody.id,name:'Instance',position:[1,2,3],rotation:[0,0,45]};
const assemblyDocument = {...document,exactModel:{...document.exactModel,bodies:[sourceBody]},assemblyInstances:[occurrence]};
assert.deepEqual(plain(parseDocument(serializeDocument(assemblyDocument))).assemblyInstances,[occurrence]);
const capacityInstances = Array.from({length: 1000}, (_, index) => ({
 ...occurrence,id:`occurrence-${index}`,name:`Instance ${index}`,position:[index,2,3],
}));
const capacityAssembly = {...assemblyDocument,assemblyInstances:capacityInstances};
assert.deepEqual(plain(parseDocument(serializeDocument(capacityAssembly))).assemblyInstances,capacityInstances);
const overCapacityAssembly = {...capacityAssembly,assemblyInstances:[...capacityInstances,occurrence]};
assert.throws(()=>serializeDocument(overCapacityAssembly),/до 1000 вхождений/);
assert.throws(()=>parseDocument(JSON.stringify(overCapacityAssembly)),/до 1000 вхождений/);
const markedPart = {...occurrence, designation:'УЗ-001'};
const markedAssembly = {...assemblyDocument,schemaVersion:60,assemblyInstances:[markedPart]};
assert.deepEqual(plain(parseDocument(serializeDocument(markedAssembly))).assemblyInstances,[markedPart]);
assert.equal(validateDocument(markedAssembly).schemaVersion,60);
assert.throws(()=>validateDocument({...markedAssembly,schemaVersion:59}),/схему 60/);
for(const designation of [null, ' ', 'A\nB', 'X'.repeat(201), 42]){
 assert.throws(()=>validateDocument({...markedAssembly,assemblyInstances:[{...occurrence,designation}]}));
}
const planarFollower={...occurrence,id:'planar-follower',position:[4,5,6]};
const faceReference=(item,faceIndex)=>({
 version:1,occurrenceId:item.id,sourceBodyId:item.sourceBodyId,faceIndex,
 snapshotDigest:require('node:crypto').createHash('sha256').update(sourceBody.brep).digest('hex'),
});
const planarMate={leaderId:occurrence.id,followerId:planarFollower.id,translation:[1,2,3],quaternion:[0,0,0,1],
 leaderFace:faceReference(occurrence,0),followerFace:faceReference(planarFollower,1)};
const planarDocument={...assemblyDocument,assemblyInstances:[occurrence,planarFollower],assemblyFixedMates:[planarMate]};
assert.deepEqual(plain(parseDocument(serializeDocument(planarDocument))).assemblyFixedMates,[planarMate]);
assert.throws(()=>validateDocument({...planarDocument,schemaVersion:21}),/схему 22/);
const changedPlanarSource={...sourceBody,brep:sourceBody.brep+' changed'};
assert.throws(()=>validateDocument({...planarDocument,exactModel:{...planarDocument.exactModel,bodies:[changedPlanarSource]}}),/Геометрия плоской грани изменилась/);
assert.throws(()=>validateDocument({...planarDocument,assemblyFixedMates:[{...planarMate,leaderFace:planarMate.followerFace}]}),/не соответствуют вхождениям/);
assert.throws(()=>validateDocument({...planarDocument,assemblyFixedMates:[{...planarMate,angle:30}]}),/Некорректное сопряжение/);

const {leaderFace:leaderCylinder,followerFace:followerCylinder,...coaxialPose}=planarMate;
const drivenCoaxial={...coaxialPose,coaxial:true,coaxialAxis:[0,0,1],axialOffset:0,coaxialPivot:[0,0,0],coaxialAngle:0};
const linkedCoaxial={...drivenCoaxial,cylinderFaces:{leader:leaderCylinder,follower:followerCylinder}};
const linkedCoaxialDocument={...planarDocument,schemaVersion:52,assemblyFixedMates:[linkedCoaxial]};
assert.deepEqual(plain(parseDocument(serializeDocument(linkedCoaxialDocument))),plain(linkedCoaxialDocument));
assert.throws(()=>validateDocument({...linkedCoaxialDocument,schemaVersion:51}),/схему 52/);
assert.throws(()=>validateDocument({...linkedCoaxialDocument,exactModel:{...linkedCoaxialDocument.exactModel,bodies:[changedPlanarSource]}}),/Геометрия цилиндрической грани изменилась/);
const wrongCylinderSource={...leaderCylinder,sourceBodyId:'missing'};
assert.throws(()=>validateDocument({...linkedCoaxialDocument,assemblyFixedMates:[
 {...linkedCoaxial,cylinderFaces:{...linkedCoaxial.cylinderFaces,leader:wrongCylinderSource}},
]}),/Геометрия цилиндрической грани изменилась/);
const validatedCoaxial=validateDocument(linkedCoaxialDocument).assemblyFixedMates[0];
assert.notEqual(validatedCoaxial.cylinderFaces,linkedCoaxial.cylinderFaces);
assert.notEqual(validatedCoaxial.cylinderFaces.leader,leaderCylinder);
assert.notEqual(validatedCoaxial.cylinderFaces.follower,followerCylinder);
const canonicalCoaxial=validateDocument({...linkedCoaxialDocument,assemblyFixedMates:[drivenCoaxial]});
assert.equal(canonicalCoaxial.schemaVersion,47);
assert.deepEqual(plain(canonicalCoaxial.assemblyFixedMates),[drivenCoaxial]);
console.log('PASS schema52 linked coaxial records, source validation, round trip and canonical snapshot schema');

assert.ok(!Object.hasOwn(validateDocument({...document,schemaVersion:14}),'assemblyInstances'));
assert.throws(()=>validateDocument({...assemblyDocument,schemaVersion:14}),/схему 15/);
for (const instances of [[occurrence,occurrence],[{...occurrence,sourceBodyId:'missing'}],[{...occurrence,rotation:[0,0,361]}]]) {
 assert.throws(()=>validateDocument({...assemblyDocument,assemblyInstances:instances}));
}
const detachedAssembly = validateDocument(assemblyDocument);
detachedAssembly.assemblyInstances[0].position[0]=99;
assert.equal(occurrence.position[0],1);
assert.deepEqual(plain(parseDocument(serializeDocument(document))), plain(document));
for (const value of [null, [], 42, {}, {...document,schemaVersion:exportsObject.DOCUMENT_SCHEMA_VERSION+1}, {...document,name:' '}, {...document,id:''}, {...document,modifiedAt:'bad'}, {...document,items:[item,item]}]) assert.throws(() => validateDocument(value));
const group = {id:'module',name:'Module',position:[10,0,0],rotation:[0,0,90]};
const subgroup = {id:'stage',name:'Stage',parentId:group.id,position:[2,0,0],rotation:[0,0,90]};
const nestedPart = {...occurrence,parentId:subgroup.id,position:[3,0,0],rotation:[0,0,0]};
const nested = {...assemblyDocument,assemblyGroups:[group,subgroup],assemblyInstances:[nestedPart]};
assert.deepEqual(plain(parseDocument(serializeDocument(nested))),plain(nested));
assert.ok(!Object.hasOwn(validateDocument({...assemblyDocument,schemaVersion:16}),'assemblyGroups'));
assert.throws(()=>validateDocument({...nested,schemaVersion:16}),/схему 17/);
assert.throws(()=>validateDocument({...nested,assemblyGroups:[group]}),/не найдена/);
assert.throws(()=>validateDocument({...nested,assemblyGroups:[{...group,parentId:subgroup.id},subgroup]}),/Циклическая/);
assert.throws(()=>validateDocument({...nested,assemblyGroups:[group,{...subgroup,id:occurrence.id}]}),/Invalid assembly placement/);
assert.throws(()=>validateDocument({...nested,assemblyGroups:[{...group,rotation:[0,0,0],position:[1e6,0,0]},subgroup]}),/Размещение/);
assert.throws(()=>validateDocument({...nested,schemaVersion:18,assemblyInstances:[nestedPart,{...occurrence,id:'leader'}],assemblyFixedMates:[
 {leaderId:'leader',followerId:nestedPart.id,translation:[0,0,0],quaternion:[0,0,0,1]},
]}),/схему 19/);
const {resolveAssemblyHierarchy,rebaseAssemblyPose}=load(path.join(__dirname,'assemblyHierarchy.ts'));
const hierarchy=resolveAssemblyHierarchy(nested.assemblyInstances,nested.assemblyGroups,[]);
assert.deepEqual(plain(hierarchy.paths.get(nestedPart.id)),['module','stage','occurrence']);
const world=hierarchy.world.get(nestedPart.id);
assert.ok(world.position.every((value,i)=>Math.abs(value-[7,2,0][i])<1e-9));
const rebased=rebaseAssemblyPose([...nestedPart.position,...nestedPart.rotation].map(String),hierarchy.world.get(subgroup.id),hierarchy.world.get(group.id)).map(Number);
const rebasedPart={...nestedPart,parentId:group.id,position:rebased.slice(0,3),rotation:rebased.slice(3)};
const rebasedWorld=resolveAssemblyHierarchy([rebasedPart],[group,subgroup],[]).world.get(nestedPart.id);
assert.ok(rebasedWorld.position.every((value,i)=>Math.abs(value-world.position[i])<1e-9));
assert.ok(Math.abs(Math.abs(rebasedWorld.quaternion.reduce((dot,value,i)=>dot+value*world.quaternion[i],0))-1)<1e-9);
for (const patch of [{pos:[0,1]}, {pos:[0,NaN,0]}, {pos:[0,Infinity,0]}, {size:[1,0,1]}, {size:[1,-1,1]}, {kind:'unknown'}, {color:'red'}, {visible:'yes'}, {id:' '}, {name:''}, {group:null}]) assert.throws(() => validateDocument({...document,items:[{...item,...patch}]}));
assert.throws(() => parseDocument('{bad'), /Invalid document JSON/);
assert.throws(() => parseDocument(JSON.stringify([item])), /Legacy/);
const migrated = parseDocument(JSON.stringify([item]), {id:'legacy',name:'Imported',modifiedAt:'2026-11-02T00:00:00Z'});
assert.equal(migrated.schemaVersion,47);
assert.equal(migrated.id,'legacy');
assert.deepEqual(plain(migrated.items),[item]);
assert.deepEqual(plain(parseDocument(serializeDocument(migrated))), plain(migrated));
assert.deepEqual(plain(parseDocument(JSON.stringify({format:'bendcore-demo-v1',items:[item]}),{id:'old'}).items),[item]);
assert.throws(() => parseDocument(JSON.stringify({format:'bendcore-demo-v2',items:[item]}),{id:'old'}), /Unsupported/);
assert.throws(() => parseDocument(JSON.stringify({format:'bendcore-demo-v1',items:[{}]}),{id:'old'}), /Malformed/);
assert.throws(() => createDocument('bad',' '));
const cloned = validateDocument(document);
cloned.items[0].pos[0] = 99;
cloned.items[0].size[0] = 99;
cloned.items[0].name = 'Changed';
assert.deepEqual(document.items,[item]);
console.log('PASS document schema, invalid data, clone isolation and legacy migration');

const old = {...document,schemaVersion:1};delete old.drawing;
const upgrade = parseDocument(JSON.stringify(old));
assert.equal(upgrade.schemaVersion,47);
assert.deepEqual(plain(upgrade.items),[item]);
assert.ok(upgrade.drawing.sheets.length);
assert.throws(()=>validateDocument({...document,drawing:undefined}));
assert.throws(()=>validateDocument({...document,drawing:{version:999}}));
const complex=plain(document);
complex.drawing.properties={number:'Чертёж №1',author:'李 / Иван'};
complex.drawing.dictionary=['Ø ± ½','Строка\nвторая'];
assert.deepEqual(plain(parseDocument(serializeDocument(complex))),complex);
const detached=validateDocument(complex);
detached.drawing.properties.author='Changed';
assert.equal(complex.drawing.properties.author,'李 / Иван');
console.log('PASS schema v2 drawing persistence, metadata roundtrip and v1 migration');

const {createTextEntity}=load(path.resolve(__dirname,'../drawing/model.ts'));
const entity=plain(createTextEntity('leader','Первая строка\nØ ± ½'));
entity.paragraphs[0].runs.push({text:'',field:{kind:'document',key:'number',fallback:'нет данных'},format:{bold:true,color:'#123456'}});
entity.leaders=[{id:'branch',points:[[1,2],[3,4]],shape:'polyline',arrow:'closed',arrowSize:2,landing:3}];
complex.drawing.sheets[0].entities.push(entity);
complex.drawing.templates.push({id:'template',name:'Шаблон',category:'Общее',entity:plain(entity)});
complex.drawing.revisions.push({id:'revision',name:'До изменения',createdAt:new Date().toISOString(),sheets:plain(complex.drawing.sheets)});
assert.deepEqual(plain(parseDocument(serializeDocument(complex))),complex);

let state;
const storage=new Map();
// The workspace ref survives re-renders while an asynchronous inspection is pending.
const workspaceRef={current:undefined};
const mocks={react:{useState:init=>{if(state===undefined)state=init();return [state,value=>{state=typeof value==='function'?value(state):value}];},useEffect:()=>{},useRef:()=>workspaceRef},localStorage:{getItem:key=>storage.get(key)??null}};
const {useEditorDocuments}=load(path.resolve(__dirname,'../editor/useEditorDocuments.ts'),mocks);
let hook=useEditorDocuments(()=>[item]);
const first=hook.activeId;
const initialSnapshot=hook.exportDocument();hook.markSaved(initialSnapshot);
hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,false);
hook.setDrawing(complex.drawing,'Create text');hook=useEditorDocuments(()=>[]);
assert.equal(hook.drawingHistoryCount,1);assert.equal(hook.tabs[0].dirty,true);
assert.throws(()=>hook.setDrawing({version:999}));hook=useEditorDocuments(()=>[]);assert.equal(hook.drawingHistoryCount,1);
hook.setDrawing(plain(complex.drawing));hook=useEditorDocuments(()=>[]);assert.equal(hook.drawingHistoryCount,1);
hook.drawingUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.drawingFutureCount,1);assert.equal(hook.tabs[0].dirty,false);
hook.drawingRedo();hook=useEditorDocuments(()=>[]);assert.equal(hook.drawing.sheets[0].entities.length,1);
hook.newDocument();hook=useEditorDocuments(()=>[]);assert.equal(hook.drawingHistoryCount,0);
hook.activate(first);hook=useEditorDocuments(()=>[]);assert.equal(hook.drawingHistoryCount,1);
hook.markSaved(initialSnapshot);hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,true);
state=undefined;storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:old.id,tabs:[{document:old,saved:JSON.stringify([old.name,old.items])}]}));
hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,false);assert.equal(hook.document.schemaVersion,47);
for(const dirty of [false,true]){
 state=undefined;
 const {id,name,items,drawing,modelAnnotations,exactModel,sketchModel} = legacyUnifiedDocument;
 const saved=JSON.stringify([dirty?'Earlier name':name,items,drawing,modelAnnotations,exactModel,sketchModel]);
 storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:id,tabs:[{document:legacyUnifiedDocument,saved}]}));
 hook=useEditorDocuments(()=>[]);
 assert.equal(hook.tabs[0].dirty,dirty);
 assert.deepEqual(plain(hook.document),migratedUnifiedDocument);
}
state=undefined;storage.set('bendcore-documents-v1','{corrupt');hook=useEditorDocuments(()=>[]);assert.ok(hook.recoveryError);assert.equal(storage.get('bendcore-documents-v1'),'{corrupt');
console.log('PASS drawing history, dirty guards, per-tab state, snapshot save and workspace migration');

const second=plain(hook.drawing);second.properties.title='Second operation';hook.setDrawing(second);
hook=useEditorDocuments(()=>[]);const third=plain(hook.drawing);third.properties.title='Third operation';hook.setDrawing(third);
hook=useEditorDocuments(()=>[]);hook.drawingUndo();hook=useEditorDocuments(()=>[]);hook.drawingUndo();hook=useEditorDocuments(()=>[]);
assert.notEqual(hook.drawing.properties.title,'Third operation');
hook.drawingRedo();hook=useEditorDocuments(()=>[]);assert.equal(hook.drawing.properties.title,'Second operation');
hook.drawingRedo();hook=useEditorDocuments(()=>[]);assert.equal(hook.drawing.properties.title,'Third operation');
state=undefined;storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:old.id,tabs:[{document:old,saved:JSON.stringify(['Before edit',old.items])}]}));
hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,true);
console.log('PASS consecutive drawing undo/redo and dirty v1 workspace recovery');

// Async operations retain their render's source tab and drawing snapshot.
const sourceId=hook.activeId;
const delayed=hook.setDrawing;
const sourceDrawing=plain(hook.drawing);
hook.newDocument();hook=useEditorDocuments(()=>[]);
const otherId=hook.activeId,otherDrawing=plain(hook.drawing);
const imported=plain(sourceDrawing);imported.properties.title='Delayed import';
delayed(imported);hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.drawing),otherDrawing);
assert.equal(hook.drawingHistoryCount,0);
hook.activate(sourceId);hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.drawing),sourceDrawing);
const olderSetter=hook.setDrawing;
const newer=plain(hook.drawing);newer.properties.title='Newer edit';
hook.setDrawing(newer);hook=useEditorDocuments(()=>[]);
const historyCount=hook.drawingHistoryCount;
olderSetter(imported);hook=useEditorDocuments(()=>[]);
assert.equal(hook.drawing.properties.title,'Newer edit');
assert.equal(hook.drawingHistoryCount,historyCount);
// Closing a source document also invalidates its outstanding callback.
const closedSetter=hook.setDrawing;hook.close(sourceId);hook=useEditorDocuments(()=>[]);
assert.equal(hook.activeId,otherId);closedSetter(imported);hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.drawing),otherDrawing);
console.log('PASS async drawing guards: tab switch, closed source and stale same-document callbacks');

const {defaultDimensionDefinition,defaultDimensionStyle}=load(path.resolve(__dirname,'../drawing/dimensions/defaults.ts'));
const dimensionDoc=plain(createDocument('dimension-doc','Размеры'));
const dd=defaultDimensionDefinition('aligned');
dd.refs=[{point:[0,0]},{point:[3,4]}];
const dimensionEntity=plain(createTextEntity('symbol','not-a-source-cache'));
dimensionEntity.dimension=plain(dd);
dimensionDoc.drawing.sheets[0].entities=[dimensionEntity];
dimensionDoc.drawing.dimensionStyles=[plain(defaultDimensionStyle())];
assert.deepEqual(plain(parseDocument(serializeDocument(dimensionDoc))),dimensionDoc);
for(const mutate of [
 doc=>doc.drawing.sheets[0].entities[0].dimension.version=2,
 doc=>doc.drawing.sheets[0].entities[0].dimension.mode='driving',
 doc=>doc.drawing.sheets[0].entities[0].dimension.unknown=true,
 doc=>doc.drawing.sheets[0].entities[0].dimension.refs=[{entityId:'line',point:[0,0]}],
 doc=>doc.drawing.dimensionStyles.push(plain(doc.drawing.dimensionStyles[0])),
 doc=>doc.drawing.dimensionStyles[0].arrow='future',
 doc=>doc.drawing.sheets[0].entities[0].dimension.format.unit='future',
 doc=>doc.drawing.sheets[0].entities[0].dimension.format.precision=Infinity,
]){const bad=plain(dimensionDoc);mutate(bad);assert.throws(()=>serializeDocument(bad));}
const arcDoc=plain(createDocument('arc-doc'));
const arc=plain(createTextEntity('geometry',''));arc.geometry={type:'arc',radius:15,startAngle:0,endAngle:90,clockwise:false};
arcDoc.drawing.sheets[0].entities=[arc];assert.deepEqual(plain(parseDocument(serializeDocument(arcDoc))),arcDoc);
for(const patch of [{radius:0},{radius:NaN},{startAngle:Infinity},{endAngle:'90'},{clockwise:'false'},{unknown:true}]){const bad=plain(arcDoc);Object.assign(bad.drawing.sheets[0].entities[0].geometry,patch);assert.throws(()=>serializeDocument(bad));}
const {plainText}=load(path.resolve(__dirname,'../drawing/model.ts'));
const {diagnoseDrawing}=load(path.resolve(__dirname,'../drawing/diagnostics.ts'));
assert.equal(plainText(dimensionEntity,dimensionDoc.drawing),'5');
const broken=plain(dimensionDoc);const brokenEntity=broken.drawing.sheets[0].entities[0];brokenEntity.dimension.refs=[{entityId:'missing',anchor:'start'},{entityId:'missing',anchor:'end'}];
brokenEntity.annotation={type:'dimension',fields:{value:'123456'}};
assert.equal(plainText(brokenEntity,broken.drawing),'⟦нет источника⟧');
assert.ok(diagnoseDrawing(broken.drawing).some(d=>d.entityId===brokenEntity.id&&d.code==='dimension-source'&&d.severity==='error'));
const wrongType=plain(dimensionDoc);const textSource=plain(createTextEntity('text','Not geometry'));wrongType.drawing.sheets[0].entities.push(textSource);wrongType.drawing.sheets[0].entities[0].dimension.refs=[{entityId:textSource.id}];
assert.ok(diagnoseDrawing(wrongType.drawing).some(d=>d.code==='dimension-source'));
const frozen=plain(dimensionDoc);const frozenEntity=frozen.drawing.sheets[0].entities[0];frozenEntity.dimension.frozen={value:5,unit:'mm',points:[[0,0],[3,4]]};frozenEntity.dimension.manualText='Ручной размер';
const issues=diagnoseDrawing(frozen.drawing);assert.ok(issues.some(d=>d.code==='dimension-manual-override'));assert.ok(issues.some(d=>d.code==='dimension-frozen'));
console.log('PASS native dimension roundtrip, strict future schemas, arc persistence and source diagnostics');

const detachedFrozen=plain(frozen);detachedFrozen.drawing.sheets[0].entities[0].dimension.refs=[];assert.deepEqual(plain(parseDocument(serializeDocument(detachedFrozen))),detachedFrozen);

// Native v3 requires annotation state; old versions migrate without losing drawing/items.
assert.equal(document.schemaVersion,47);
assert.deepEqual(plain(document.modelAnnotations),{version:1,annotations:[]});
const v2=plain(complex);v2.schemaVersion=2;delete v2.modelAnnotations;
const fromV2=plain(parseDocument(JSON.stringify(v2)));
assert.deepEqual(fromV2.items,v2.items);assert.deepEqual(fromV2.drawing,v2.drawing);
assert.deepEqual(fromV2.modelAnnotations,{version:1,annotations:[]});
assert.throws(()=>validateDocument({...document,modelAnnotations:undefined}));
assert.throws(()=>validateDocument({...document,modelAnnotations:{version:2,annotations:[]}}));
assert.throws(()=>validateDocument({...document,modelAnnotations:{version:1,annotations:[{}]}}));
for(const dirty of [false,true]){
 state=undefined;storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:v2.id,tabs:[{document:v2,saved:JSON.stringify([dirty?'Unsaved name':v2.name,v2.items,v2.drawing])}]}));
 hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,dirty);assert.equal(hook.document.schemaVersion,47);
}
state=undefined;storage.clear();hook=useEditorDocuments(()=>[item]);
const sceneId=hook.activeId;
hook.markSaved(hook.exportDocument());hook=useEditorDocuments(()=>[]);
const changedItems=plain(hook.items);changedItems[0].name='Scene change';
hook.changeScene(changedItems,'Rename');hook=useEditorDocuments(()=>[]);
assert.equal(hook.modelHistoryCount,1);assert.equal(hook.tabs[0].dirty,true);
hook.changeScene(plain(changedItems));hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,1);
assert.throws(()=>hook.changeScene([{...item,size:[0,1,1]}]));hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,1);
hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.items[0].name,item.name);assert.equal(hook.tabs[0].dirty,false);
hook.modelRedo();hook=useEditorDocuments(()=>[]);assert.equal(hook.items[0].name,'Scene change');
const staleScene=hook.changeScene;hook.newDocument();hook=useEditorDocuments(()=>[]);
const destinationId=hook.activeId;staleScene([item]);hook=useEditorDocuments(()=>[]);assert.equal(hook.items.length,0);assert.equal(hook.modelHistoryCount,0);
hook.activate(sceneId);hook=useEditorDocuments(()=>[]);
const staleSceneSameTab=hook.changeScene;hook.changeScene([{...item,name:'Newer scene'}]);hook=useEditorDocuments(()=>[]);
staleSceneSameTab([item]);hook=useEditorDocuments(()=>[]);assert.equal(hook.items[0].name,'Newer scene');
console.log('PASS schema3 strict native annotation state, v2 fingerprint migration and guarded scene history');

const annotationCore=load(path.resolve(__dirname,'../modelAnnotations/model.ts'));
const note=annotationCore.createModelAnnotation('note-1',item.id);note.text='Контроль Ø ±\n第二行';note.orientation='XZ';
const notes={version:1,annotations:[note]};
const annotated=plain(createDocument('annotations-doc'));annotated.items=[plain(item)];annotated.modelAnnotations=plain(notes);
assert.deepEqual(plain(parseDocument(serializeDocument(annotated))),annotated);
const cloneNotes=validateDocument(annotated);cloneNotes.modelAnnotations.annotations[0].anchor.point[0]=42;cloneNotes.modelAnnotations.annotations[0].text='Changed';
assert.equal(annotated.modelAnnotations.annotations[0].anchor.point[0],0);assert.equal(annotated.modelAnnotations.annotations[0].text,note.text);
assert.throws(()=>validateDocument({...annotated,modelAnnotations:{...notes,annotations:[note,note]}}));
const missingReference=plain(annotated);missingReference.items=[];
assert.deepEqual(plain(parseDocument(serializeDocument(missingReference))).modelAnnotations,plain(notes));
assert.equal(annotationCore.resolveModelAnnotation(note,[]).status,'missing');

// Unified history interleaves note changes, geometry changes and source deletion.
state=undefined;storage.clear();hook=useEditorDocuments(()=>[item]);
hook.markSaved(hook.exportDocument());hook=useEditorDocuments(()=>[]);
const originalSaved=hook.exportDocument();
hook.setModelAnnotations(notes);hook=useEditorDocuments(()=>[]);
assert.equal(hook.modelHistoryCount,1);assert.equal(hook.tabs[0].dirty,true);
note.text='Mutated caller';assert.notEqual(hook.modelAnnotations.annotations[0].text,note.text);
const retainedNoteText=hook.modelAnnotations.annotations[0].text;
const beforeNotesNoop=hook.modelHistoryCount;hook.setModelAnnotations(plain(hook.modelAnnotations));hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,beforeNotesNoop);
assert.throws(()=>hook.setModelAnnotations({version:1,annotations:[{}]}));hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,1);
const moved=plain(hook.items);moved[0].pos=[4,5,6];hook.changeScene(moved);hook=useEditorDocuments(()=>[]);
assert.equal(hook.modelHistoryCount,2);assert.deepEqual(plain(hook.items[0].pos),[4,5,6]);
hook.changeScene([]);hook=useEditorDocuments(()=>[]);assert.equal(hook.modelAnnotations.annotations.length,1);assert.equal(hook.modelHistoryCount,3);
hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.deepEqual(plain(hook.items[0].pos),[4,5,6]);assert.equal(hook.modelAnnotations.annotations[0].text,retainedNoteText);
hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.deepEqual(plain(hook.items[0].pos),item.pos);assert.equal(hook.modelAnnotations.annotations.length,1);
hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.modelAnnotations.annotations.length,0);assert.equal(hook.tabs[0].dirty,false);
hook.modelRedo();hook=useEditorDocuments(()=>[]);assert.equal(hook.modelAnnotations.annotations.length,1);
hook.modelRedo();hook=useEditorDocuments(()=>[]);assert.deepEqual(plain(hook.items[0].pos),[4,5,6]);
hook.modelRedo();hook=useEditorDocuments(()=>[]);assert.equal(hook.items.length,0);assert.equal(hook.modelAnnotations.annotations.length,1);
// Drawing history does not enter model chronology.
const modelCount=hook.modelHistoryCount;const drawingUpdate=plain(hook.drawing);drawingUpdate.properties.title='Drawing only';hook.setDrawing(drawingUpdate);hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,modelCount);assert.equal(hook.drawingHistoryCount,1);
hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.drawing.properties.title,'Drawing only');
hook.drawingUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.modelAnnotations.annotations.length,1);assert.deepEqual(plain(hook.items[0].pos),[4,5,6]);
// Source tab, source note revision AND scene item revision protect asynchronous results.
const annotationTab=hook.activeId,oldAnnotationSetter=hook.setModelAnnotations;
const annotationBefore=plain(hook.modelAnnotations);
hook.newDocument();hook=useEditorDocuments(()=>[]);const emptyAnnotationTab=hook.activeId;
oldAnnotationSetter({version:1,annotations:[]});hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,0);assert.equal(hook.modelAnnotations.annotations.length,0);
hook.activate(annotationTab);hook=useEditorDocuments(()=>[]);assert.deepEqual(plain(hook.modelAnnotations),annotationBefore);
const staleAfterGeometry=hook.setModelAnnotations;hook.changeScene([{...item,name:'More recent scene'}]);hook=useEditorDocuments(()=>[]);
staleAfterGeometry({version:1,annotations:[]});hook=useEditorDocuments(()=>[]);assert.equal(hook.modelAnnotations.annotations.length,1);
const staleAfterNotes=hook.setModelAnnotations;const revisedNotes=plain(hook.modelAnnotations);revisedNotes.annotations[0].text='Newer annotation';hook.setModelAnnotations(revisedNotes);hook=useEditorDocuments(()=>[]);
staleAfterNotes({version:1,annotations:[]});hook=useEditorDocuments(()=>[]);assert.equal(hook.modelAnnotations.annotations[0].text,'Newer annotation');
const staleSceneAfterNotes=hook.changeScene;const revisedAgain=plain(hook.modelAnnotations);revisedAgain.annotations[0].color='#ffffff';hook.setModelAnnotations(revisedAgain);hook=useEditorDocuments(()=>[]);
staleSceneAfterNotes([]);hook=useEditorDocuments(()=>[]);assert.equal(hook.items.length,1);
const closedNoteSetter=hook.setModelAnnotations;hook.close(annotationTab);hook=useEditorDocuments(()=>[]);assert.equal(hook.activeId,emptyAnnotationTab);
closedNoteSetter(revisedAgain);hook=useEditorDocuments(()=>[]);assert.equal(hook.modelAnnotations.annotations.length,0);
// Saved markers for v3 remain content-sensitive; stale exports cannot clear new note edits.
state=undefined;storage.clear();hook=useEditorDocuments(()=>[item]);hook.markSaved(hook.exportDocument());hook=useEditorDocuments(()=>[]);const oldNoteSave=hook.exportDocument();hook.setModelAnnotations(notes);hook=useEditorDocuments(()=>[]);hook.markSaved(oldNoteSave);hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,true);
console.log('PASS schema3 annotation Unicode/source persistence, mixed scene-note undo/redo, clone/no-op/invalid guards, drawing independence and stale-tab/revision protection');

// Finite component and offset values can still overflow after resolving the anchor.
const extremeNote=annotationCore.createModelAnnotation('extreme',item.id);extremeNote.anchor.point=[Number.MAX_VALUE,0,0];extremeNote.offset=[Number.MAX_VALUE,0,0];
const extremeScene=plain(annotated);extremeScene.modelAnnotations={version:1,annotations:[extremeNote]};
assert.throws(()=>serializeDocument(extremeScene),/конечным/);
state=undefined;storage.clear();hook=useEditorDocuments(()=>[item]);const beforeExtreme=hook.exportDocument().json;
assert.throws(()=>hook.setModelAnnotations(extremeScene.modelAnnotations),/конечным/);hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,0);assert.equal(hook.exportDocument().json,beforeExtreme);
const safeAtOrigin=plain(extremeNote);safeAtOrigin.anchor.point=[Number.MAX_VALUE,0,0];safeAtOrigin.offset=[0,0,0];hook.setModelAnnotations({version:1,annotations:[safeAtOrigin]});hook=useEditorDocuments(()=>[]);
const priorCount=hook.modelHistoryCount;const hugePosition=plain(item);hugePosition.pos=[Number.MAX_VALUE,1,0];assert.throws(()=>hook.changeScene([hugePosition]),/конечным/);hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,priorCount);assert.deepEqual(plain(hook.items[0].pos),item.pos);
// A missing source is preserved even if its unresolved local values would overflow together.
const unresolved=plain(extremeScene);unresolved.items=[];assert.deepEqual(plain(parseDocument(serializeDocument(unresolved))).modelAnnotations,plain(extremeScene.modelAnnotations));
console.log('PASS combined scene annotation overflow rejected before persistence/history while unresolved sources remain repairable');

// Actual OCCT 5.15.0 makeBox(10,20,30), verified fromBREP/isValid/volume=6000.
const legacyBox=require('../../tests/fixtures/occt-5.15-box.json');
const boxBrep=legacyBox.brep;
const exactCore=load(path.resolve(__dirname,'../kernel/model.ts'));
const exact=plain(exactCore.createExactModelState());exact.bodies=[{...legacyBox}];
const exactDocument={...document,exactModel:exact};
assert.deepEqual(plain(parseDocument(serializeDocument(exactDocument))),plain(exactDocument));
assert.equal(exact.kernelVersion,'5.27.0');
const legacyExactDocument={...exactDocument,exactModel:{...exact,kernelVersion:'5.15.0'}};
assert.deepEqual(plain(parseDocument(JSON.stringify(legacyExactDocument))),plain(exactDocument));
assert.deepEqual(plain(parseDocument(serializeDocument(legacyExactDocument))),plain(exactDocument));
for(const kernelVersion of ['5.14.0','5.16.0','5.26.0','5.28.0',undefined]){
 assert.throws(()=>validateDocument({...exactDocument,exactModel:{...exact,kernelVersion}}),/Неподдерживаемая версия ядра/);
}
const cloneExact=validateDocument(exactDocument);cloneExact.exactModel.bodies[0].name='Changed';assert.equal(exact.bodies[0].name,'Exact box');
for(const schemaVersion of [4,exactDocument.schemaVersion])for(const dirty of [false,true]){
 state=undefined;storage.clear();
 const legacy=plain({...legacyExactDocument,schemaVersion});
 const saved=[legacy.name,legacy.items,legacy.drawing,legacy.modelAnnotations,plain(legacy.exactModel)];
 if(schemaVersion!==4)saved.push(legacy.sketchModel);
 if(dirty)legacy.exactModel.bodies[0].name='Unsaved body name';
 storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:legacy.id,tabs:[{document:legacy,saved:JSON.stringify(saved)}]}));
 hook=useEditorDocuments(()=>[]);
 assert.equal(hook.document.schemaVersion,exactDocument.schemaVersion);
 assert.equal(hook.exactModel.kernelVersion,'5.27.0');
 assert.deepEqual(plain(hook.exactModel.bodies),legacy.exactModel.bodies);
 assert.equal(hook.tabs[0].dirty,dirty);
 hook.setExactModel({...hook.exactModel,bodies:[]});
 hook=useEditorDocuments(()=>[]);
 assert.equal(hook.tabs[0].dirty,true);
 hook.modelUndo();
 hook=useEditorDocuments(()=>[]);
 assert.deepEqual(plain(hook.exactModel.bodies),legacy.exactModel.bodies);
 assert.equal(hook.tabs[0].dirty,dirty);
}
console.log('PASS OCCT 5.15 native preservation, explicit version validation, recovery fingerprints and Undo after migration');
assert.throws(()=>validateDocument({...document,exactModel:undefined}));
for(const invalid of [{...exact,units:'inch'},{...exact,version:2},{...exact,bodies:[exact.bodies[0],exact.bodies[0]]},{...exact,bodies:[{...exact.bodies[0],brep:'not BREP'}]}])assert.throws(()=>validateDocument({...document,exactModel:invalid}));
for(const version of [1,2,3])for(const dirty of [false,true]){
 const legacyDoc=plain(exactDocument);legacyDoc.schemaVersion=version;delete legacyDoc.exactModel;
 if(version<3)delete legacyDoc.modelAnnotations;if(version===1)delete legacyDoc.drawing;
 const migratedDoc=parseDocument(JSON.stringify(legacyDoc));assert.deepEqual(plain(migratedDoc.exactModel),plain(exactCore.createExactModelState()));assert.deepEqual(plain(migratedDoc.items),[item]);
 const saved=[dirty?'Unsaved title':legacyDoc.name,legacyDoc.items];if(version>=2)saved.push(legacyDoc.drawing);if(version>=3)saved.push(legacyDoc.modelAnnotations);
 state=undefined;storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:legacyDoc.id,tabs:[{document:legacyDoc,saved:JSON.stringify(saved)}]}));hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,dirty);
}
state=undefined;storage.clear();hook=useEditorDocuments(()=>[item]);hook.markSaved(hook.exportDocument());hook=useEditorDocuments(()=>[]);
const exactTab=hook.activeId;hook.setExactModel(exact);hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,1);assert.equal(hook.tabs[0].dirty,true);
exact.bodies[0].name='Caller mutation';assert.equal(hook.exactModel.bodies[0].name,'Exact box');
hook.setExactModel(plain(hook.exactModel));hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,1);
assert.throws(()=>hook.setExactModel({...hook.exactModel,units:'inch'}));assert.equal(hook.modelHistoryCount,1);
const staleExact=hook.setExactModel;const staleItems=hook.changeScene;const staleNotes=hook.setModelAnnotations;
const newerExact=plain(hook.exactModel);newerExact.bodies[0].name='New exact';hook.setExactModel(newerExact);hook=useEditorDocuments(()=>[]);
staleExact(exactCore.createExactModelState());staleItems([]);staleNotes({version:1,annotations:[]});hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies[0].name,'New exact');assert.equal(hook.items.length,1);assert.equal(hook.modelHistoryCount,2);
hook.changeScene([]);hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies[0].name,'New exact');
hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.items.length,1);hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies[0].name,'Exact box');hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies.length,0);assert.equal(hook.tabs[0].dirty,false);
hook.modelRedo();hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies.length,1);
const lateTab=hook.setExactModel;hook.newDocument();hook=useEditorDocuments(()=>[]);lateTab(newerExact);hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies.length,0);hook.activate(exactTab);hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies[0].name,'Exact box');
const beforeScene=hook.setExactModel;hook.changeScene([]);hook=useEditorDocuments(()=>[]);beforeScene(newerExact);hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies[0].name,'Exact box');
console.log('PASS schema4 real BREP roundtrip, syntactic rejection, legacy clean/dirty migration, unified exact history and stale exact/scene/tab guards');
const delayedExactAfterNote=hook.setExactModel;
const independentNote={id:'world-exact-note',text:'Note',anchor:{kind:'world',point:[0,0,0]},offset:[1,1,0],orientation:'screen',fontSize:.18,color:'#176b9c',visible:true,leader:true};
hook.setModelAnnotations({version:1,annotations:[independentNote]});hook=useEditorDocuments(()=>[]);delayedExactAfterNote(newerExact);hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies[0].name,'Exact box');assert.equal(hook.modelAnnotations.annotations.length,1);
const drawingIndependent=plain(hook.drawing);drawingIndependent.properties.title='Independent drawing';hook.setDrawing(drawingIndependent);hook=useEditorDocuments(()=>[]);hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.modelAnnotations.annotations.length,0);assert.equal(hook.drawing.properties.title,'Independent drawing');assert.equal(hook.exactModel.bodies[0].name,'Exact box');
const delayedClosedExact=hook.setExactModel;hook.close(exactTab);hook=useEditorDocuments(()=>[]);delayedClosedExact(newerExact);hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies.length,0);
console.log('PASS exact revision guards after annotation edits/closed source and independent drawing undo');

const sketchCore=load(path.resolve(__dirname,'../sketch/model.ts'));
const sketchState={version:1,units:'mm',sketches:[{id:'sketch',name:'Rectangle',plane:'XY',origin:[0,0,0],points:[{id:'p1',x:0,y:0},{id:'p2',x:10,y:0},{id:'p3',x:10,y:20},{id:'p4',x:0,y:20}],closed:true,constraints:[{id:'horizontal',kind:'horizontal',a:'p1',b:'p2'},{id:'vertical',kind:'vertical',a:'p2',b:'p3'}]}],extrusions:[{id:'extrusion',sketchId:'sketch',bodyId:'solid',depth:30}]};
const sourceDocument={...exactDocument,sketchModel:sketchState};
assert.deepEqual(plain(parseDocument(serializeDocument(sourceDocument))),plain(sourceDocument));
assert.throws(()=>validateDocument({...sourceDocument,sketchModel:undefined}));
assert.throws(()=>validateDocument({...sourceDocument,sketchModel:{...sketchState,version:2}}));
assert.throws(()=>validateDocument({...sourceDocument,exactModel:exactCore.createExactModelState()}));
const detachedSource=validateDocument(sourceDocument);detachedSource.sketchModel.sketches[0].points[0].x=99;assert.equal(sketchState.sketches[0].points[0].x,0);
const v4Source=plain(sourceDocument);v4Source.schemaVersion=4;delete v4Source.sketchModel;
const v4Migrated=parseDocument(JSON.stringify(v4Source));assert.deepEqual(plain(v4Migrated.exactModel),plain(v4Source.exactModel));assert.deepEqual(plain(v4Migrated.sketchModel),plain(sketchCore.createSketchModelState()));
for(const dirty of [false,true]){
 state=undefined;storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:v4Source.id,tabs:[{document:v4Source,saved:JSON.stringify([dirty?'Unsaved':v4Source.name,v4Source.items,v4Source.drawing,v4Source.modelAnnotations,v4Source.exactModel])}]}));hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,dirty);
}
state=undefined;storage.clear();hook=useEditorDocuments(()=>[item]);hook.markSaved(hook.exportDocument());hook=useEditorDocuments(()=>[]);
const sketchTab=hook.activeId;hook.setSketchModel(sketchState,sourceDocument.exactModel,'Extrude');hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,1);assert.equal(hook.sketchModel.extrusions.length,1);assert.equal(hook.exactModel.bodies.length,1);
const staleBeforeSketch=hook.setExactModel,staleSketch=hook.setSketchModel,staleSceneBeforeSketch=hook.changeScene;
const editedSketch=plain(hook.sketchModel);editedSketch.sketches[0].name='Renamed source';hook.setSketchModel(editedSketch,hook.exactModel);hook=useEditorDocuments(()=>[]);
staleBeforeSketch(exactCore.createExactModelState());staleSketch(sketchState,sourceDocument.exactModel);staleSceneBeforeSketch([]);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.sketches[0].name,'Renamed source');assert.equal(hook.items.length,1);assert.equal(hook.exactModel.bodies.length,1);
assert.throws(()=>hook.setSketchModel(editedSketch,exactCore.createExactModelState()));assert.equal(hook.modelHistoryCount,2);
hook.setExactModel(exactCore.createExactModelState(),'Delete body');hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.extrusions.length,0);assert.equal(hook.sketchModel.sketches.length,1);assert.equal(hook.exactModel.bodies.length,0);assert.equal(hook.modelHistoryCount,3);
hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies.length,1);assert.equal(hook.sketchModel.extrusions.length,1);hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.sketches[0].name,'Rectangle');hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.sketches.length,0);assert.equal(hook.exactModel.bodies.length,0);assert.equal(hook.tabs[0].dirty,false);
hook.modelRedo();hook=useEditorDocuments(()=>[]);const delayedSketchTab=hook.setSketchModel;hook.newDocument();hook=useEditorDocuments(()=>[]);delayedSketchTab(editedSketch,sourceDocument.exactModel);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.sketches.length,0);hook.activate(sketchTab);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.sketches[0].name,'Rectangle');
console.log('PASS schema5 sketch+real BREP roundtrip, v4 saved migrations, atomic source/body undo, deletion pruning and stale sketch revisions/tabs');
const changedOwned=plain(hook.exactModel);changedOwned.bodies[0].brep+='\n';assert.throws(()=>hook.setExactModel(changedOwned),/эскиз/);
const visibleOwned=plain(hook.exactModel);visibleOwned.bodies[0].visible=false;hook.setExactModel(visibleOwned);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.extrusions.length,1);assert.equal(hook.exactModel.bodies[0].visible,false);
const independentExact=plain(hook.exactModel);independentExact.bodies.push({...independentExact.bodies[0],id:'boolean-result',name:'Independent result'});hook.setExactModel(independentExact);hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies.length,2);assert.equal(hook.sketchModel.extrusions.length,1);
const oldSketchWrite=hook.setSketchModel;hook.setModelAnnotations({version:1,annotations:[independentNote]});hook=useEditorDocuments(()=>[]);oldSketchWrite(editedSketch,sourceDocument.exactModel);hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies.length,2);assert.equal(hook.modelAnnotations.annotations.length,1);assert.equal(hook.sketchModel.sketches[0].name,'Rectangle');
const sourceCopy=plain(hook.sketchModel),exactCopy=plain(hook.exactModel);sourceCopy.sketches[0].name='Detached input';hook.setSketchModel(sourceCopy,exactCopy);hook=useEditorDocuments(()=>[]);sourceCopy.sketches[0].points[0].x=999;exactCopy.bodies.length=0;assert.equal(hook.sketchModel.sketches[0].points[0].x,0);assert.equal(hook.exactModel.bodies.length,2);
console.log('PASS owned BREP protection, independent bodies, note-revision guard and detached atomic sketch/exact inputs');
const badSource=plain(hook.sketchModel);badSource.sketches[0].constraints.push({id:'broken',kind:'horizontal',a:'missing-point',b:'p1'});
const beforeBadSource=hook.exportDocument().json,beforeBadSourceHistory=hook.modelHistoryCount;
assert.throws(()=>validateDocument({...hook.document,sketchModel:badSource}));assert.throws(()=>hook.setSketchModel(badSource,hook.exactModel));hook=useEditorDocuments(()=>[]);assert.equal(hook.exportDocument().json,beforeBadSource);assert.equal(hook.modelHistoryCount,beforeBadSourceHistory);

// Actual OCCT5.15 cylinder r5/h12, verified isValid/fromBREP and volume300π.
const cylinderBrep="\nCASCADE Topology V3, (c) Open Cascade\nLocations 0\nCurve2ds 6\n1 0 12 1 0 \n2 0 0 1 0 -0 1 5\n1 6.2831853071795862 -0 0 1 \n1 0 -0 0 1 \n1 0 0 1 0 \n2 0 0 1 0 -0 1 5\nCurves 3\n2 0 0 12 0 0 1 1 0 -0 -0 1 0 5\n1 5 -1.2246467991473533e-15 0 0 0 1 \n2 0 0 0 0 0 1 1 0 -0 -0 1 0 5\nPolygon3D 0\nPolygonOnTriangulations 0\nSurfaces 3\n2 0 0 0 0 0 1 1 0 0 0 1 0 5\n1 0 0 12 0 0 1 1 0 0 0 1 0 \n1 0 0 0 0 0 1 1 0 0 0 1 0 \nTriangulations 0\n\nTShapes 13\nVe\n1e-07\n5 -1.22464679914735e-15 12\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  1 0 0 6.28318530717959\n2  1 1 0 0 6.28318530717959\n2  2 2 0 0 6.28318530717959\n0\n\n0101000\n+13 0 -13 0 *\nVe\n1e-07\n5 -1.22464679914735e-15 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  2 0 0 12\n3  3 4CN 1 0 0 12\n0\n\n0101000\n-13 0 +11 0 *\nEd\n 1e-07 1 1 0\n1  3 0 0 6.28318530717959\n2  5 1 0 0 6.28318530717959\n2  6 3 0 0 6.28318530717959\n0\n\n0101000\n+11 0 -11 0 *\nWi\n\n0101100\n-12 0 +10 0 +9 0 -10 0 *\nFa\n0  1e-07 1 0\n\n0111000\n+8 0 *\nWi\n\n0101100\n+12 0 *\nFa\n0  1e-07 2 0\n\n0111000\n+6 0 *\nWi\n\n0101100\n-9 0 *\nFa\n0  1e-07 3 0\n\n0111000\n-4 0 *\nSh\n\n0101100\n+7 0 +5 0 -3 0 *\nSo\n\n1100000\n+2 0 *\n\n+1 0 ";
const curvedSources={version:1,units:'mm',sketches:[{id:'circle-source',name:'Circle',plane:'XY',origin:[0,0,0],closed:true,points:[{id:'center',x:0,y:0},{id:'rim',x:5,y:0}],constraints:[{id:'radius',kind:'distance',a:'center',b:'rim',value:5}],geometry:{kind:'circle',center:'center',rim:'rim'}},{id:'arc-source',name:'Arc',plane:'XZ',origin:[1,2,3],closed:false,points:[{id:'c',x:0,y:0},{id:'a',x:5,y:0},{id:'b',x:0,y:5}],constraints:[{id:'equal',kind:'equal-length',a:'c',b:'a',c:'c',d:'b'}],geometry:{kind:'arc',center:'c',start:'a',end:'b',ccw:true}}],extrusions:[{id:'cylinder-feature',sketchId:'circle-source',bodyId:'cylinder',depth:12}]};
const cylinderExact=plain(exactCore.createExactModelState());cylinderExact.bodies=[{id:'cylinder',name:'Real cylinder',brep:cylinderBrep,color:'#124abc',visible:true}];
const curvedDoc={...document,sketchModel:curvedSources,exactModel:cylinderExact};
assert.deepEqual(plain(parseDocument(serializeDocument(curvedDoc))),plain(curvedDoc));
const clonedCurves=validateDocument(curvedDoc);clonedCurves.sketchModel.sketches[0].geometry.rim='changed';assert.equal(curvedSources.sketches[0].geometry.rim,'rim');
for(const patch of [{kind:'circle',center:'center',rim:'missing'},{kind:'circle',center:'center',rim:'rim',extra:true},{kind:'arc',center:'center',start:'rim',end:'rim',ccw:'yes'}]){const bad=plain(curvedDoc);bad.sketchModel.sketches[0].geometry=patch;assert.throws(()=>validateDocument(bad));}
const old5=plain(validateDocument(sourceDocument));old5.schemaVersion=5;assert.ok(!Object.hasOwn(old5.sketchModel.sketches[0],'geometry'));
const migrated5=plain(parseDocument(JSON.stringify(old5)));assert.equal(migrated5.schemaVersion,47);assert.deepEqual(migrated5.sketchModel,old5.sketchModel);assert.deepEqual(migrated5.exactModel,old5.exactModel);
for(const dirty of [false,true]){state=undefined;const marker=[dirty?'Unsaved legacy':old5.name,old5.items,old5.drawing,old5.modelAnnotations,old5.exactModel,old5.sketchModel];storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:old5.id,tabs:[{document:old5,saved:JSON.stringify(marker)}]}));hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,dirty);assert.ok(!Object.hasOwn(hook.sketchModel.sketches[0],'geometry'));}
state=undefined;storage.clear();hook=useEditorDocuments(()=>[item]);hook.markSaved(hook.exportDocument());hook=useEditorDocuments(()=>[]);hook.setSketchModel(curvedSources,cylinderExact);hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,1);assert.equal(hook.exactModel.bodies[0].brep,cylinderBrep);assert.equal(hook.sketchModel.sketches[1].geometry.ccw,true);
hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.sketches.length,0);assert.equal(hook.exactModel.bodies.length,0);assert.equal(hook.tabs[0].dirty,false);hook.modelRedo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.sketches[0].geometry.kind,'circle');assert.equal(hook.exactModel.bodies[0].brep,cylinderBrep);
const badCurveCommit=plain(hook.sketchModel);badCurveCommit.sketches[0].geometry.center='missing';const curveHistory=hook.modelHistoryCount;assert.throws(()=>hook.setSketchModel(badCurveCommit,hook.exactModel));hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,curveHistory);assert.equal(hook.sketchModel.sketches[0].geometry.center,'center');
console.log('PASS schema6 curved source/real cylinder BREP roundtrip+undo, strict geometry rejection and absent-geometry v5 clean/dirty migrations');

// Actual OCCT mixed semicircle wire+diameter, extrusion12, valid volume150π.
const mixedBrep="\nCASCADE Topology V3, (c) Open Cascade\nLocations 2\n1\n              1               0               0               0 \n              0               1               0               0 \n              0               0               1              12 \n2  1 -1 0\nCurve2ds 4\n1 0 0 0 -1 \n1 3.1415926535897931 0 0 -1 \n1 0 0 1 0 \n1 0 -12 1 0 \nCurves 4\n1 5 0 0 0 0 1 \n1 -5 3.0616169991140216e-16 0 0 0 1 \n2 -4.4408920985006262e-16 0 0 0 0 1 1 0 -0 -0 1 0 5\n1 -5 0 0 1 0 0 \nPolygon3D 0\nPolygonOnTriangulations 0\nSurfaces 3\n2 -4.4408920985006262e-16 0 0 -0 -0 -1 1 0 -0 -0 1 0 5\n1 -5 0 0 0 1 0 1 0 0 0 0 -1 \n1 0 1.7320508075688772 0 0 0 1 1 0 -0 -0 1 0 \nTriangulations 0\n\nTShapes 14\nVe\n1e-07\n5 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  1 0 0 12\n2  1 1 0 0 12\n0\n\n0101000\n+14 0 -14 1 *\nVe\n1.00000000306162e-07\n-5 3.06161699911402e-16 0\n0 0\n\n0101101\n*\nEd\n 1.00000000306162e-07 1 1 0\n1  2 0 0 12\n2  2 1 0 0 12\n0\n\n0101000\n+12 0 -12 1 *\nEd\n 1e-07 1 1 0\n1  3 0 0 3.14159265358979\n2  3 1 0 0 3.14159265358979\n2  4 1 2 0 3.14159265358979\n0\n\n0101000\n+14 0 -12 0 *\nWi\n\n0101100\n+13 0 -11 0 -10 0 +10 1 *\nFa\n0  1e-07 1 0\n\n0101000\n+9 0 *\nEd\n 1e-07 1 1 0\n1  4 0 0 10\n0\n\n0101000\n+12 0 -14 0 *\nWi\n\n0101100\n+11 0 -13 0 -7 0 +7 1 *\nFa\n0  1e-07 2 0\n\n0101000\n+6 0 *\nWi\n\n0101100\n+10 0 +7 0 *\nFa\n0  1e-07 3 0\n\n0101000\n+4 0 *\nSh\n\n0101100\n+8 0 +5 0 +3 0 -3 1 *\nSo\n\n1100000\n-2 0 *\n\n+1 0 ";
const mixedSource={id:'mixed-source',name:'Semicircle',plane:'XY',origin:[0,0,0],closed:true,points:[{id:'center',x:0,y:0},{id:'start',x:5,y:0},{id:'end',x:-5,y:0}],constraints:[],geometry:{kind:'mixed',segments:[{id:'arc-edge',kind:'arc',center:'center',start:'start',end:'end',ccw:true},{id:'diameter-edge',kind:'line',start:'end',end:'start'}]}};
const mixedState={version:1,units:'mm',sketches:[mixedSource],extrusions:[{id:'mixed-feature',sketchId:'mixed-source',bodyId:'mixed-body',depth:12}]};
const mixedExact=plain(exactCore.createExactModelState());mixedExact.bodies=[{id:'mixed-body',name:'Half cylinder',brep:mixedBrep,color:'#345abc',visible:true}];
const mixedDocument={...document,sketchModel:mixedState,exactModel:mixedExact};
const nativeMixed=plain(parseDocument(serializeDocument(mixedDocument)));assert.deepEqual(nativeMixed,plain(mixedDocument));assert.deepEqual(nativeMixed.sketchModel.sketches[0].geometry.segments.map(edge=>edge.id),['arc-edge','diameter-edge']);
const copiedMixed=validateDocument(mixedDocument);copiedMixed.sketchModel.sketches[0].geometry.segments[0].center='changed';assert.equal(mixedSource.geometry.segments[0].center,'center');
for(const mutation of [s=>s.geometry.segments[0].center='missing',s=>s.geometry.segments[1].id='arc-edge',s=>s.geometry.segments[0].ccw='yes',s=>s.geometry.segments[1].start='start',s=>s.geometry.segments[0].extra=true]){const bad=plain(mixedDocument);mutation(bad.sketchModel.sketches[0]);assert.throws(()=>validateDocument(bad));}
const old6=plain(validateDocument(curvedDoc));old6.schemaVersion=6;const migrated6=plain(parseDocument(JSON.stringify(old6)));assert.equal(migrated6.schemaVersion,47);assert.deepEqual(migrated6.sketchModel,old6.sketchModel);assert.deepEqual(migrated6.exactModel,old6.exactModel);
for(const dirty of [false,true]){state=undefined;const saved=[dirty?'Unsaved v6':old6.name,old6.items,old6.drawing,old6.modelAnnotations,old6.exactModel,old6.sketchModel];storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:old6.id,tabs:[{document:old6,saved:JSON.stringify(saved)}]}));hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,dirty);assert.equal(hook.sketchModel.sketches[0].geometry.kind,'circle');}
state=undefined;storage.clear();hook=useEditorDocuments(()=>[item]);hook.markSaved(hook.exportDocument());hook=useEditorDocuments(()=>[]);hook.setSketchModel(mixedState,mixedExact);hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,1);hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,false);assert.equal(hook.exactModel.bodies.length,0);assert.equal(hook.sketchModel.sketches.length,0);hook.modelRedo();hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies[0].brep,mixedBrep);assert.equal(hook.sketchModel.sketches[0].geometry.segments[0].id,'arc-edge');
console.log('PASS schema7 mixed ordered source+real semicylinder BREP, stable IDs, malformed refs and v6 fingerprint migration with atomic Undo');
const angularSource=plain(sketchCore.createMixedSketch('angular-source',10,5));angularSource.constraints.push({id:'angle90',kind:'angle',a:'bl',b:'br',c:'br',d:'cr',value:90});
const angularDocument=plain(mixedDocument);angularDocument.sketchModel.sketches.push(angularSource);const angularNative=plain(parseDocument(serializeDocument(angularDocument)));assert.deepEqual(angularNative.sketchModel.sketches[1].constraints,angularSource.constraints);
for(const change of [s=>s.constraints.find(c=>c.kind==='angle').d='missing',s=>s.constraints.find(c=>c.kind==='angle').value=NaN,s=>s.constraints.find(c=>c.kind==='tangent').other='missing',s=>s.constraints.find(c=>c.kind==='tangent').extra=true]){const bad=plain(angularDocument);change(bad.sketchModel.sketches[1]);assert.throws(()=>validateDocument(bad));}
console.log('PASS schema7 angular/tangent source constraints and malformed nonlinear references');

// Actual OCCT r5 cylinder minus r2 cylinder, h12; valid fromBREP volume252π.
const perforatedBrep="\nCASCADE Topology V3, (c) Open Cascade\nLocations 0\nCurve2ds 14\n1 0 12 1 0 \n2 0 0 1 0 -0 1 5\n1 6.2831853071795862 -0 0 1 \n1 0 -0 0 1 \n1 0 0 1 0 \n2 0 0 1 0 -0 1 5\n1 0 12 1 0 \n2 0 0 1 0 -0 1 2\n2 0 0 1 0 -0 1 2\n1 0 0 1 0 \n2 0 0 1 0 -0 1 2\n2 0 0 1 0 -0 1 2\n1 6.2831853071795862 -0 0 1 \n1 0 -0 0 1 \nCurves 6\n2 0 0 12 0 0 1 1 0 -0 -0 1 0 5\n1 5 -1.2246467991473533e-15 0 0 0 1 \n2 0 0 0 0 0 1 1 0 -0 -0 1 0 5\n2 0 0 12 0 0 1 1 0 -0 -0 1 0 2\n2 0 0 0 0 0 1 1 0 -0 -0 1 0 2\n1 2 -4.8985871965894128e-16 0 0 0 1 \nPolygon3D 0\nPolygonOnTriangulations 0\nSurfaces 6\n2 0 0 0 0 0 1 1 0 0 0 1 0 5\n1 0 0 12 0 0 1 1 0 0 0 1 0 \n1 0 0 0 0 0 1 1 0 0 0 1 0 \n2 0 0 0 0 0 1 1 0 0 0 1 0 2\n1 0 0 12 0 0 1 1 0 0 0 1 0 \n1 0 0 0 0 0 1 1 0 0 0 1 0 \nTriangulations 0\n\nTShapes 23\nVe\n1e-07\n5 -1.22464679914735e-15 12\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  1 0 0 6.28318530717959\n2  1 1 0 0 6.28318530717959\n2  2 2 0 0 6.28318530717959\n0\n\n0101000\n+23 0 -23 0 *\nVe\n1e-07\n5 -1.22464679914735e-15 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  2 0 0 12\n3  3 4CN 1 0 0 12\n0\n\n0101000\n-23 0 +21 0 *\nEd\n 1e-07 1 1 0\n1  3 0 0 6.28318530717959\n2  5 1 0 0 6.28318530717959\n2  6 3 0 0 6.28318530717959\n0\n\n0101000\n+21 0 -21 0 *\nWi\n\n0101100\n-22 0 +20 0 +19 0 -20 0 *\nFa\n0  1e-07 1 0\n\n0111000\n+18 0 *\nWi\n\n0101100\n+22 0 *\nVe\n1e-07\n2 -4.89858719658941e-16 12\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  4 0 0 6.28318530717959\n2  7 4 0 0 6.28318530717959\n2  8 5 0 0 6.28318530717959\n2  9 2 0 0 6.28318530717959\n0\n\n0101000\n+15 0 -15 0 *\nWi\n\n0101100\n-14 0 *\nFa\n0  1e-07 2 0\n\n0101000\n+16 0 +13 0 *\nWi\n\n0101100\n+19 0 *\nVe\n1e-07\n2 -4.89858719658941e-16 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  5 0 0 6.28318530717959\n2  10 4 0 0 6.28318530717959\n2  11 6 0 0 6.28318530717959\n2  12 3 0 0 6.28318530717959\n0\n\n0101000\n+10 0 -10 0 *\nWi\n\n0101100\n-9 0 *\nFa\n0  1e-07 3 0\n\n0101000\n+11 0 +8 0 *\nEd\n 1e-07 1 1 0\n1  6 0 0 12\n3  13 14CN 4 0 0 12\n0\n\n0101000\n-15 0 +10 0 *\nWi\n\n0101100\n-14 0 +6 0 +9 0 -6 0 *\nFa\n0  1e-07 4 0\n\n0111000\n+5 0 *\nSh\n\n0101100\n+17 0 +12 0 -7 0 -4 0 *\nSo\n\n0100000\n+3 0 *\nCo\n\n1100000\n+2 0 *\n\n+1 0 ";
const annulusOuter=plain(curvedSources.sketches[0]);annulusOuter.id='outer-circle';annulusOuter.name='Outer';annulusOuter.holes=['inner-circle'];
const annulusInner=plain(curvedSources.sketches[0]);annulusInner.id='inner-circle';annulusInner.name='Bore';annulusInner.points.find(p=>p.id==='rim').x=2;annulusInner.constraints[0].value=2;
const annulusState={version:1,units:'mm',sketches:[annulusOuter,annulusInner],extrusions:[{id:'annulus-feature',sketchId:'outer-circle',bodyId:'annulus-body',depth:12}]};
const annulusExact=plain(exactCore.createExactModelState());annulusExact.bodies=[{id:'annulus-body',name:'Perforated cylinder',brep:perforatedBrep,color:'#12ab45',visible:true}];
const annulusDocument={...document,sketchModel:annulusState,exactModel:annulusExact};const annulusNative=plain(parseDocument(serializeDocument(annulusDocument)));assert.deepEqual(annulusNative,plain(annulusDocument));assert.deepEqual(annulusNative.sketchModel.sketches[0].holes,['inner-circle']);
const annulusClone=validateDocument(annulusDocument);annulusClone.sketchModel.sketches[0].holes[0]='mutated';assert.equal(annulusOuter.holes[0],'inner-circle');
for(const mutation of [s=>s.sketches[0].holes=['missing'],s=>s.sketches[0].holes=['inner-circle','inner-circle'],s=>s.sketches[0].holes=['outer-circle'],s=>s.sketches[1].holes=['outer-circle'],s=>s.sketches[1].plane='XZ',s=>s.sketches[1].closed=false,s=>s.sketches[1].origin=[0,0,1]]){const bad=plain(annulusDocument);mutation(bad.sketchModel);assert.throws(()=>validateDocument(bad));}
const old7=plain(validateDocument(mixedDocument));old7.schemaVersion=7;assert.ok(!Object.hasOwn(old7.sketchModel.sketches[0],'holes'));const migrated7=plain(parseDocument(JSON.stringify(old7)));assert.equal(migrated7.schemaVersion,47);assert.deepEqual(migrated7.sketchModel,old7.sketchModel);
for(const dirty of [false,true]){state=undefined;const saved=[dirty?'Unsaved v7':old7.name,old7.items,old7.drawing,old7.modelAnnotations,old7.exactModel,old7.sketchModel];storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:old7.id,tabs:[{document:old7,saved:JSON.stringify(saved)}]}));hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,dirty);assert.ok(!Object.hasOwn(hook.sketchModel.sketches[0],'holes'));}
state=undefined;storage.clear();hook=useEditorDocuments(()=>[item]);hook.markSaved(hook.exportDocument());hook=useEditorDocuments(()=>[]);hook.setSketchModel(annulusState,annulusExact);hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,1);assert.equal(hook.exactModel.bodies[0].brep,perforatedBrep);
const withoutBore=sketchCore.removeSketch(hook.sketchModel,'inner-circle');assert.equal(withoutBore.sketches.length,1);assert.ok(!withoutBore.sketches[0].holes?.includes('inner-circle'));assert.equal(withoutBore.extrusions[0].bodyId,'annulus-body');
const rebuiltSolid=plain(hook.exactModel);rebuiltSolid.bodies[0].brep=cylinderBrep;hook.setSketchModel(withoutBore,rebuiltSolid,'Remove bore and rebuild');hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,2);assert.equal(hook.exactModel.bodies[0].brep,cylinderBrep);
hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies[0].brep,perforatedBrep);assert.deepEqual(plain(hook.sketchModel.sketches[0].holes),['inner-circle']);assert.equal(hook.sketchModel.sketches[1].id,'inner-circle');hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.sketches.length,0);assert.equal(hook.exactModel.bodies.length,0);assert.equal(hook.tabs[0].dirty,false);hook.modelRedo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.sketches[0].holes[0],'inner-circle');assert.equal(hook.exactModel.bodies[0].brep,perforatedBrep);
console.log('PASS schema8 perforated BREP/source roundtrip, hole IDs/ref validation, v7 absent-hole clean/dirty migration and atomic remove+rebuild Undo');
for(const offset of [3,10]){const bad=plain(annulusDocument);for(const p of bad.sketchModel.sketches[1].points)p.x+=offset;assert.throws(()=>validateDocument(bad));}
const nestedHole=plain(annulusDocument);const nestedSource=plain(annulusInner);nestedSource.id='nested-hole';nestedSource.points.find(p=>p.id==='rim').x=1;nestedSource.constraints[0].value=1;nestedHole.sketchModel.sketches.push(nestedSource);nestedHole.sketchModel.sketches[1].holes=['nested-hole'];assert.throws(()=>validateDocument(nestedHole));

// Actual OCCT box10x20x30 minus r2/h5 cylinder at(5,10,0), blind pocket volume6000−20π.
const blindPocketBrep="\nCASCADE Topology V3, (c) Open Cascade\nLocations 0\nCurve2ds 30\n1 0 0 1 0 \n1 0 0 1 0 \n1 30 0 0 -1 \n1 0 0 0 1 \n1 0 -20 1 0 \n1 0 0 1 0 \n1 0 0 0 -1 \n1 0 0 0 1 \n1 0 0 0 1 \n1 0 0 1 0 \n1 0 0 1 0 \n1 0 10 1 0 \n1 30 0 0 1 \n1 0 0 1 0 \n1 30 0 0 1 \n1 0 20 1 0 \n1 30 0 0 -1 \n1 10 0 0 1 \n1 0 0 0 1 \n1 0 20 1 0 \n1 0 -20 1 0 \n1 0 10 1 0 \n1 0 0 0 -1 \n1 10 0 0 1 \n1 0 0 1 0 \n2 0 0 1 0 -0 1 2\n2 5 10 1 0 -0 1 2\n1 0 5 1 0 \n1 6.2831853071795862 -0 0 1 \n1 0 -0 0 1 \nCurves 15\n1 0 0 0 0 0 1 \n1 0 0 30 -0 1 0 \n1 0 20 0 0 0 1 \n1 0 0 0 -0 1 0 \n1 0 0 0 1 0 -0 \n1 10 0 0 0 0 1 \n1 0 0 30 1 0 -0 \n1 0 20 30 1 0 -0 \n1 10 0 30 -0 1 0 \n1 0 20 0 1 0 -0 \n1 10 20 0 0 0 1 \n1 10 0 0 -0 1 0 \n2 5 10 0 0 0 1 1 0 -0 -0 1 0 2\n2 5 10 5 0 0 1 1 0 -0 -0 1 0 2\n1 7 10 0 0 0 1 \nPolygon3D 0\nPolygonOnTriangulations 0\nSurfaces 9\n1 0 0 0 1 0 -0 0 0 1 0 -1 0 \n1 0 0 0 -0 1 0 0 0 1 1 0 -0 \n1 0 0 30 0 0 1 1 0 -0 -0 1 0 \n1 0 20 0 -0 1 0 0 0 1 1 0 -0 \n1 0 0 0 0 0 1 1 0 -0 -0 1 0 \n1 10 0 0 1 0 -0 0 0 1 0 -1 0 \n2 5 10 0 0 0 1 1 0 0 0 1 0 2\n1 5 10 0 0 0 1 1 0 0 0 1 0 \n1 5 10 5 0 0 1 1 0 0 0 1 0 \nTriangulations 0\n\nTShapes 45\nVe\n1e-07\n0 0 30\n0 0\n\n0101101\n*\nVe\n1e-07\n0 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  1 0 0 30\n2  1 1 0 0 30\n2  2 2 0 0 30\n0\n\n0101000\n-45 0 +44 0 *\nVe\n1e-07\n0 20 30\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  2 0 0 20\n2  3 1 0 0 20\n2  4 3 0 0 20\n0\n\n0101000\n-42 0 +45 0 *\nVe\n1e-07\n0 20 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  3 0 0 30\n2  5 1 0 0 30\n2  6 4 0 0 30\n0\n\n0101000\n-42 0 +40 0 *\nEd\n 1e-07 1 1 0\n1  4 0 0 20\n2  7 1 0 0 20\n2  8 5 0 0 20\n0\n\n0101000\n-40 0 +44 0 *\nWi\n\n0101100\n-43 0 -41 0 +39 0 +38 0 *\nFa\n0  1e-07 1 0\n\n0111000\n+37 0 *\nVe\n1e-07\n10 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  5 0 0 10\n2  9 2 0 0 10\n2  10 5 0 0 10\n0\n\n0101000\n-35 0 +44 0 *\nVe\n1e-07\n10 0 30\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  6 0 0 30\n2  11 6 0 0 30\n2  12 2 0 0 30\n0\n\n0101000\n-33 0 +35 0 *\nEd\n 1e-07 1 1 0\n1  7 0 0 10\n2  13 2 0 0 10\n2  14 3 0 0 10\n0\n\n0101000\n-33 0 +45 0 *\nWi\n\n0101100\n-34 0 -32 0 +31 0 +43 0 *\nFa\n0  1e-07 2 0\n\n0111000\n+30 0 *\nVe\n1e-07\n10 20 30\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  8 0 0 10\n2  15 4 0 0 10\n2  16 3 0 0 10\n0\n\n0101000\n-28 0 +42 0 *\nEd\n 1e-07 1 1 0\n1  9 0 0 20\n2  17 6 0 0 20\n2  18 3 0 0 20\n0\n\n0101000\n-28 0 +33 0 *\nWi\n\n0101100\n-41 0 -27 0 +26 0 +31 0 *\nFa\n0  1e-07 3 0\n\n0111000\n+25 0 *\nVe\n1e-07\n10 20 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  10 0 0 10\n2  19 4 0 0 10\n2  20 5 0 0 10\n0\n\n0101000\n-23 0 +40 0 *\nEd\n 1e-07 1 1 0\n1  11 0 0 30\n2  21 6 0 0 30\n2  22 4 0 0 30\n0\n\n0101000\n-28 0 +23 0 *\nWi\n\n0101100\n-22 0 -21 0 +27 0 +39 0 *\nFa\n0  1e-07 4 0\n\n0111000\n+20 0 *\nEd\n 1e-07 1 1 0\n1  12 0 0 20\n2  23 6 0 0 20\n2  24 5 0 0 20\n0\n\n0101000\n-23 0 +35 0 *\nWi\n\n0101100\n-38 0 -22 0 +34 0 +18 0 *\nVe\n1e-07\n7 10 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  13 0 0 6.28318530717959\n2  25 7 0 0 6.28318530717959\n2  26 8 0 0 6.28318530717959\n2  27 5 0 0 6.28318530717959\n0\n\n0101000\n+16 0 -16 0 *\nWi\n\n0101100\n-15 0 *\nFa\n0  1e-07 5 0\n\n0101000\n+17 0 +14 0 *\nWi\n\n0101100\n-32 0 -26 0 +21 0 +18 0 *\nFa\n0  1e-07 6 0\n\n0111000\n+12 0 *\nVe\n1e-07\n7 10 5\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  14 0 0 6.28318530717959\n2  28 7 0 0 6.28318530717959\n0\n\n0101000\n+10 0 -10 0 *\nEd\n 1e-07 1 1 0\n1  15 0 0 5\n3  29 30CN 7 0 0 5\n0\n\n0101000\n-10 0 +16 0 *\nWi\n\n0101100\n-9 0 +8 0 +15 0 -8 0 *\nFa\n0  1e-07 7 0\n\n0111000\n+7 0 *\nWi\n\n0101100\n+9 0 *\nFa\n0  1e-07 9 0\n\n0111000\n+5 0 *\nSh\n\n0101100\n-36 0 -29 0 +24 0 +19 0 -13 0 +11 0 -6 0 -4 0 *\nSo\n\n0100000\n+3 0 *\nCo\n\n1100000\n+2 0 *\n\n+1 0 ";
const pocketSource=plain(curvedSources.sketches[0]);pocketSource.id='pocket-source';pocketSource.name='Blind pocket';pocketSource.origin=[5,10,0];pocketSource.points.find(p=>p.id==='rim').x=2;pocketSource.constraints[0].value=2;
const cutState={version:1,units:'mm',sketches:[pocketSource],extrusions:[],cuts:[{id:'pocket-feature',sketchId:'pocket-source',bodyId:'pocket-output',targetBodyId:'static-box',depth:5}]};
const cutExact=plain(exactCore.createExactModelState());cutExact.bodies=[{id:'static-box',name:'Target',brep:boxBrep,color:'#123abc',visible:false},{id:'pocket-output',name:'Pocket',brep:blindPocketBrep,color:'#456abc',visible:true},{id:'unrelated',name:'Keep',brep:boxBrep,color:'#abcdef',visible:true}];
const cutDocument={...document,sketchModel:cutState,exactModel:cutExact};assert.deepEqual(plain(parseDocument(serializeDocument(cutDocument))),plain(cutDocument));
const cutCloned=validateDocument(cutDocument);cutCloned.sketchModel.cuts[0].targetBodyId='changed';assert.equal(cutState.cuts[0].targetBodyId,'static-box');
for(const mutation of [s=>s.cuts[0].targetBodyId='missing',s=>s.cuts[0].targetBodyId='pocket-output',s=>s.cuts.push({...s.cuts[0]}),s=>s.cuts[0].sketchId='missing',s=>s.cuts[0].depth=0]){const bad=plain(cutDocument);mutation(bad.sketchModel);assert.throws(()=>validateDocument(bad));}
const old8=plain(validateDocument(annulusDocument));old8.schemaVersion=8;assert.ok(!Object.hasOwn(old8.sketchModel,'cuts'));const migrated8=plain(parseDocument(JSON.stringify(old8)));assert.equal(migrated8.schemaVersion,47);assert.deepEqual(migrated8.sketchModel,old8.sketchModel);
for(const dirty of [false,true]){state=undefined;const saved=[dirty?'Unsaved v8':old8.name,old8.items,old8.drawing,old8.modelAnnotations,old8.exactModel,old8.sketchModel];storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:old8.id,tabs:[{document:old8,saved:JSON.stringify(saved)}]}));hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,dirty);assert.ok(!Object.hasOwn(hook.sketchModel,'cuts'));}
state=undefined;storage.clear();hook=useEditorDocuments(()=>[item]);hook.markSaved(hook.exportDocument());hook=useEditorDocuments(()=>[]);const cutTab=hook.activeId;hook.setSketchModel(cutState,cutExact);hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,1);assert.equal(hook.exactModel.bodies[1].brep,blindPocketBrep);
const changedTarget=plain(hook.exactModel);changedTarget.bodies[0].brep+='\n';assert.throws(()=>hook.setExactModel(changedTarget),/эскиз/);const changedResult=plain(hook.exactModel);changedResult.bodies[1].brep+='\n';assert.throws(()=>hook.setExactModel(changedResult),/эскиз/);
const metadataOnly=plain(hook.exactModel);metadataOnly.bodies[0].name='Renamed target';metadataOnly.bodies[0].visible=true;metadataOnly.bodies.push({id:'independent',name:'Independent',brep:boxBrep,color:'#abcdef',visible:true});hook.setExactModel(metadataOnly);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.cuts.length,1);assert.equal(hook.exactModel.bodies.length,4);
const noTarget=plain(hook.exactModel);noTarget.bodies=noTarget.bodies.filter(body=>body.id!=='static-box');hook.setExactModel(noTarget,'Delete target');hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.cuts.length,0);assert.deepEqual(plain(hook.exactModel.bodies.map(body=>body.id)),['unrelated','independent']);assert.equal(hook.sketchModel.sketches.length,1);assert.equal(hook.items.length,1);
hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.cuts[0].id,'pocket-feature');assert.equal(hook.exactModel.bodies.find(body=>body.id==='pocket-output').brep,blindPocketBrep);
const lateCut=hook.setSketchModel;hook.setModelAnnotations({version:1,annotations:[independentNote]});hook=useEditorDocuments(()=>[]);lateCut(cutState,cutExact);hook=useEditorDocuments(()=>[]);assert.equal(hook.modelAnnotations.annotations.length,1);assert.equal(hook.exactModel.bodies.length,4);
const crossTabCut=hook.setSketchModel;hook.newDocument();hook=useEditorDocuments(()=>[]);crossTabCut(cutState,cutExact);hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies.length,0);hook.activate(cutTab);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.cuts[0].id,'pocket-feature');
console.log('PASS schema9 actual blind pocket BREP/native graph, v8 clean/dirty, static/owned guards, target-deletion cascade and stale note/tab callbacks');

// Actual OCCT descendant r1/h8 deeper pocket, total volume6000−23π.
const descendantCutBrep="\nCASCADE Topology V3, (c) Open Cascade\nLocations 0\nCurve2ds 36\n1 0 0 1 0 \n1 0 0 1 0 \n1 30 0 0 -1 \n1 0 0 0 1 \n1 0 -20 1 0 \n1 0 0 1 0 \n1 0 0 0 -1 \n1 0 0 0 1 \n1 0 0 0 1 \n1 0 0 1 0 \n1 0 0 1 0 \n1 0 10 1 0 \n1 30 0 0 1 \n1 0 0 1 0 \n1 30 0 0 1 \n1 0 20 1 0 \n1 30 0 0 -1 \n1 10 0 0 1 \n1 0 0 0 1 \n1 0 20 1 0 \n1 0 -20 1 0 \n1 0 10 1 0 \n1 0 0 0 -1 \n1 10 0 0 1 \n1 0 0 1 0 \n2 0 0 1 0 -0 1 2\n2 5 10 1 0 -0 1 2\n1 0 5 1 0 \n2 0 0 1 0 -0 1 2\n1 6.2831853071795862 -0 0 1 \n1 0 -0 0 1 \n2 0 0 1 0 -0 1 1\n1 0 5 1 0 \n1 6.2831853071795862 -0 0 1 \n1 0 -0 0 1 \n1 0 8 1 0 \nCurves 18\n1 0 0 0 0 0 1 \n1 0 0 30 -0 1 0 \n1 0 20 0 0 0 1 \n1 0 0 0 -0 1 0 \n1 0 0 0 1 0 -0 \n1 10 0 0 0 0 1 \n1 0 0 30 1 0 -0 \n1 0 20 30 1 0 -0 \n1 10 0 30 -0 1 0 \n1 0 20 0 1 0 -0 \n1 10 20 0 0 0 1 \n1 10 0 0 -0 1 0 \n2 5 10 0 0 0 1 1 0 -0 -0 1 0 2\n2 5 10 5 0 0 1 1 0 -0 -0 1 0 2\n1 7 10 0 0 0 1 \n2 5 10 5 0 0 1 1 0 -0 -0 1 0 1\n1 6 10 0 0 0 1 \n2 5 10 8 0 0 1 1 0 -0 -0 1 0 1\nPolygon3D 0\nPolygonOnTriangulations 0\nSurfaces 11\n1 0 0 0 1 0 -0 0 0 1 0 -1 0 \n1 0 0 0 -0 1 0 0 0 1 1 0 -0 \n1 0 0 30 0 0 1 1 0 -0 -0 1 0 \n1 0 20 0 -0 1 0 0 0 1 1 0 -0 \n1 0 0 0 0 0 1 1 0 -0 -0 1 0 \n1 10 0 0 1 0 -0 0 0 1 0 -1 0 \n2 5 10 0 0 0 1 1 0 0 0 1 0 2\n1 5 10 0 0 0 1 1 0 0 0 1 0 \n1 5 10 5 0 0 1 1 0 0 0 1 0 \n2 5 10 0 0 0 1 1 0 0 0 1 0 1\n1 5 10 8 0 0 1 1 0 0 0 1 0 \nTriangulations 0\n\nTShapes 55\nVe\n1e-07\n0 0 30\n0 0\n\n0101101\n*\nVe\n1e-07\n0 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  1 0 0 30\n2  1 1 0 0 30\n2  2 2 0 0 30\n0\n\n0101000\n-55 0 +54 0 *\nVe\n1e-07\n0 20 30\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  2 0 0 20\n2  3 1 0 0 20\n2  4 3 0 0 20\n0\n\n0101000\n-52 0 +55 0 *\nVe\n1e-07\n0 20 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  3 0 0 30\n2  5 1 0 0 30\n2  6 4 0 0 30\n0\n\n0101000\n-52 0 +50 0 *\nEd\n 1e-07 1 1 0\n1  4 0 0 20\n2  7 1 0 0 20\n2  8 5 0 0 20\n0\n\n0101000\n-50 0 +54 0 *\nWi\n\n0101100\n-53 0 -51 0 +49 0 +48 0 *\nFa\n0  1e-07 1 0\n\n0111000\n+47 0 *\nVe\n1e-07\n10 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  5 0 0 10\n2  9 2 0 0 10\n2  10 5 0 0 10\n0\n\n0101000\n-45 0 +54 0 *\nVe\n1e-07\n10 0 30\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  6 0 0 30\n2  11 6 0 0 30\n2  12 2 0 0 30\n0\n\n0101000\n-43 0 +45 0 *\nEd\n 1e-07 1 1 0\n1  7 0 0 10\n2  13 2 0 0 10\n2  14 3 0 0 10\n0\n\n0101000\n-43 0 +55 0 *\nWi\n\n0101100\n-44 0 -42 0 +41 0 +53 0 *\nFa\n0  1e-07 2 0\n\n0111000\n+40 0 *\nVe\n1e-07\n10 20 30\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  8 0 0 10\n2  15 4 0 0 10\n2  16 3 0 0 10\n0\n\n0101000\n-38 0 +52 0 *\nEd\n 1e-07 1 1 0\n1  9 0 0 20\n2  17 6 0 0 20\n2  18 3 0 0 20\n0\n\n0101000\n-38 0 +43 0 *\nWi\n\n0101100\n-51 0 -37 0 +36 0 +41 0 *\nFa\n0  1e-07 3 0\n\n0111000\n+35 0 *\nVe\n1e-07\n10 20 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  10 0 0 10\n2  19 4 0 0 10\n2  20 5 0 0 10\n0\n\n0101000\n-33 0 +50 0 *\nEd\n 1e-07 1 1 0\n1  11 0 0 30\n2  21 6 0 0 30\n2  22 4 0 0 30\n0\n\n0101000\n-38 0 +33 0 *\nWi\n\n0101100\n-32 0 -31 0 +37 0 +49 0 *\nFa\n0  1e-07 4 0\n\n0111000\n+30 0 *\nEd\n 1e-07 1 1 0\n1  12 0 0 20\n2  23 6 0 0 20\n2  24 5 0 0 20\n0\n\n0101000\n-33 0 +45 0 *\nWi\n\n0101100\n-48 0 -32 0 +44 0 +28 0 *\nVe\n1e-07\n7 10 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  13 0 0 6.28318530717959\n2  25 7 0 0 6.28318530717959\n2  26 8 0 0 6.28318530717959\n2  27 5 0 0 6.28318530717959\n0\n\n0101000\n+26 0 -26 0 *\nWi\n\n0101100\n-25 0 *\nFa\n0  1e-07 5 0\n\n0101000\n+27 0 +24 0 *\nWi\n\n0101100\n-42 0 -36 0 +31 0 +28 0 *\nFa\n0  1e-07 6 0\n\n0111000\n+22 0 *\nVe\n1e-07\n7 10 5\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  14 0 0 6.28318530717959\n2  28 7 0 0 6.28318530717959\n2  29 9 0 0 6.28318530717959\n0\n\n0101000\n+20 0 -20 0 *\nEd\n 1e-07 1 1 0\n1  15 0 0 5\n3  30 31CN 7 0 0 5\n0\n\n0101000\n-20 0 +26 0 *\nWi\n\n0101100\n-19 0 +18 0 +25 0 -18 0 *\nFa\n0  1e-07 7 0\n\n0111000\n+17 0 *\nWi\n\n0101100\n+19 0 *\nVe\n1e-07\n6 10 5\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  16 0 0 6.28318530717959\n2  32 9 0 0 6.28318530717959\n2  33 10 0 0 6.28318530717959\n0\n\n0101100\n+14 0 -14 0 *\nWi\n\n0101100\n-13 0 *\nFa\n0  1e-07 9 0\n\n0101000\n+15 0 +12 0 *\nVe\n1e-07\n6 10 8\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  17 0 5 8\n3  34 35CN 10 0 5 8\n0\n\n0101000\n+14 0 -10 0 *\nEd\n 1e-07 1 1 0\n1  18 0 0 6.28318530717959\n2  36 10 0 0 6.28318530717959\n0\n\n0101000\n+10 0 -10 0 *\nWi\n\n0101100\n+9 0 +13 0 -9 0 -8 0 *\nFa\n0  1e-07 10 0\n\n0101000\n+7 0 *\nWi\n\n0101100\n+8 0 *\nFa\n0  1e-07 11 0\n\n0111000\n+5 0 *\nSh\n\n0101100\n-46 0 -39 0 +34 0 +29 0 -23 0 +21 0 -16 0 -11 0 -6 0 -4 0 \n*\nSo\n\n0100000\n+3 0 *\nCo\n\n1100000\n+2 0 *\n\n+1 0 ";
const descendantState=plain(hook.sketchModel);const deeperSource=plain(pocketSource);deeperSource.id='deep-source';deeperSource.points.find(p=>p.id==='rim').x=1;deeperSource.constraints[0].value=1;descendantState.sketches.push(deeperSource);descendantState.cuts.push({id:'deep-feature',sketchId:'deep-source',targetBodyId:'pocket-output',bodyId:'deep-output',depth:8});
const descendantExact=plain(hook.exactModel);descendantExact.bodies.push({id:'deep-output',name:'Deep pocket',brep:descendantCutBrep,color:'#abcd12',visible:true});hook.setSketchModel(descendantState,descendantExact);hook=useEditorDocuments(()=>[]);
const deletedAncestor=plain(hook.exactModel);deletedAncestor.bodies=deletedAncestor.bodies.filter(body=>body.id!=='pocket-output');hook.setExactModel(deletedAncestor);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.cuts.length,0);assert.ok(hook.exactModel.bodies.some(body=>body.id==='static-box'));assert.ok(!hook.exactModel.bodies.some(body=>body.id==='deep-output'));assert.ok(hook.exactModel.bodies.some(body=>body.id==='independent'));assert.equal(hook.modelAnnotations.annotations.length,1);assert.equal(hook.sketchModel.sketches.length,2);
hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.cuts.length,2);assert.equal(hook.exactModel.bodies.find(body=>body.id==='deep-output').brep,descendantCutBrep);
const deletedRoot=plain(hook.exactModel);deletedRoot.bodies=deletedRoot.bodies.filter(body=>body.id!=='static-box');hook.setExactModel(deletedRoot);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.cuts.length,0);assert.ok(!hook.exactModel.bodies.some(body=>['pocket-output','deep-output'].includes(body.id)));assert.deepEqual(plain(hook.exactModel.bodies.map(body=>body.id)),['unrelated','independent']);hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.cuts.length,2);assert.equal(hook.exactModel.bodies.find(body=>body.id==='pocket-output').brep,blindPocketBrep);
console.log('PASS multi-cut descendant cascade removes orphan outputs atomically, restores real BREP via Undo and preserves unrelated bodies/notes/sources');
const claimedStaticState=plain(hook.sketchModel);claimedStaticState.cuts[0].bodyId='unrelated';const claimedStaticExact=plain(hook.exactModel);claimedStaticExact.bodies.find(body=>body.id==='unrelated').brep=blindPocketBrep;assert.throws(()=>hook.setSketchModel(claimedStaticState,claimedStaticExact),/независимым/);
const beforeOwnedCollision=hook.exportDocument().json;assert.throws(()=>hook.setSketchModel(claimedStaticState,claimedStaticExact));hook=useEditorDocuments(()=>[]);assert.equal(hook.exportDocument().json,beforeOwnedCollision);
const hideRoot=plain(hook.exactModel);hideRoot.bodies.find(body=>body.id==='static-box').visible=false;hook.setExactModel(hideRoot);hook=useEditorDocuments(()=>[]);
const removeBranch=plain(hook.exactModel);removeBranch.bodies=removeBranch.bodies.filter(body=>body.id!=='pocket-output');hook.setExactModel(removeBranch);hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies.find(body=>body.id==='static-box').visible,true);assert.equal(hook.exactModel.bodies.find(body=>body.id==='static-box').name,'Renamed target');hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies.find(body=>body.id==='static-box').visible,false);
const siblingState=plain(hook.sketchModel);siblingState.cuts.push({id:'sibling-feature',sketchId:'pocket-source',targetBodyId:'static-box',bodyId:'sibling-output',depth:5});const siblingExact=plain(hook.exactModel);siblingExact.bodies.push({id:'sibling-output',name:'Sibling',brep:blindPocketBrep,color:'#abc123',visible:true});hook.setSketchModel(siblingState,siblingExact);hook=useEditorDocuments(()=>[]);
const removeOneBranch=plain(hook.exactModel);removeOneBranch.bodies=removeOneBranch.bodies.filter(body=>body.id!=='pocket-output');hook.setExactModel(removeOneBranch);hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies.find(body=>body.id==='static-box').visible,false);assert.equal(hook.sketchModel.cuts.length,1);assert.equal(hook.sketchModel.cuts[0].id,'sibling-feature');
console.log('PASS new feature ownership cannot replace independent bodies; deleting last cut reveals retained target, consumed sibling target remains hidden');

// Actual OCCT rectangle in XZ revolved around Z; full/half and blind cut checked via isValid/volume.
const revolutionFullBrep="\nCASCADE Topology V3, (c) Open Cascade\nLocations 2\n1\n             -1 -1.22464679914735e-16               0               0 \n1.22464679914735e-16              -1               0               0 \n              0               0               1               0 \n2  1 -1 0\nCurve2ds 9\n2 0 0 -1 0 0 1 5\n1 0 0 1 0 \n1 0 12 1 0 \n2 0 0 1 0 -0 1 5\n1 6.2831853071795862 0 0 1 \n1 0 0 0 1 \n1 0 0 0 1 \n1 3.1415926535897931 0 0 1 \n1 6 2.5 -1 0 \nCurves 3\n2 0 0 0 0 0 1 1 0 -0 -0 1 0 5\n2 0 0 12 0 0 1 1 0 -0 -0 1 0 5\n1 5 0 0 0 0 1 \nPolygon3D 0\nPolygonOnTriangulations 0\nSurfaces 5\n1 0 0 0 0 0 1 -1 -0 0 -0 1 0 \n2 0 0 0 0 0 1 1 0 -0 -0 1 0 5\n1 0 0 12 0 0 1 1 0 -0 -0 1 0 \n2 0 0 0 0 0 1 1 0 -0 -0 1 0 5\n1 -2.5 3.0616169978683831e-16 6 1.2246467991473532e-16 1 -0 -0 0 -1 -1 1.2246467991473532e-16 0 \nTriangulations 0\n\nTShapes 13\nVe\n1e-07\n5 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  1 0 0 6.28318530717959\n2  1 1 0 0 6.28318530717959\n2  2 2 0 0 6.28318530717959\n0\n\n0101000\n+13 0 -13 0 *\nWi\n\n0101100\n-12 0 *\nFa\n0  1e-07 1 0\n\n0101000\n+11 0 *\nVe\n1e-07\n5 0 12\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  2 0 0 6.28318530717959\n2  3 2 0 0 6.28318530717959\n2  4 3 0 0 6.28318530717959\n0\n\n0101000\n+9 0 -9 0 *\nEd\n 1e-07 1 1 0\n1  3 0 0 12\n3  5 6CN 2 0 0 12\n2  7 4 0 0 12\n2  8 4 2 0 12\n2  9 5 2 0 12\n0\n\n0101000\n+13 0 -9 0 *\nWi\n\n0101100\n+12 0 -8 0 -7 0 +7 0 *\nFa\n0  1e-07 2 0\n\n0101000\n+6 0 *\nWi\n\n0101100\n+8 0 *\nFa\n0  1e-07 3 0\n\n0101000\n+4 0 *\nSh\n\n0101100\n+10 0 +5 0 +3 0 *\nSo\n\n1100000\n+2 0 *\n\n+1 0 ";
const revolutionHalfBrep="\nCASCADE Topology V3, (c) Open Cascade\nLocations 2\n1\n             -1 -1.22464679914735e-16               0               0 \n1.22464679914735e-16              -1               0               0 \n              0               0               1               0 \n2  1 -1 0\nCurve2ds 16\n2 0 0 -1 0 0 1 5\n1 0 0 1 0 \n1 0 0 -1 0 \n1 0 0 1 1.2246467991473532e-16 \n1 6 -2.5 0 1 \n1 0 12 1 0 \n2 0 0 1 0 -0 1 5\n1 6.2831853071795862 0 0 1 \n1 0 0 0 1 \n1 0 0 0 1 \n1 3.1415926535897931 0 0 1 \n1 6 2.5 -1 0 \n1 5 0 -1 0 \n1 -5 6.1232339957367663e-16 1 -1.2246467991473532e-16 \n1 -6 2.5 0 -1 \n1 -6 -2.5 1 0 \nCurves 8\n2 0 0 0 0 0 1 1 0 -0 -0 1 0 5\n1 0 0 0 1 0 0 \n1 0 0 0 -1 1.2246467991473532e-16 0 \n2 0 0 12 0 0 1 1 0 -0 -0 1 0 5\n1 5 0 0 0 0 1 \n1 5 0 12 -1 0 0 \n1 -5 6.1232339957367663e-16 12 1 -1.2246467991473532e-16 0 \n1 0 0 12 0 0 -1 \nPolygon3D 0\nPolygonOnTriangulations 0\nSurfaces 6\n1 0 0 0 0 0 1 -1 -0 0 -0 1 0 \n2 0 0 0 0 0 1 1 0 -0 -0 1 0 5\n1 -2.5 3.0616169978683831e-16 6 1.2246467991473532e-16 1 -0 -0 0 -1 -1 1.2246467991473532e-16 0 \n1 0 0 12 0 0 1 1 0 -0 -0 1 0 \n2 0 0 0 0 0 1 1 0 -0 -0 1 0 5\n1 2.5 0 6 -0 -1 -0 0 0 -1 1 -0 0 \nTriangulations 0\n\nTShapes 24\nVe\n1e-07\n5 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  1 0 0 3.14159265358979\n2  1 1 0 0 3.14159265358979\n2  2 2 0 0 3.14159265358979\n0\n\n0101000\n+24 0 -24 1 *\nVe\n1e-07\n0 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  2 0 0 5\n2  3 1 0 0 5\n0\n\n0101000\n+22 0 -24 0 *\nEd\n 1e-07 1 1 0\n1  3 0 0 5\n2  4 1 0 0 5\n2  5 3 0 0 5\n0\n\n0101000\n+22 0 -24 1 *\nWi\n\n0101100\n-23 0 -21 0 +20 0 *\nFa\n0  1e-07 1 0\n\n0101000\n+19 0 *\nVe\n1e-07\n5 0 12\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  4 0 0 3.14159265358979\n2  6 2 0 0 3.14159265358979\n2  7 4 0 0 3.14159265358979\n0\n\n0101000\n+17 0 -17 1 *\nEd\n 1e-07 1 1 0\n1  5 0 0 12\n3  8 9CN 5 0 0 12\n2  10 2 0 0 12\n2  11 2 2 0 12\n2  12 3 2 0 12\n0\n\n0101000\n+24 0 -17 0 *\nWi\n\n0101100\n+23 0 -16 0 -15 0 +15 1 *\nFa\n0  1e-07 2 0\n\n0101000\n+14 0 *\nVe\n1e-07\n0 0 12\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  6 0 0 5\n2  13 4 0 0 5\n0\n\n0101000\n+17 0 -12 0 *\nEd\n 1e-07 1 1 0\n1  7 0 0 5\n2  14 4 0 0 5\n2  15 3 0 0 5\n0\n\n0101000\n+17 1 -12 0 *\nWi\n\n0101100\n+16 0 -11 0 +10 0 *\nFa\n0  1e-07 4 0\n\n0101000\n+9 0 *\nEd\n 1e-07 1 1 0\n1  8 0 0 12\n2  16 3 0 0 12\n0\n\n0101000\n+12 0 -22 0 *\nWi\n\n0101100\n+21 0 +15 0 +11 0 +7 0 *\nFa\n0  1e-07 6 0\n\n0101000\n+6 0 *\nWi\n\n0101100\n+20 0 +15 1 +10 0 +7 0 *\nFa\n0  1e-07 3 0\n\n0101000\n+4 0 *\nSh\n\n0101100\n+18 0 +13 0 +8 0 +5 0 -3 0 *\nSo\n\n1100000\n+2 0 *\n\n+1 0 ";
const revolutionCutBrep="\nCASCADE Topology V3, (c) Open Cascade\nLocations 2\n1\n             -1 -1.22464679914735e-16               0               0 \n1.22464679914735e-16              -1               0               0 \n              0               0               1               0 \n2  1 -1 0\nCurve2ds 16\n2 0 0 -1 0 0 1 5\n1 0 0 1 0 \n1 0 0 1 0 \n2 0 0 1 0 -0 1 1\n2 0 0 -1 0 0 1 1\n1 0 12 1 0 \n2 0 0 1 0 -0 1 5\n1 6.2831853071795862 0 0 1 \n1 0 0 0 1 \n1 0 0 0 1 \n1 3.1415926535897931 0 0 1 \n1 6 2.5 -1 0 \n1 0 5 1 0 \n2 0 0 1 0 -0 1 1\n1 6.2831853071795862 -0 0 1 \n1 0 -0 0 1 \nCurves 6\n2 0 0 0 0 0 1 1 0 -0 -0 1 0 5\n2 0 0 0 0 0 1 1 0 -0 -0 1 0 1\n2 0 0 12 0 0 1 1 0 -0 -0 1 0 5\n1 5 0 0 0 0 1 \n2 0 0 5 0 0 1 1 0 -0 -0 1 0 1\n1 1 -2.4492935982947064e-16 0 0 0 1 \nPolygon3D 0\nPolygonOnTriangulations 0\nSurfaces 8\n1 0 0 0 0 0 1 -1 -0 0 -0 1 0 \n2 0 0 0 0 0 1 1 0 -0 -0 1 0 5\n2 0 0 0 0 0 1 1 0 0 0 1 0 1\n1 0 0 0 0 0 1 1 0 0 0 1 0 \n1 0 0 12 0 0 1 1 0 -0 -0 1 0 \n2 0 0 0 0 0 1 1 0 -0 -0 1 0 5\n1 -2.5 3.0616169978683831e-16 6 1.2246467991473532e-16 1 -0 -0 0 -1 -1 1.2246467991473532e-16 0 \n1 0 0 5 0 0 1 1 0 0 0 1 0 \nTriangulations 0\n\nTShapes 24\nVe\n1e-07\n5 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  1 0 0 6.28318530717959\n2  1 1 0 0 6.28318530717959\n2  2 2 0 0 6.28318530717959\n0\n\n0101000\n+24 0 -24 0 *\nWi\n\n0101100\n-23 0 *\nVe\n1e-07\n1 -2.44929359829471e-16 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  2 0 0 6.28318530717959\n2  3 3 0 0 6.28318530717959\n2  4 4 0 0 6.28318530717959\n2  5 1 0 0 6.28318530717959\n0\n\n0101000\n+21 0 -21 0 *\nWi\n\n0101100\n+20 0 *\nFa\n0  1e-07 1 0\n\n0101000\n+22 0 +19 0 *\nVe\n1e-07\n5 0 12\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  3 0 0 6.28318530717959\n2  6 2 0 0 6.28318530717959\n2  7 5 0 0 6.28318530717959\n0\n\n0101000\n+17 0 -17 0 *\nEd\n 1e-07 1 1 0\n1  4 0 0 12\n3  8 9CN 2 0 0 12\n2  10 6 0 0 12\n2  11 6 2 0 12\n2  12 7 2 0 12\n0\n\n0101000\n+24 0 -17 0 *\nWi\n\n0101100\n+23 0 -16 0 -15 0 +15 0 *\nFa\n0  1e-07 2 0\n\n0101000\n+14 0 *\nVe\n1e-07\n1 -2.44929359829471e-16 5\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  5 0 0 6.28318530717959\n2  13 3 0 0 6.28318530717959\n2  14 8 0 0 6.28318530717959\n0\n\n0101000\n+12 0 -12 0 *\nEd\n 1e-07 1 1 0\n1  6 0 0 5\n3  15 16CN 3 0 0 5\n0\n\n0101000\n-12 0 +21 0 *\nWi\n\n0101100\n-11 0 +10 0 +20 0 -10 0 *\nFa\n0  1e-07 3 0\n\n0111000\n+9 0 *\nWi\n\n0101100\n+16 0 *\nFa\n0  1e-07 5 0\n\n0101000\n+7 0 *\nWi\n\n0101100\n+11 0 *\nFa\n0  1e-07 8 0\n\n0111000\n+5 0 *\nSh\n\n0101100\n+18 0 +13 0 -8 0 +6 0 -4 0 *\nSo\n\n0100000\n+3 0 *\nCo\n\n1100000\n+2 0 *\n\n+1 0 ";
const revolutionSource=plain(sketchCore.createRectangleSketch('revolution-source',5,12));revolutionSource.plane='XZ';
const revolutionCutSource=plain(pocketSource);revolutionCutSource.id='revolution-bore';revolutionCutSource.origin=[0,0,0];revolutionCutSource.points.find(p=>p.id==='rim').x=1;revolutionCutSource.constraints[0].value=1;
const revolutionState={version:1,units:'mm',sketches:[revolutionSource,revolutionCutSource],extrusions:[],revolutions:[{id:'revolution-feature',sketchId:'revolution-source',bodyId:'revolution-body',axis:'v',offset:0,angle:360}],cuts:[{id:'revolution-cut',sketchId:'revolution-bore',bodyId:'revolution-output',targetBodyId:'revolution-body',depth:5}]};
const revolutionExact=plain(exactCore.createExactModelState());revolutionExact.bodies=[{id:'revolution-body',name:'Revolved cylinder',brep:revolutionFullBrep,color:'#123abc',visible:false},{id:'revolution-output',name:'Revolved pocket',brep:revolutionCutBrep,color:'#456abc',visible:true},{id:'revolution-unrelated',name:'Keep metadata',brep:boxBrep,color:'#abcdef',visible:true}];
const revolutionDocument={...document,sketchModel:revolutionState,exactModel:revolutionExact};assert.deepEqual(plain(parseDocument(serializeDocument(revolutionDocument))),plain(revolutionDocument));
const revolutionCopy=validateDocument(revolutionDocument);revolutionCopy.sketchModel.revolutions[0].offset=-1;assert.equal(revolutionState.revolutions[0].offset,0);
for(const mutation of [s=>s.revolutions[0].axis='z',s=>s.revolutions[0].angle=0,s=>s.revolutions[0].angle=361,s=>s.revolutions[0].offset=Infinity,s=>s.revolutions[0].sketchId='missing',s=>s.revolutions.push({...s.revolutions[0]}),s=>s.revolutions[0].bodyId='revolution-output']){const bad=plain(revolutionDocument);mutation(bad.sketchModel);assert.throws(()=>validateDocument(bad));}
const old9=plain(validateDocument(cutDocument));old9.schemaVersion=9;assert.ok(!Object.hasOwn(old9.sketchModel,'revolutions'));const migrated9=plain(parseDocument(JSON.stringify(old9)));assert.equal(migrated9.schemaVersion,47);assert.deepEqual(migrated9.sketchModel,old9.sketchModel);
for(const dirty of [false,true]){state=undefined;const saved=[dirty?'Unsaved v9':old9.name,old9.items,old9.drawing,old9.modelAnnotations,old9.exactModel,old9.sketchModel];storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:old9.id,tabs:[{document:old9,saved:JSON.stringify(saved)}]}));hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,dirty);assert.ok(!Object.hasOwn(hook.sketchModel,'revolutions'));assert.equal(hook.sketchModel.cuts[0].id,'pocket-feature');}
state=undefined;storage.clear();hook=useEditorDocuments(()=>[item]);hook.markSaved(hook.exportDocument());hook=useEditorDocuments(()=>[]);hook.setSketchModel(revolutionState,revolutionExact);hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,1);
const changedRevolutionCache=plain(hook.exactModel);changedRevolutionCache.bodies[0].brep+='\n';assert.throws(()=>hook.setExactModel(changedRevolutionCache),/эскиз/);
const claimRevolutionStatic=plain(hook.sketchModel);claimRevolutionStatic.revolutions[0].bodyId='revolution-unrelated';claimRevolutionStatic.cuts[0].targetBodyId='revolution-unrelated';assert.throws(()=>hook.setSketchModel(claimRevolutionStatic,hook.exactModel),/независимым/);
const deletedRevolution=plain(hook.exactModel);deletedRevolution.bodies=deletedRevolution.bodies.filter(body=>body.id!=='revolution-body');hook.setExactModel(deletedRevolution);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.revolutions.length,0);assert.equal(hook.sketchModel.cuts.length,0);assert.deepEqual(plain(hook.exactModel.bodies.map(body=>body.id)),['revolution-unrelated']);assert.equal(hook.exactModel.bodies[0].color,'#abcdef');assert.equal(hook.sketchModel.sketches.length,2);hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.revolutions[0].axis,'v');assert.equal(hook.exactModel.bodies.find(body=>body.id==='revolution-output').brep,revolutionCutBrep);
const halfState=plain(hook.sketchModel);halfState.revolutions[0].angle=180;halfState.cuts=[];const halfExact=plain(hook.exactModel);halfExact.bodies=halfExact.bodies.filter(body=>body.id!=='revolution-output');halfExact.bodies[0].brep=revolutionHalfBrep;halfExact.bodies[0].visible=true;hook.setSketchModel(halfState,halfExact);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.revolutions[0].angle,180);assert.equal(hook.exactModel.bodies[0].brep,revolutionHalfBrep);hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.revolutions[0].angle,360);assert.equal(hook.exactModel.bodies[0].brep,revolutionFullBrep);assert.equal(hook.sketchModel.cuts.length,1);
console.log('PASS schema10 actual full/partial revolution+cut BREP, v9 absent-field migrations, ownership/deletion cascades and atomic angle edits/Undo');

const revolutionUBrep="\nCASCADE Topology V3, (c) Open Cascade\nLocations 0\nCurve2ds 6\n2 0 0 -1 0 0 1 12\n1 0 0 1 0 \n1 0 5 1 0 \n2 0 0 1 0 -0 1 12\n1 6.2831853071795862 0 0 1 \n1 0 0 0 1 \nCurves 3\n2 5 0 0 1 0 0 0 0 1 0 -1 0 12\n2 0 0 0 1 0 0 0 0 1 0 -1 0 12\n1 5 0 12 -1 0 0 \nPolygon3D 0\nPolygonOnTriangulations 0\nSurfaces 3\n1 5 0 0 1 0 0 0 -0 -1 0 -1 0 \n2 5 0 0 -1 -0 -0 -0 0 1 -0 -1 0 12\n1 0 0 0 1 0 0 0 0 1 0 -1 0 \nTriangulations 0\n\nTShapes 13\nVe\n1e-07\n5 0 12\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  1 0 0 6.28318530717959\n2  1 1 0 0 6.28318530717959\n2  2 2 0 0 6.28318530717959\n0\n\n0101000\n+13 0 -13 0 *\nWi\n\n0101100\n-12 0 *\nFa\n0  1e-07 1 0\n\n0101000\n+11 0 *\nVe\n1e-07\n0 0 12\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  2 0 0 6.28318530717959\n2  3 2 0 0 6.28318530717959\n2  4 3 0 0 6.28318530717959\n0\n\n0101000\n+9 0 -9 0 *\nEd\n 1e-07 1 1 0\n1  3 0 0 5\n3  5 6CN 2 0 0 5\n0\n\n0101000\n+13 0 -9 0 *\nWi\n\n0101100\n+12 0 -8 0 -7 0 +7 0 *\nFa\n0  1e-07 2 0\n\n0101000\n+6 0 *\nWi\n\n0101100\n+8 0 *\nFa\n0  1e-07 3 0\n\n0101000\n+4 0 *\nSh\n\n0101100\n+10 0 +5 0 +3 0 *\nSo\n\n1100000\n-2 0 *\n\n+1 0 ";
const axisState=plain(hook.sketchModel);axisState.revolutions[0].axis='u';axisState.cuts=[];const axisExact=plain(hook.exactModel);axisExact.bodies=axisExact.bodies.filter(body=>body.id!=='revolution-output');axisExact.bodies[0].brep=revolutionUBrep;axisExact.bodies[0].visible=true;hook.setSketchModel(axisState,axisExact);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.revolutions[0].axis,'u');assert.equal(hook.exactModel.bodies[0].brep,revolutionUBrep);hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.revolutions[0].axis,'v');assert.equal(hook.exactModel.bodies[0].brep,revolutionFullBrep);assert.equal(hook.sketchModel.cuts.length,1);
console.log('PASS revolution axis change atomically persists source+actual rebuilt BREP and Undo restores previous cut graph');

const legacy10=plain(validateDocument(revolutionDocument));legacy10.schemaVersion=10;assert.ok(!Object.hasOwn(legacy10.sketchModel,'fusions'));const migrated10=plain(parseDocument(JSON.stringify(legacy10)));assert.equal(migrated10.schemaVersion,47);assert.deepEqual(migrated10.sketchModel,legacy10.sketchModel);assert.deepEqual(migrated10.exactModel,legacy10.exactModel);
for(const version of [10,11])for(const dirty of [false,true]){state=undefined;const source=plain(legacy10);source.schemaVersion=version;const saved=[dirty?'Unsaved v10':source.name,source.items,source.drawing,source.modelAnnotations,source.exactModel,source.sketchModel];storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:source.id,tabs:[{document:source,saved:JSON.stringify(saved)}]}));hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,dirty);assert.ok(!Object.hasOwn(hook.sketchModel,'fusions'));assert.equal(hook.sketchModel.revolutions[0].id,'revolution-feature');assert.equal(hook.sketchModel.cuts[0].id,'revolution-cut');}
console.log('PASS schema11 v10 migration preserves absent fusions, full source/cache state and v10/v11 clean/dirty fingerprints');

// Actual OCCT overlapping2mm boxes, inputs8mm3 each, fused12mm3.
const fusionABrep="\nCASCADE Topology V3, (c) Open Cascade\nLocations 0\nCurve2ds 28\n1 0 0 1 0 \n1 0 0 1 0 \n1 2 0 0 -1 \n1 0 0 0 1 \n1 0 -2 1 0 \n1 0 0 1 0 \n1 0 0 0 -1 \n1 0 0 0 1 \n1 0 0 1 0 \n1 0 2 1 0 \n1 0 1 1 0 \n1 2 0 0 -1 \n1 2 0 0 1 \n1 1 0 0 1 \n1 0 -2 1 0 \n1 0 2 1 0 \n1 0 1 1 0 \n1 0 0 0 -1 \n1 2 0 0 1 \n1 1 0 0 1 \n1 0 0 0 1 \n1 0 0 1 0 \n1 2 0 0 1 \n1 0 0 1 0 \n1 0 0 0 1 \n1 0 2 1 0 \n1 2 0 0 1 \n1 0 2 1 0 \nCurves 12\n1 0 0 0 0 0 1 \n1 0 0 2 -0 1 0 \n1 0 2 0 0 0 1 \n1 0 0 0 -0 1 0 \n1 2 0 0 0 0 1 \n1 2 0 2 -0 1 0 \n1 2 2 0 0 0 1 \n1 2 0 0 -0 1 0 \n1 0 0 0 1 0 -0 \n1 0 0 2 1 0 -0 \n1 0 2 0 1 0 -0 \n1 0 2 2 1 0 -0 \nPolygon3D 0\nPolygonOnTriangulations 0\nSurfaces 10\n1 0 0 0 1 0 -0 0 0 1 0 -1 0 \n1 0 0 0 -0 1 0 0 0 1 1 0 -0 \n1 0 0 2 0 0 1 1 0 -0 -0 1 0 \n1 0 2 0 -0 1 0 0 0 1 1 0 -0 \n1 0 0 0 0 0 1 1 0 -0 -0 1 0 \n1 2 0 0 1 0 -0 0 0 1 0 -1 0 \n1 1 0 0 -0 1 0 0 0 1 1 0 -0 \n1 1 0 2 0 0 1 1 0 -0 -0 1 0 \n1 1 2 0 -0 1 0 0 0 1 1 0 -0 \n1 1 0 0 0 0 1 1 0 -0 -0 1 0 \nTriangulations 0\n\nTShapes 34\nVe\n1e-07\n0 0 2\n0 0\n\n0101101\n*\nVe\n1e-07\n0 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  1 0 0 2\n2  1 1 0 0 2\n2  2 2 0 0 2\n0\n\n0101000\n-34 0 +33 0 *\nVe\n1e-07\n0 2 2\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  2 0 0 2\n2  3 1 0 0 2\n2  4 3 0 0 2\n0\n\n0101000\n-31 0 +34 0 *\nVe\n1e-07\n0 2 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  3 0 0 2\n2  5 1 0 0 2\n2  6 4 0 0 2\n0\n\n0101000\n-31 0 +29 0 *\nEd\n 1e-07 1 1 0\n1  4 0 0 2\n2  7 1 0 0 2\n2  8 5 0 0 2\n0\n\n0101000\n-29 0 +33 0 *\nWi\n\n0101100\n-32 0 -30 0 +28 0 +27 0 *\nFa\n0  1e-07 1 0\n\n0111000\n+26 0 *\nVe\n1e-07\n2 0 2\n0 0\n\n0101101\n*\nVe\n1e-07\n2 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  5 0 0 2\n2  9 6 0 0 2\n2  10 2 0 0 2\n2  11 7 0 0 2\n0\n\n0101000\n-24 0 +23 0 *\nVe\n1e-07\n2 2 2\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  6 0 0 2\n2  12 6 0 0 2\n2  13 3 0 0 2\n2  14 8 0 0 2\n0\n\n0101000\n-21 0 +24 0 *\nVe\n1e-07\n2 2 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  7 0 0 2\n2  15 6 0 0 2\n2  16 4 0 0 2\n2  17 9 0 0 2\n0\n\n0101000\n-21 0 +19 0 *\nEd\n 1e-07 1 1 0\n1  8 0 0 2\n2  18 6 0 0 2\n2  19 5 0 0 2\n2  20 10 0 0 2\n0\n\n0101000\n-19 0 +23 0 *\nWi\n\n0101100\n-22 0 -20 0 +18 0 +17 0 *\nFa\n0  1e-07 6 0\n\n0111000\n+16 0 *\nEd\n 1e-07 1 1 0\n1  9 0 0 2\n2  21 2 0 0 2\n2  22 5 0 0 2\n0\n\n0101000\n-23 0 +33 0 *\nEd\n 1e-07 1 1 0\n1  10 0 0 2\n2  23 2 0 0 2\n2  24 3 0 0 2\n0\n\n0101000\n-24 0 +34 0 *\nWi\n\n0101100\n-14 0 -22 0 +13 0 +32 0 *\nFa\n0  1e-07 2 0\n\n0111000\n+12 0 *\nEd\n 1e-07 1 1 0\n1  11 0 0 2\n2  25 4 0 0 2\n2  26 5 0 0 2\n0\n\n0101000\n-19 0 +29 0 *\nEd\n 1e-07 1 1 0\n1  12 0 0 2\n2  27 4 0 0 2\n2  28 3 0 0 2\n0\n\n0101000\n-21 0 +31 0 *\nWi\n\n0101100\n-10 0 -18 0 +9 0 +28 0 *\nFa\n0  1e-07 4 0\n\n0111000\n+8 0 *\nWi\n\n0101100\n-27 0 -10 0 +17 0 +14 0 *\nFa\n0  1e-07 5 0\n\n0111000\n+6 0 *\nWi\n\n0101100\n-30 0 -9 0 +20 0 +13 0 *\nFa\n0  1e-07 3 0\n\n0111000\n+4 0 *\nSh\n\n0101100\n-25 0 +15 0 -11 0 +7 0 -5 0 +3 0 *\nSo\n\n1100000\n+2 0 *\n\n+1 0 ";
const fusionBBrep="\nCASCADE Topology V3, (c) Open Cascade\nLocations 0\nCurve2ds 24\n1 0 0 1 0 \n1 0 0 1 0 \n1 0 1 1 0 \n1 0 0 0 1 \n1 2 0 0 -1 \n1 1 0 0 1 \n1 0 0 1 0 \n1 0 -2 1 0 \n1 0 1 1 0 \n1 0 0 0 1 \n1 0 0 0 -1 \n1 1 0 0 1 \n1 0 2 1 0 \n1 2 0 0 1 \n1 0 2 1 0 \n1 2 0 0 1 \n1 0 0 0 1 \n1 0 0 1 0 \n1 2 0 0 1 \n1 0 0 1 0 \n1 0 2 1 0 \n1 0 0 0 1 \n1 0 2 1 0 \n1 2 0 0 1 \nCurves 12\n1 1 0 0 0 0 1 \n1 1 0 2 -0 1 0 \n1 1 2 0 0 0 1 \n1 1 0 0 -0 1 0 \n1 3 0 0 0 0 1 \n1 3 0 2 -0 1 0 \n1 3 2 0 0 0 1 \n1 3 0 0 -0 1 0 \n1 1 0 0 1 0 -0 \n1 1 0 2 1 0 -0 \n1 1 2 0 1 0 -0 \n1 1 2 2 1 0 -0 \nPolygon3D 0\nPolygonOnTriangulations 0\nSurfaces 10\n1 1 0 0 1 0 -0 0 0 1 0 -1 0 \n1 1 0 0 -0 1 0 0 0 1 1 0 -0 \n1 0 0 0 -0 1 0 0 0 1 1 0 -0 \n1 1 0 2 0 0 1 1 0 -0 -0 1 0 \n1 0 0 2 0 0 1 1 0 -0 -0 1 0 \n1 1 2 0 -0 1 0 0 0 1 1 0 -0 \n1 0 2 0 -0 1 0 0 0 1 1 0 -0 \n1 1 0 0 0 0 1 1 0 -0 -0 1 0 \n1 0 0 0 0 0 1 1 0 -0 -0 1 0 \n1 3 0 0 1 0 -0 0 0 1 0 -1 0 \nTriangulations 0\n\nTShapes 34\nVe\n1e-07\n1 0 2\n0 0\n\n0101101\n*\nVe\n1e-07\n1 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  1 0 0 2\n2  1 2 0 0 2\n2  2 1 0 0 2\n2  3 3 0 0 2\n0\n\n0101000\n-34 0 +33 0 *\nVe\n1e-07\n1 2 2\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  2 0 0 2\n2  4 4 0 0 2\n2  5 1 0 0 2\n2  6 5 0 0 2\n0\n\n0101000\n-31 0 +34 0 *\nVe\n1e-07\n1 2 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  3 0 0 2\n2  7 6 0 0 2\n2  8 1 0 0 2\n2  9 7 0 0 2\n0\n\n0101000\n-31 0 +29 0 *\nEd\n 1e-07 1 1 0\n1  4 0 0 2\n2  10 8 0 0 2\n2  11 1 0 0 2\n2  12 9 0 0 2\n0\n\n0101000\n-29 0 +33 0 *\nWi\n\n0101100\n-32 0 -30 0 +28 0 +27 0 *\nFa\n0  1e-07 1 0\n\n0111000\n+26 0 *\nVe\n1e-07\n3 0 2\n0 0\n\n0101101\n*\nVe\n1e-07\n3 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  5 0 0 2\n2  13 2 0 0 2\n0\n\n0101000\n-24 0 +23 0 *\nVe\n1e-07\n3 2 2\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  6 0 0 2\n2  14 4 0 0 2\n0\n\n0101000\n-21 0 +24 0 *\nVe\n1e-07\n3 2 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  7 0 0 2\n2  15 6 0 0 2\n0\n\n0101000\n-21 0 +19 0 *\nEd\n 1e-07 1 1 0\n1  8 0 0 2\n2  16 8 0 0 2\n0\n\n0101000\n-19 0 +23 0 *\nWi\n\n0101100\n-22 0 -20 0 +18 0 +17 0 *\nFa\n0  1e-07 10 0\n\n0111000\n+16 0 *\nEd\n 1e-07 1 1 0\n1  9 0 0 2\n2  17 2 0 0 2\n2  18 8 0 0 2\n0\n\n0101000\n-23 0 +33 0 *\nEd\n 1e-07 1 1 0\n1  10 0 0 2\n2  19 2 0 0 2\n2  20 4 0 0 2\n0\n\n0101000\n-24 0 +34 0 *\nWi\n\n0101100\n-14 0 -22 0 +13 0 +32 0 *\nFa\n0  1e-07 2 0\n\n0111000\n+12 0 *\nEd\n 1e-07 1 1 0\n1  11 0 0 2\n2  21 8 0 0 2\n2  22 6 0 0 2\n0\n\n0101000\n-19 0 +29 0 *\nEd\n 1e-07 1 1 0\n1  12 0 0 2\n2  23 4 0 0 2\n2  24 6 0 0 2\n0\n\n0101000\n-21 0 +31 0 *\nWi\n\n0101100\n-10 0 -18 0 +9 0 +28 0 *\nFa\n0  1e-07 6 0\n\n0111000\n+8 0 *\nWi\n\n0101100\n-27 0 -10 0 +17 0 +14 0 *\nFa\n0  1e-07 8 0\n\n0111000\n+6 0 *\nWi\n\n0101100\n-30 0 -9 0 +20 0 +13 0 *\nFa\n0  1e-07 4 0\n\n0111000\n+4 0 *\nSh\n\n0101100\n-25 0 +15 0 -11 0 +7 0 -5 0 +3 0 *\nSo\n\n1100000\n+2 0 *\n\n+1 0 ";
const fusionResultBrep="\nCASCADE Topology V3, (c) Open Cascade\nLocations 0\nCurve2ds 60\n1 0 0 1 0 \n1 0 0 1 0 \n1 2 0 0 -1 \n1 0 0 0 1 \n1 0 -2 1 0 \n1 0 0 1 0 \n1 0 0 0 -1 \n1 0 0 0 1 \n1 0 0 0 1 \n1 0 0 1 0 \n1 0 0 1 0 \n1 0 0 1 0 \n1 0 1 1 0 \n1 2 0 0 1 \n1 0 0 1 0 \n1 2 0 0 1 \n1 0 2 1 0 \n1 0 0 0 1 \n1 2 0 0 -1 \n1 1 0 0 1 \n1 0 0 0 1 \n1 0 2 1 0 \n1 0 0 1 0 \n1 0 -2 1 0 \n1 0 1 1 0 \n1 0 0 0 1 \n1 0 0 0 -1 \n1 1 0 0 1 \n1 0 -1 0 1 \n1 -1 0 1 0 \n1 0 0 1 0 \n1 0 2 1 0 \n1 0 1 1 0 \n1 2 -1 0 1 \n1 -1 0 1 0 \n1 2 -1 0 1 \n1 -1 2 1 0 \n1 2 0 0 -1 \n1 2 0 0 1 \n1 1 0 0 1 \n1 0 -1 0 1 \n1 -1 2 1 0 \n1 0 -2 1 0 \n1 0 2 1 0 \n1 0 1 1 0 \n1 0 0 0 -1 \n1 2 0 0 1 \n1 1 0 0 1 \n1 0 0 0 1 \n1 0 0 1 0 \n1 0 2 1 0 \n1 2 0 0 1 \n1 0 0 1 0 \n1 0 2 1 0 \n1 2 0 0 1 \n1 2 0 0 1 \n1 0 2 1 0 \n1 0 0 0 1 \n1 0 2 1 0 \n1 2 0 0 1 \nCurves 24\n1 0 0 0 0 0 1 \n1 0 0 2 -0 1 0 \n1 0 2 0 0 0 1 \n1 0 0 0 -0 1 0 \n1 0 0 0 1 0 -0 \n1 1 0 0 0 0 1 \n1 0 0 2 1 0 -0 \n1 0 2 2 1 0 -0 \n1 1 0 2 -0 1 0 \n1 0 2 0 1 0 -0 \n1 1 2 0 0 0 1 \n1 1 0 0 -0 1 0 \n1 2 0 0 0 0 1 \n1 2 0 2 -0 1 0 \n1 2 2 0 0 0 1 \n1 2 0 0 -0 1 0 \n1 1 0 0 1 0 -0 \n1 3 0 0 0 0 1 \n1 1 0 2 1 0 -0 \n1 1 2 2 1 0 -0 \n1 3 0 2 -0 1 0 \n1 1 2 0 1 0 -0 \n1 3 2 0 0 0 1 \n1 3 0 0 -0 1 0 \nPolygon3D 0\nPolygonOnTriangulations 0\nSurfaces 12\n1 0 0 0 1 0 -0 0 0 1 0 -1 0 \n1 0 0 0 -0 1 0 0 0 1 1 0 -0 \n1 0 0 2 0 0 1 1 0 -0 -0 1 0 \n1 0 2 0 -0 1 0 0 0 1 1 0 -0 \n1 0 0 0 0 0 1 1 0 -0 -0 1 0 \n1 1 0 0 -0 1 0 0 0 1 1 0 -0 \n1 1 0 0 1 0 -0 0 0 1 0 -1 0 \n1 1 0 2 0 0 1 1 0 -0 -0 1 0 \n1 1 2 0 -0 1 0 0 0 1 1 0 -0 \n1 1 0 0 0 0 1 1 0 -0 -0 1 0 \n1 2 0 0 1 0 -0 0 0 1 0 -1 0 \n1 3 0 0 1 0 -0 0 0 1 0 -1 0 \nTriangulations 0\n\nTShapes 75\nVe\n1e-07\n0 0 2\n0 0\n\n0101101\n*\nVe\n1e-07\n0 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  1 0 0 2\n2  1 1 0 0 2\n2  2 2 0 0 2\n0\n\n0101000\n-75 0 +74 0 *\nVe\n1e-07\n0 2 2\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  2 0 0 2\n2  3 1 0 0 2\n2  4 3 0 0 2\n0\n\n0101000\n-72 0 +75 0 *\nVe\n1e-07\n0 2 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  3 0 0 2\n2  5 1 0 0 2\n2  6 4 0 0 2\n0\n\n0101000\n-72 0 +70 0 *\nEd\n 1e-07 1 1 0\n1  4 0 0 2\n2  7 1 0 0 2\n2  8 5 0 0 2\n0\n\n0101000\n-70 0 +74 0 *\nWi\n\n0101100\n-73 0 -71 0 +69 0 +68 0 *\nFa\n0  1e-07 1 0\n\n0111000\n+67 0 *\nVe\n1e-07\n1 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  5 0 0 1\n2  9 2 0 0 1\n2  10 5 0 0 1\n0\n\n0101000\n+74 0 -65 0 *\nVe\n1e-07\n1 0 2\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  6 0 0 2\n2  11 6 0 0 2\n2  12 7 0 0 2\n2  13 2 0 0 2\n0\n\n0101000\n-63 0 +65 0 *\nEd\n 1e-07 1 1 0\n1  7 0 0 1\n2  14 2 0 0 1\n2  15 3 0 0 1\n0\n\n0101000\n+75 0 -63 0 *\nWi\n\n0101100\n-64 0 -62 0 +61 0 +73 0 *\nFa\n0  1e-07 2 0\n\n0101000\n+60 0 *\nVe\n1e-07\n1 2 2\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  8 0 0 1\n2  16 4 0 0 1\n2  17 3 0 0 1\n0\n\n0101000\n+72 0 -58 0 *\nEd\n 1e-07 1 1 0\n1  9 0 0 2\n2  18 8 0 0 2\n2  19 7 0 0 2\n2  20 3 0 0 2\n0\n\n0101000\n-58 0 +63 0 *\nWi\n\n0101100\n-57 0 +56 0 +61 0 -71 0 *\nFa\n0  1e-07 3 0\n\n0101000\n+55 0 *\nVe\n1e-07\n1 2 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  10 0 0 1\n2  21 4 0 0 1\n2  22 5 0 0 1\n0\n\n0101000\n+70 0 -53 0 *\nEd\n 1e-07 1 1 0\n1  11 0 0 2\n2  23 9 0 0 2\n2  24 7 0 0 2\n2  25 4 0 0 2\n0\n\n0101000\n-58 0 +53 0 *\nWi\n\n0101100\n-52 0 -51 0 +57 0 +69 0 *\nFa\n0  1e-07 4 0\n\n0101000\n+50 0 *\nEd\n 1e-07 1 1 0\n1  12 0 0 2\n2  26 10 0 0 2\n2  27 7 0 0 2\n2  28 5 0 0 2\n0\n\n0101000\n-53 0 +65 0 *\nWi\n\n0101100\n-52 0 +48 0 +64 0 -68 0 *\nFa\n0  1e-07 5 0\n\n0101000\n+47 0 *\nVe\n1e-07\n2 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  5 0 1 2\n2  9 2 0 1 2\n2  10 5 0 1 2\n2  29 6 0 1 2\n2  30 10 0 1 2\n0\n\n0101000\n+65 0 -45 0 *\nVe\n1e-07\n2 0 2\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  13 0 0 2\n2  31 11 0 0 2\n2  32 2 0 0 2\n2  33 6 0 0 2\n0\n\n0101000\n-43 0 +45 0 *\nEd\n 1e-07 1 1 0\n1  7 0 1 2\n2  14 2 0 1 2\n2  15 3 0 1 2\n2  34 6 0 1 2\n2  35 8 0 1 2\n0\n\n0101000\n+63 0 -43 0 *\nWi\n\n0101100\n-44 0 -42 0 +41 0 +62 0 *\nFa\n0  1e-07 2 0\n\n0101000\n+40 0 *\nVe\n1e-07\n2 2 2\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  8 0 1 2\n2  16 4 0 1 2\n2  17 3 0 1 2\n2  36 9 0 1 2\n2  37 8 0 1 2\n0\n\n0101000\n+58 0 -38 0 *\nEd\n 1e-07 1 1 0\n1  14 0 0 2\n2  38 11 0 0 2\n2  39 3 0 0 2\n2  40 8 0 0 2\n0\n\n0101000\n-38 0 +43 0 *\nWi\n\n0101100\n-37 0 +36 0 +41 0 -56 0 *\nFa\n0  1e-07 3 0\n\n0101000\n+35 0 *\nVe\n1e-07\n2 2 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  10 0 1 2\n2  21 4 0 1 2\n2  22 5 0 1 2\n2  41 9 0 1 2\n2  42 10 0 1 2\n0\n\n0101000\n+53 0 -33 0 *\nEd\n 1e-07 1 1 0\n1  15 0 0 2\n2  43 11 0 0 2\n2  44 4 0 0 2\n2  45 9 0 0 2\n0\n\n0101000\n-38 0 +33 0 *\nWi\n\n0101100\n-32 0 -31 0 +37 0 +51 0 *\nFa\n0  1e-07 4 0\n\n0101000\n+30 0 *\nEd\n 1e-07 1 1 0\n1  16 0 0 2\n2  46 11 0 0 2\n2  47 5 0 0 2\n2  48 10 0 0 2\n0\n\n0101000\n-33 0 +45 0 *\nWi\n\n0101100\n-32 0 +28 0 +44 0 -48 0 *\nFa\n0  1e-07 5 0\n\n0101000\n+27 0 *\nVe\n1e-07\n3 0 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  17 0 1 2\n2  49 6 0 1 2\n2  50 10 0 1 2\n0\n\n0101000\n+45 0 -25 0 *\nVe\n1e-07\n3 0 2\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  18 0 0 2\n2  51 6 0 0 2\n0\n\n0101000\n-23 0 +25 0 *\nEd\n 1e-07 1 1 0\n1  19 0 1 2\n2  52 6 0 1 2\n2  53 8 0 1 2\n0\n\n0101000\n+43 0 -23 0 *\nWi\n\n0101100\n-24 0 -22 0 +21 0 +42 0 *\nFa\n0  1e-07 6 0\n\n0101000\n+20 0 *\nVe\n1e-07\n3 2 2\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  20 0 1 2\n2  54 8 0 1 2\n2  55 9 0 1 2\n0\n\n0101000\n+38 0 -18 0 *\nEd\n 1e-07 1 1 0\n1  21 0 0 2\n2  56 8 0 0 2\n0\n\n0101000\n-18 0 +23 0 *\nWi\n\n0101100\n-17 0 +16 0 +21 0 -36 0 *\nFa\n0  1e-07 8 0\n\n0101000\n+15 0 *\nVe\n1e-07\n3 2 0\n0 0\n\n0101101\n*\nEd\n 1e-07 1 1 0\n1  22 0 1 2\n2  57 10 0 1 2\n2  58 9 0 1 2\n0\n\n0101000\n+33 0 -13 0 *\nEd\n 1e-07 1 1 0\n1  23 0 0 2\n2  59 9 0 0 2\n0\n\n0101000\n-18 0 +13 0 *\nWi\n\n0101100\n-12 0 -11 0 +17 0 +31 0 *\nFa\n0  1e-07 9 0\n\n0101000\n+10 0 *\nEd\n 1e-07 1 1 0\n1  24 0 0 2\n2  60 10 0 0 2\n0\n\n0101000\n-13 0 +25 0 *\nWi\n\n0101100\n-12 0 +8 0 +24 0 -28 0 *\nFa\n0  1e-07 10 0\n\n0101000\n+7 0 *\nWi\n\n0101100\n-22 0 -16 0 +11 0 +8 0 *\nFa\n0  1e-07 12 0\n\n0111000\n+5 0 *\nSh\n\n0101100\n-66 0 -59 0 +54 0 +49 0 -46 0 -39 0 +34 0 +29 0 -26 0 -19 0 \n+14 0 +9 0 -6 0 +4 0 *\nSo\n\n0100000\n+3 0 *\nCo\n\n1100000\n+2 0 *\n\n+1 0 ";
const fusionState={version:1,units:'mm',sketches:[],extrusions:[],fusions:[{id:'fusion-feature',bodyId:'fusion-result',aBodyId:'fusion-a',bBodyId:'fusion-b'}]};
const fusionExact=plain(exactCore.createExactModelState());fusionExact.bodies=[{id:'fusion-a',name:'Operand A',brep:fusionABrep,color:'#123abc',visible:false},{id:'fusion-b',name:'Operand B',brep:fusionBBrep,color:'#456abc',visible:false},{id:'fusion-result',name:'Union',brep:fusionResultBrep,color:'#789abc',visible:true},{id:'fusion-unrelated',name:'Keep',brep:boxBrep,color:'#abcdef',visible:true}];
const fusionDocument={...document,sketchModel:fusionState,exactModel:fusionExact};assert.deepEqual(plain(parseDocument(serializeDocument(fusionDocument))),plain(fusionDocument));const fusionClone=validateDocument(fusionDocument);fusionClone.sketchModel.fusions[0].aBodyId='changed';assert.equal(fusionState.fusions[0].aBodyId,'fusion-a');
for(const mutation of [s=>s.fusions[0].aBodyId='missing',s=>s.fusions[0].bBodyId='fusion-a',s=>s.fusions[0].aBodyId='fusion-result',s=>s.fusions[0].extra=true,s=>s.fusions.push({...s.fusions[0]})]){const bad=plain(fusionDocument);mutation(bad.sketchModel);assert.throws(()=>validateDocument(bad));}
for(const dirty of [false,true]){state=undefined;const saved=[dirty?'Unsaved fusion':fusionDocument.name,fusionDocument.items,fusionDocument.drawing,fusionDocument.modelAnnotations,fusionDocument.exactModel,fusionDocument.sketchModel];storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:fusionDocument.id,tabs:[{document:fusionDocument,saved:JSON.stringify(saved)}]}));hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,dirty);assert.equal(hook.sketchModel.fusions[0].id,'fusion-feature');}
state=undefined;storage.clear();hook=useEditorDocuments(()=>[item]);hook.markSaved(hook.exportDocument());hook=useEditorDocuments(()=>[]);hook.setSketchModel(fusionState,fusionExact);hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,1);assert.equal(hook.exactModel.bodies.find(body=>body.id==='fusion-result').brep,fusionResultBrep);
for(const operand of ['fusion-a','fusion-b','fusion-result']){const changed=plain(hook.exactModel);changed.bodies.find(body=>body.id===operand).brep+='\n';assert.throws(()=>hook.setExactModel(changed),/эскиз/);}
const collision=plain(hook.sketchModel);collision.fusions[0].bodyId='fusion-unrelated';assert.throws(()=>hook.setSketchModel(collision,hook.exactModel),/независимым/);
const deletedFusion=plain(hook.exactModel);deletedFusion.bodies=deletedFusion.bodies.filter(body=>body.id!=='fusion-result');hook.setExactModel(deletedFusion);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.fusions.length,0);assert.equal(hook.exactModel.bodies.find(body=>body.id==='fusion-a').visible,true);assert.equal(hook.exactModel.bodies.find(body=>body.id==='fusion-b').visible,true);assert.equal(hook.exactModel.bodies.find(body=>body.id==='fusion-a').name,'Operand A');hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.fusions[0].id,'fusion-feature');assert.equal(hook.exactModel.bodies.find(body=>body.id==='fusion-b').visible,false);assert.equal(hook.exactModel.bodies.find(body=>body.id==='fusion-result').brep,fusionResultBrep);
const deletedOperand=plain(hook.exactModel);deletedOperand.bodies=deletedOperand.bodies.filter(body=>body.id!=='fusion-a');hook.setExactModel(deletedOperand);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.fusions.length,0);assert.ok(!hook.exactModel.bodies.some(body=>body.id==='fusion-result'));assert.equal(hook.exactModel.bodies.find(body=>body.id==='fusion-b').visible,true);assert.ok(!hook.exactModel.bodies.some(body=>body.id==='fusion-a'));assert.equal(hook.exactModel.bodies.find(body=>body.id==='fusion-unrelated').color,'#abcdef');hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.fusions.length,1);
hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.exactModel.bodies.length,0);assert.equal(hook.tabs[0].dirty,false);hook.modelRedo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.fusions[0].bodyId,'fusion-result');
console.log('PASS schema11 actual fusion BREP/graph/native roundtrip, v11 dirty restore, operand ownership/delete reveal and atomic Undo');
const fusionSiblingState=plain(hook.sketchModel);fusionSiblingState.fusions.push({id:'fusion-sibling',bodyId:'fusion-sibling-result',aBodyId:'fusion-a',bBodyId:'fusion-b'});const fusionSiblingExact=plain(hook.exactModel);fusionSiblingExact.bodies.push({id:'fusion-sibling-result',name:'Sibling union',brep:fusionResultBrep,color:'#abc123',visible:true});hook.setSketchModel(fusionSiblingState,fusionSiblingExact);hook=useEditorDocuments(()=>[]);
const removeFusionBranch=plain(hook.exactModel);removeFusionBranch.bodies=removeFusionBranch.bodies.filter(body=>body.id!=='fusion-result');hook.setExactModel(removeFusionBranch);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.fusions.length,1);assert.equal(hook.exactModel.bodies.find(body=>body.id==='fusion-a').visible,false);assert.equal(hook.exactModel.bodies.find(body=>body.id==='fusion-b').visible,false);assert.equal(hook.exactModel.bodies.find(body=>body.id==='fusion-sibling-result').name,'Sibling union');
console.log('PASS fusion sibling branch keeps shared operands consumed/hidden when another result is deleted');

const legacy12={...fusionDocument,schemaVersion:12};
for(const dirty of [false,true]){
 state=undefined;
 storage.clear();
 const {id,name,items,drawing,modelAnnotations,exactModel,sketchModel}=legacy12;
 const saved=JSON.stringify([dirty?'Unsaved v12':name,items,drawing,modelAnnotations,exactModel,sketchModel]);
 storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:id,tabs:[{document:legacy12,saved}]}));
 hook=useEditorDocuments(()=>[]);
 assert.equal(hook.document.schemaVersion,47);
 assert.equal(hook.tabs[0].dirty,dirty);
 assert.ok(!Object.hasOwn(hook.sketchModel,'suppressedFeatures'));
}
const suppressedFusion=plain(fusionDocument);
const output=suppressedFusion.exactModel.bodies.find(body=>body.id==='fusion-result');
const {name,color,visible}=output;
suppressedFusion.sketchModel.suppressedFeatures=[{featureId:'fusion-feature',output:{name,color,visible}}];
suppressedFusion.exactModel.bodies=suppressedFusion.exactModel.bodies.filter(body=>body.id!==output.id);
assert.deepEqual(plain(parseDocument(serializeDocument(suppressedFusion))),suppressedFusion);
assert.deepEqual(plain(validateDocument({...suppressedFusion,schemaVersion:13})),suppressedFusion);
const groupedFusion=plain(suppressedFusion);
groupedFusion.sketchModel.suppressedFeatures[0].groupId='fusion-feature';
assert.deepEqual(plain(parseDocument(serializeDocument(groupedFusion))),groupedFusion);
assert.throws(()=>validateDocument({...groupedFusion,schemaVersion:13}),/schema 14/);
assert.throws(()=>validateDocument({...suppressedFusion,schemaVersion:12}),/schema 13/);
assert.throws(()=>validateDocument({...suppressedFusion,exactModel:fusionExact}));
const consumedSuppressed=plain(suppressedFusion);
consumedSuppressed.sketchModel.fusions.push({id:'consumer',bodyId:'leaf',aBodyId:output.id,bBodyId:'fusion-a'});
assert.throws(()=>validateDocument(consumedSuppressed),/конечную/);
state=undefined;
storage.clear();
hook=useEditorDocuments(()=>[]);
hook.setSketchModel(suppressedFusion.sketchModel,suppressedFusion.exactModel);
hook=useEditorDocuments(()=>[]);
const collisionWithSuppressedOutput=plain(hook.exactModel);
collisionWithSuppressedOutput.bodies.push(output);
assert.throws(()=>hook.setExactModel(collisionWithSuppressedOutput));
const removeSuppressedInput=plain(hook.exactModel);
removeSuppressedInput.bodies=removeSuppressedInput.bodies.filter(body=>body.id!=='fusion-a');
hook.setExactModel(removeSuppressedInput);
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.sketchModel.suppressedFeatures),[]);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.sketchModel.suppressedFeatures),suppressedFusion.sketchModel.suppressedFeatures);
console.log('PASS schema13 v12 clean/dirty migration and native suppression ownership, cascade and Undo');

const legacy11=plain(validateDocument(fusionDocument));legacy11.schemaVersion=11;const migrated11=plain(parseDocument(JSON.stringify(legacy11)));assert.equal(migrated11.schemaVersion,47);assert.deepEqual(migrated11.sketchModel,legacy11.sketchModel);assert.ok(!Object.hasOwn(migrated11.sketchModel,'bodyBooleans'));console.log('PASS schema12 v11 absence-preserving source migration');

state=undefined;storage.clear();
hook=useEditorDocuments(()=>[]);
hook.setExactModel(assemblyDocument.exactModel);
hook=useEditorDocuments(()=>[]);
assert.ok(!Object.hasOwn(parseDocument(hook.exportDocument().json),'assemblyInstances'));
hook.setAssemblyInstances([occurrence]);
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyInstances),[occurrence]);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.ok(!Object.hasOwn(hook.document,'assemblyInstances'));
assert.ok(!Object.hasOwn(parseDocument(hook.exportDocument().json),'assemblyInstances'));
hook.modelRedo();
hook=useEditorDocuments(()=>[]);
hook.setExactModel({...hook.exactModel,bodies:[]});
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyInstances),[]);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyInstances),[occurrence]);
assert.equal(hook.exactModel.bodies[0].id,sourceBody.id);
console.log('PASS schema15 assembly add, absence-preserving Undo and source deletion restoration');

const follower = {...occurrence,id:'follower',position:[11,2,3],rotation:[0,0,20]};
const previousAssembly = {...assemblyDocument,schemaVersion:15,assemblyInstances:[occurrence,follower]};
assert.deepEqual(plain(validateDocument(previousAssembly)).assemblyInstances,[occurrence,follower]);
assert.ok(!Object.hasOwn(validateDocument(previousAssembly),'assemblyFixedMates'));
hook.setAssemblyInstances([occurrence,follower]);
hook=useEditorDocuments(()=>[]);
hook.attachAssemblyMate(occurrence.id,follower.id);
hook=useEditorDocuments(()=>[]);
const linked=plain(parseDocument(hook.exportDocument().json));
assert.equal(linked.assemblyFixedMates.length,1);
assert.throws(()=>validateDocument({...linked,schemaVersion:15}),/схему 16/);
const mate=linked.assemblyFixedMates[0];
for(const mates of [null,[mate,mate],[{...mate,leaderId:'missing'}],[{...mate,quaternion:[0,0,0,0]}],[{...mate,translation:[1e7,0,0]}],[{...mate,extra:true}]]){
 assert.throws(()=>validateDocument({...linked,assemblyFixedMates:mates}));
}
assert.throws(()=>hook.attachAssemblyMate(follower.id,occurrence.id),/cycle/);
assert.throws(()=>hook.setAssemblyInstances([occurrence,{...follower,position:[0,0,0]}]),/отсоедините/);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.ok(!Object.hasOwn(hook.document,'assemblyFixedMates'));
hook.modelRedo();
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyFixedMates),[mate]);
hook.setAssemblyInstances([{...occurrence,position:[2,2,3]},follower]);
hook=useEditorDocuments(()=>[]);
hook.setAssemblyInstances([follower]);
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyFixedMates),[]);
assert.ok(Math.abs(hook.assemblyInstances[0].position[0]-12)<1e-9);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyFixedMates),[mate]);
assert.deepEqual(plain(hook.assemblyInstances[1]),follower);
console.log('PASS schema16 fixed mate validation, legacy v15 load, atomic undo/redo and pose-preserving leader removal');

hook.markSaved(hook.exportDocument());
hook=useEditorDocuments(()=>[]);
const cleanLinkedFingerprint=hook.exportDocument().fingerprint;
hook.setAssemblyGroups([group,subgroup]);
hook=useEditorDocuments(()=>[]);
assert.equal(hook.tabs[0].dirty,true);
assert.throws(()=>hook.setAssemblyInstances([{...occurrence,parentId:group.id},follower]),/отсоедините/);
assert.throws(()=>hook.setAssemblyGroups([subgroup]),/не найдена/);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.ok(!Object.hasOwn(hook.document,'assemblyGroups'));
assert.equal(hook.exportDocument().fingerprint,cleanLinkedFingerprint);
assert.equal(hook.tabs[0].dirty,false);
hook.modelRedo();
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyGroups),[group,subgroup]);
hook.detachAssemblyMate(follower.id);
hook=useEditorDocuments(()=>[]);
hook.setAssemblyInstances([nestedPart,hook.assemblyInstances[1]]);
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyFixedMates),[]);
assert.throws(()=>hook.setAssemblyGroups([group]),/не найдена/);
assert.deepEqual(plain(hook.assemblyInstances[0]),nestedPart);
console.log('PASS schema17 hierarchy snapshots, dirty state, atomic deletion guard and mate parent guards');

const mateFollowerSource={...sourceBody,id:'nested-follower-source'};
const nestedFollower={...follower,sourceBodyId:mateFollowerSource.id,parentId:subgroup.id};
const nestedInstances=[nestedPart,nestedFollower];
const poses=editor=>resolveAssemblyHierarchy(editor.assemblyInstances,editor.assemblyGroups??[],editor.assemblyFixedMates??[]).world;
const samePose=(actual,expected)=>{
 assert.ok(actual.position.every((value,index)=>Math.abs(value-expected.position[index])<1e-8));
 const dot=actual.quaternion.reduce((sum,value,index)=>sum+value*expected.quaternion[index],0);
 assert.ok(Math.abs(Math.abs(dot)-1)<1e-8);
};
hook.setExactModel({...hook.exactModel,bodies:[sourceBody,mateFollowerSource]});
hook=useEditorDocuments(()=>[]);
hook.setAssemblyInstances(nestedInstances);
hook=useEditorDocuments(()=>[]);
const beforeNestedMate=poses(hook).get(follower.id);
hook.attachAssemblyMate(occurrence.id,follower.id);
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),beforeNestedMate);
const nativeNestedMate=plain(parseDocument(hook.exportDocument().json));
assert.deepEqual(plain(nativeNestedMate.assemblyFixedMates),plain(hook.assemblyFixedMates));
assert.throws(()=>validateDocument({...nativeNestedMate,schemaVersion:17}),/схему 18/);
assert.deepEqual(plain(validateDocument({...linked,schemaVersion:17})).assemblyFixedMates,[mate]);
assert.deepEqual(plain(validateDocument({...nativeNestedMate,schemaVersion:18})).assemblyFixedMates,nativeNestedMate.assemblyFixedMates);
assert.throws(()=>hook.setAssemblyInstances(nestedInstances.map(instance=>({...instance,parentId:group.id}))),/отсоедините/);
hook.setAssemblyInstances([{...nestedPart,position:[4,0,0]},nestedFollower]);
hook=useEditorDocuments(()=>[]);
const movedNestedMate=poses(hook).get(follower.id);
assert.ok(Math.abs(movedNestedMate.position[0]-(beforeNestedMate.position[0]-1))<1e-8);
hook.setAssemblyGroups([group,{...subgroup,position:[40,0,0]}]);
hook=useEditorDocuments(()=>[]);
const movedNestedGroup=poses(hook).get(follower.id);
assert.ok(Math.abs(movedNestedGroup.position[1]-(movedNestedMate.position[1]+38))<1e-8);
hook.detachAssemblyMate(follower.id);
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),movedNestedGroup);
assert.deepEqual(plain(hook.assemblyFixedMates),[]);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),movedNestedGroup);
assert.equal(hook.assemblyFixedMates.length,1);
hook.setExactModel({...hook.exactModel,bodies:[mateFollowerSource]});
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyFixedMates),[]);
assert.deepEqual(hook.assemblyInstances.map(instance=>instance.id).join(),follower.id);
samePose(poses(hook).get(follower.id),movedNestedGroup);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),movedNestedGroup);
assert.equal(hook.assemblyFixedMates.length,1);
console.log('PASS schema18 nested mates, rotated parent propagation, detach, source pruning and Undo');

const remoteGroup={id:'remote-group',name:'Mirror',position:[900000,0,0],rotation:[0,0,180]};
const remoteLeader={...occurrence,parentId:group.id,position:[0,100000,0],rotation:[0,0,45]};
const remoteFollower={...nestedFollower,parentId:remoteGroup.id,position:[1000000,0,0],rotation:[15,90,-15]};
hook.detachAssemblyMate(follower.id);
hook=useEditorDocuments(()=>[]);
hook.setAssemblyGroups([{...group,position:[0,0,0],rotation:[0,0,90]},subgroup,remoteGroup]);
hook=useEditorDocuments(()=>[]);
hook.setAssemblyInstances([remoteLeader,remoteFollower]);
hook=useEditorDocuments(()=>[]);
const beforeRemote=poses(hook).get(follower.id);
hook.attachAssemblyMate(occurrence.id,follower.id);
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),beforeRemote);
const nativeRemote=plain(parseDocument(hook.exportDocument().json));
assert.throws(()=>validateDocument({...nativeRemote,schemaVersion:18}),/схему 19/);
assert.throws(()=>hook.attachAssemblyMate(follower.id,occurrence.id),/cycle/);
assert.throws(()=>hook.setAssemblyGroups([...hook.assemblyGroups.slice(0,2),{...remoteGroup,position:[900001,0,0]}]),/Локальное размещение/);
assert.deepEqual(plain(parseDocument(hook.exportDocument().json)),nativeRemote);
hook.detachAssemblyMate(follower.id);
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),beforeRemote);
assert.ok(Math.abs(parseDocument(hook.exportDocument().json).assemblyInstances[1].position[0]-1000000)<1e-8);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
hook.setExactModel({...hook.exactModel,bodies:[mateFollowerSource]});
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyFixedMates),[]);
samePose(poses(hook).get(follower.id),beforeRemote);
assert.ok(Math.abs(parseDocument(hook.exportDocument().json).assemblyInstances[0].position[0]-1000000)<1e-8);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyFixedMates),nativeRemote.assemblyFixedMates);
console.log('PASS schema19 cross-parent fixed mates, boundary detach and source pruning, cycle and atomic rejection');

hook.detachAssemblyMate(follower.id);
hook=useEditorDocuments(()=>[]);
hook.setAssemblyInstances([{...remoteLeader,position:[0,0,0]},{...remoteFollower,position:[900100,0,0]}]);
hook=useEditorDocuments(()=>[]);
const beforeDistance=poses(hook).get(follower.id);
hook.attachAssemblyMate(occurrence.id,follower.id,{kind:'distance',value:42});
hook=useEditorDocuments(()=>[]);
const distanceMate=hook.assemblyFixedMates[0];
assert.equal(distanceMate.distance,42);
assert.ok(!Object.hasOwn(distanceMate,'translation'));
assert.ok(Math.abs(Math.hypot(...poses(hook).get(follower.id).position)-42)<1e-8);
assert.ok(Math.abs(beforeDistance.quaternion.reduce((sum,q,i)=>sum+q*poses(hook).get(follower.id).quaternion[i],0))>1-1e-8);
const distanceNative=plain(parseDocument(hook.exportDocument().json));
assert.throws(()=>validateDocument({...distanceNative,schemaVersion:19}),/схему 20/);
assert.throws(()=>validateDocument({...distanceNative,assemblyFixedMates:[{...distanceMate,direction:[0,0,0]}]}),/relative pose/);
assert.throws(()=>hook.setAssemblyMateParameter(follower.id,{kind:'distance',value:-1}));
assert.throws(()=>hook.setAssemblyMateParameter(follower.id,{kind:'distance',value:1.5e6}),/Размещение/);
assert.deepEqual(plain(parseDocument(hook.exportDocument().json)),distanceNative);
hook.setAssemblyMateParameter(follower.id,{kind:'distance',value:0});
hook=useEditorDocuments(()=>[]);
assert.equal(hook.assemblyFixedMates[0].distance,0);
assert.deepEqual(plain(poses(hook).get(follower.id).position),[0,0,0]);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.equal(hook.assemblyFixedMates[0].distance,42);
const distancePose=poses(hook).get(follower.id);
hook.setExactModel({...hook.exactModel,bodies:[mateFollowerSource]});
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),distancePose);
assert.deepEqual(plain(hook.assemblyFixedMates),[]);
console.log('PASS schema20 distance mate persistence, edit, bounds, Undo and source pruning');

hook.modelUndo();
hook=useEditorDocuments(()=>[]);
hook.detachAssemblyMate(follower.id);
hook=useEditorDocuments(()=>[]);
assert.throws(()=>hook.attachAssemblyMate(occurrence.id,follower.id,{kind:'angular',value:-65}),/параллельна/);
hook.setAssemblyInstances(hook.assemblyInstances.map(item=>item.id===follower.id?{...item,rotation:[18,42,7]}:item));
hook=useEditorDocuments(()=>[]);
const beforeAngular=poses(hook).get(follower.id).position;
hook.attachAssemblyMate(occurrence.id,follower.id,{kind:'angular',value:-65});
hook=useEditorDocuments(()=>[]);
const angularMateNative=plain(parseDocument(hook.exportDocument().json));
assert.equal(angularMateNative.assemblyFixedMates[0].angle,-65);
assert.ok(poses(hook).get(follower.id).position.every((value,index)=>Math.abs(value-beforeAngular[index])<1e-8));
assert.throws(()=>validateDocument({...angularMateNative,schemaVersion:20}),/схему 21/);
assert.throws(()=>hook.setAssemblyMateParameter(follower.id,{kind:'angular',value:181}),/угол/);
assert.deepEqual(plain(parseDocument(hook.exportDocument().json)),angularMateNative);
hook.setAssemblyMateParameter(follower.id,{kind:'angular',value:180});
hook=useEditorDocuments(()=>[]);
const rotatedAngular=poses(hook).get(follower.id);
assert.equal(hook.assemblyFixedMates[0].angle,180);
hook.detachAssemblyMate(follower.id);
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),rotatedAngular);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.equal(hook.assemblyFixedMates[0].angle,180);
console.log('PASS schema21 angular mate edit, detach, persistence, validation and Undo');
// Hinge edits use the immutable captured pose, including when a previously
// angular follower is detached and recaptured around another local axis.
hook.detachAssemblyMate(follower.id);
hook=useEditorDocuments(()=>[]);
const hingeStart=poses(hook).get(follower.id);
const railAxis=[0,3,4],railLimits=[-5,10];
const attachRail=value=>hook.attachAssemblyMate(occurrence.id,follower.id,{kind:'slider',value,axis:railAxis,axialLimits:railLimits});
assert.throws(()=>attachRail(11));
attachRail(-5);
railAxis[1]=0;
railLimits[0]=0;
hook=useEditorDocuments(()=>[]);
const railNative=plain(parseDocument(hook.exportDocument().json));
const rail=railNative.assemblyFixedMates[0];
assert.deepEqual(rail.sliderAxis,[0,3,4]);
assert.deepEqual(rail.axialLimits,[-5,10]);
assert.throws(()=>validateDocument({...railNative,schemaVersion:46}),/схему 47/);
const moveRail=(value,axis,axialLimits)=>hook.setAssemblyMateParameter(follower.id,{kind:'slider',value,axis,axialLimits});
assert.throws(()=>moveRail(-6));
assert.throws(()=>moveRail(0,[0,0,0]));
assert.throws(()=>moveRail(0,'Z',[2,1]));
assert.throws(()=>hook.setAssemblyMateParameter(follower.id,{kind:'coaxial',value:1}));
assert.deepEqual(plain(parseDocument(hook.exportDocument().json)),railNative);
// Reversing an existing slider is one history entry, even with asymmetric limits.
const {reverseMateAxis}=load(path.join(__dirname,'assemblyMates.ts'));
const forwardRailPose=poses(hook).get(follower.id);
const reverseAxis=reverseMateAxis(rail.sliderAxis);
moveRail(rail.sliderOffset,reverseAxis,rail.axialLimits);
reverseAxis[1]=0;
hook=useEditorDocuments(()=>[]);
const reversedRail={...rail,sliderAxis:[0,-3,-4]};
const reversedPose={
 position:hingeStart.position.map((v,i)=>2*v-forwardRailPose.position[i]),
 quaternion:forwardRailPose.quaternion,
};
const checkRail=(expected,pose)=>{
 const saved=plain(parseDocument(hook.exportDocument().json));
 assert.deepEqual(saved.assemblyFixedMates,[expected]);
 samePose(poses(saved).get(follower.id),pose);
};
checkRail(reversedRail,reversedPose);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
checkRail(rail,forwardRailPose);
hook.modelRedo();
hook=useEditorDocuments(()=>[]);
checkRail(reversedRail,reversedPose);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
checkRail(rail,forwardRailPose);
console.log('PASS slider reversal persists as one undoable edit with preserved limits and zero pose');
// Face reselection snapshots a direction, keeping the original zero transform.
const {Vector3,Quaternion}=require('three');
const leaderOrientation=new Quaternion(...poses(hook).get(occurrence.id).quaternion);
const planeRail={...rail,sliderAxis:[-1,0,0]},shaftRail={...rail,sliderAxis:[0,0,1]};
const applyDirection=expected=>{
 const direction=[...expected.sliderAxis];
 moveRail(rail.sliderOffset,direction);
 direction.fill(0);
 hook=useEditorDocuments(()=>[]);
 const saved=plain(parseDocument(hook.exportDocument().json));
 assert.deepEqual(saved.assemblyFixedMates,[expected]);
 assert.deepEqual(saved.exactModel,railNative.exactModel);
 assert.deepEqual(saved.assemblyInstances,railNative.assemblyInstances);
 const displacement=new Vector3(...expected.sliderAxis).applyQuaternion(leaderOrientation);
 const pose={
  position:new Vector3(...hingeStart.position).addScaledVector(displacement,rail.sliderOffset).toArray(),
  quaternion:hingeStart.quaternion,
 };
 samePose(poses(saved).get(follower.id),pose);
 return pose;
};
const planeRailPose=applyDirection(planeRail);
const shaftRailPose=applyDirection(shaftRail);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
checkRail(planeRail,planeRailPose);
hook.modelRedo();
hook=useEditorDocuments(()=>[]);
checkRail(shaftRail,shaftRailPose);
for(let i=0;i<2;i++){hook.modelUndo();hook=useEditorDocuments(()=>[]);}
checkRail(rail,forwardRailPose);
console.log('PASS slider direction replacement keeps the zero transform, travel limits, instances and source geometry');
moveRail(0);
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),hingeStart);
assert.deepEqual(plain(hook.assemblyFixedMates[0]),{...rail,sliderOffset:0});
moveRail(12,'Y',null);
hook=useEditorDocuments(()=>[]);
assert.equal(hook.assemblyFixedMates[0].sliderAxis,'Y');
assert.ok(!Object.hasOwn(hook.assemblyFixedMates[0],'axialLimits'));
const railPose=poses(hook).get(follower.id);
hook.detachAssemblyMate(follower.id);
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),railPose);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),railPose);
hook.modelRedo();
hook=useEditorDocuments(()=>[]);
assert.equal(hook.assemblyFixedMates.length,0);
for(let i=0;i<4;i++){hook.modelUndo();hook=useEditorDocuments(()=>[]);}
samePose(poses(hook).get(follower.id),hingeStart);
console.log('PASS schema47 slider persistence, limits, zero return, detach, Undo and Redo');
const lidRange=[0,110];
const attachLid=value=>hook.attachAssemblyMate(occurrence.id,follower.id,{kind:'hinge',value,angularLimits:lidRange});
assert.throws(()=>attachLid(-1));
attachLid(110);
lidRange[1]=180;
hook=useEditorDocuments(()=>[]);
const lidNative=plain(parseDocument(hook.exportDocument().json));
assert.deepEqual(lidNative.assemblyFixedMates[0].angularLimits,[0,110]);
assert.throws(()=>validateDocument({...lidNative,schemaVersion:45}),/схему 46/);
const moveLid=(value,angularLimits)=>hook.setAssemblyMateParameter(follower.id,{kind:'hinge',value,angularLimits});
assert.throws(()=>moveLid(110.1),/пределы угла/);
assert.throws(()=>moveLid(0,[1,0]),/пределы угла/);
assert.deepEqual(plain(parseDocument(hook.exportDocument().json)),lidNative);
// Reselecting a cylinder replaces both parts of the hinge line in a single edit.
const lidRecord=lidNative.assemblyFixedMates[0];
const lidFace={direction:[0,1,0],origin:[2,-3,7]};
const replaceLidAxis=(axis,pivot)=>hook.setAssemblyMateParameter(follower.id,{
 kind:'hinge',value:lidRecord.hingeAngle,axis,pivot,
});
assert.throws(()=>replaceLidAxis(lidFace.direction,[1e6+1,0,0]));
assert.throws(()=>replaceLidAxis([0,0,0],lidFace.origin));
assert.deepEqual(plain(parseDocument(hook.exportDocument().json)),lidNative);
replaceLidAxis(lidFace.direction,lidFace.origin);
lidFace.direction.fill(0);
lidFace.origin.fill(0);
hook=useEditorDocuments(()=>[]);
const updatedLid={...lidRecord,hingeAxis:[0,1,0],hingePivot:[2,-3,7]};
const checkLidAxis=()=>{
 const saved=plain(parseDocument(hook.exportDocument().json));
 assert.deepEqual(saved.assemblyFixedMates,[updatedLid]);
 assert.deepEqual(saved.exactModel,lidNative.exactModel);
 assert.deepEqual(saved.assemblyInstances,lidNative.assemblyInstances);
 // Independently rotate the zero pose around the replacement line in world space.
 const leader=poses(saved).get(occurrence.id);
 const orientation=new Quaternion(...leader.quaternion);
 const point=new Vector3(...updatedLid.hingePivot).applyQuaternion(orientation).add(new Vector3(...leader.position));
 const axis=new Vector3(...updatedLid.hingeAxis).applyQuaternion(orientation);
 const rotation=new Quaternion().setFromAxisAngle(axis,110*Math.PI/180);
 samePose(poses(saved).get(follower.id),{
  position:new Vector3(...hingeStart.position).sub(point).applyQuaternion(rotation).add(point).toArray(),
  quaternion:rotation.multiply(new Quaternion(...hingeStart.quaternion)).toArray(),
 });
};
checkLidAxis();
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(parseDocument(hook.exportDocument().json)).assemblyFixedMates,[lidRecord]);
hook.modelRedo();
hook=useEditorDocuments(()=>[]);
checkLidAxis();
moveLid(0);
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),hingeStart);
for(let i=0;i<2;i++){hook.modelUndo();hook=useEditorDocuments(()=>[]);}
assert.deepEqual(plain(hook.assemblyFixedMates),[lidRecord]);
console.log('PASS atomic hinge axis and pivot replacement, angle limits, zero pose, Undo and Redo');
moveLid(0);
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),hingeStart);
assert.deepEqual(plain(hook.assemblyFixedMates[0].angularLimits),[0,110]);
const fixedLid=[20,20];
moveLid(20,fixedLid);
fixedLid[0]=-30;
hook=useEditorDocuments(()=>[]);
assert.throws(()=>moveLid(19));
moveLid(-10,null);
hook=useEditorDocuments(()=>[]);
assert.ok(!Object.hasOwn(hook.assemblyFixedMates[0],'angularLimits'));
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyFixedMates[0].angularLimits),[20,20]);
assert.equal(hook.assemblyFixedMates[0].hingeAngle,20);
hook.modelRedo();
hook=useEditorDocuments(()=>[]);
assert.equal(hook.assemblyFixedMates[0].hingeAngle,-10);
for(let i=0;i<4;i++){hook.modelUndo();hook=useEditorDocuments(()=>[]);}
samePose(poses(hook).get(follower.id),hingeStart);
console.log('PASS schema46 hinge limits, independent input, atomic rejection, removal, Undo and Redo');
hook.attachAssemblyMate(occurrence.id,follower.id,{kind:'hinge',axis:'X',value:60});
hook=useEditorDocuments(()=>[]);
const hingeNative=plain(parseDocument(hook.exportDocument().json));
const hingeRecord=hingeNative.assemblyFixedMates[0];
const {hingeAngle:ignoredAngle,hingeAxis:ignoredAxis,...capturedPose}=hingeRecord;
const lockedCoaxial={...capturedPose,coaxial:true};
const coaxialNative={...hingeNative,assemblyFixedMates:[lockedCoaxial]};
assert.deepEqual(plain(parseDocument(JSON.stringify(coaxialNative))),coaxialNative);
assert.throws(()=>validateDocument({...coaxialNative,schemaVersion:40}),/схему 41/);
for(const patch of [{coaxial:false},{coaxial:1},{distance:1},{angle:0},{hingeAngle:0,hingeAxis:'X'}]){
 assert.throws(()=>validateDocument({...coaxialNative,assemblyFixedMates:[{...lockedCoaxial,...patch}]}));
}
assert.deepEqual(plain(validateDocument({...coaxialNative,schemaVersion:41})),coaxialNative);
const offsetRecord={...lockedCoaxial,coaxialAxis:[0,0,1],axialOffset:-2.5};
assert.throws(()=>validateDocument({...coaxialNative,schemaVersion:41,assemblyFixedMates:[offsetRecord]}),/схему 42/);
console.log('PASS schema41 locked coaxial pose, version gate and conflicting mate kinds');
assert.equal(hingeRecord.hingeAxis,'X');
assert.equal(hingeRecord.hingeAngle,60);
assert.throws(()=>validateDocument({...hingeNative,schemaVersion:37}),/схему 38/);
assert.deepEqual(plain(validateDocument({...angularMateNative,schemaVersion:37})),angularMateNative);
for(const patch of [{hingeAxis:'Q'},{hingeAngle:181},{angle:60},{distance:0},{hingeAxis:null}]){
 assert.throws(()=>validateDocument({...hingeNative,assemblyFixedMates:[{...hingeRecord,...patch}]}));
}
// Origin-based schema 38 records stay unchanged, including their dirty fingerprint.
assert.deepEqual(plain(validateDocument({...hingeNative, schemaVersion:38})),hingeNative);
const editedPivot=[3,-5,7];
hook.setAssemblyMateParameter(follower.id,{kind:'hinge',value:60,pivot:editedPivot});
editedPivot[0]=999;
hook=useEditorDocuments(()=>[]);
const pivotNative=plain(parseDocument(hook.exportDocument().json));
const pivotRecord=pivotNative.assemblyFixedMates[0];
assert.deepEqual(pivotRecord,{...hingeRecord,hingePivot:[3,-5,7]});
assert.throws(()=>validateDocument({...pivotNative,schemaVersion:38}),/схему 39/);
const pivotPose=poses(hook).get(follower.id);
assert.notDeepEqual(plain(pivotPose.position),plain(poses(hingeNative).get(follower.id).position));
for(const invalid of [[1,2],[1,2,3,4],[0,'1',2],[0,0,1000001],null]){
 assert.throws(()=>hook.setAssemblyMateParameter(follower.id,{kind:'hinge',value:5,pivot:invalid}));
}
assert.deepEqual(plain(parseDocument(hook.exportDocument().json)),pivotNative);
hook.setAssemblyMateParameter(follower.id,{kind:'hinge',value:0});
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),hingeStart);
assert.deepEqual(plain(hook.assemblyFixedMates[0].hingePivot),[3,-5,7]);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),pivotPose);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyFixedMates),hingeNative.assemblyFixedMates);
hook.modelRedo();
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),pivotPose);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
console.log('PASS schema39 pivot edit, detached input, zero return, Undo, Redo and schema gate');
assert.deepEqual(plain(validateDocument({...pivotNative,schemaVersion:39})),pivotNative);
const customAxis=[0,3,4];
hook.setAssemblyMateParameter(follower.id,{kind:'hinge',value:60,axis:customAxis,pivot:[3,-5,7]});
customAxis[1]=99;
hook=useEditorDocuments(()=>[]);
const customNative=plain(parseDocument(hook.exportDocument().json));
assert.deepEqual(customNative.assemblyFixedMates,[{...pivotRecord,hingeAxis:[0,3,4]}]);
assert.throws(()=>validateDocument({...customNative,schemaVersion:39}),/схему 40/);
const customPose=poses(hook).get(follower.id);
samePose(poses(customNative).get(follower.id),customPose);
for(const axis of [[0,0,0],[1,2],[1,null,2],[Infinity,0,0],[1e7,0,0]]){
 assert.throws(()=>hook.setAssemblyMateParameter(follower.id,{kind:'hinge',value:5,axis}));
}
assert.deepEqual(plain(parseDocument(hook.exportDocument().json)),customNative);
hook.setAssemblyMateParameter(follower.id,{kind:'hinge',value:0});
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),hingeStart);
assert.deepEqual(plain(hook.assemblyFixedMates[0].hingeAxis),[0,3,4]);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),customPose);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyFixedMates),hingeNative.assemblyFixedMates);
hook.modelRedo();
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),customPose);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
console.log('PASS schema40 custom axis edit, validation, zero return, Undo, Redo and migration');
const drivenPose=poses(hook).get(follower.id);
const restoredHinge=plain(parseDocument(hook.exportDocument().json));
assert.throws(()=>hook.setAssemblyMateParameter(follower.id,{kind:'angular',value:45}));
assert.throws(()=>hook.setAssemblyMateParameter(follower.id,{kind:'hinge',value:-181}));
assert.deepEqual(plain(parseDocument(hook.exportDocument().json)),restoredHinge);
hook.setAssemblyMateParameter(follower.id,{kind:'hinge',value:0});
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),hingeStart);
assert.equal(hook.assemblyFixedMates[0].hingeAxis,'X');
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),drivenPose);
hook.setExactModel({...hook.exactModel,bodies:[mateFollowerSource]});
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),drivenPose);
assert.deepEqual(plain(hook.assemblyFixedMates),[]);
console.log('PASS schema38 driven hinge persistence, validation, zero return, Undo and source pruning');



for(const dirty of [false,true]){state=undefined;const source=plain(legacy11);const saved=[dirty?'Unsaved v11':source.name,source.items,source.drawing,source.modelAnnotations,source.exactModel,source.sketchModel];storage.set('bendcore-documents-v1',JSON.stringify({version:1,activeId:source.id,tabs:[{document:source,saved:JSON.stringify(saved)}]}));hook=useEditorDocuments(()=>[]);assert.equal(hook.document.schemaVersion,47);assert.equal(hook.tabs[0].dirty,dirty);assert.ok(!Object.hasOwn(hook.sketchModel,'bodyBooleans'));}console.log('PASS schema12 v11 workspace clean/dirty fingerprints preserved');
(async()=>{
state=undefined;storage.clear();hook=useEditorDocuments(()=>[]);
hook.setExactModel({...hook.exactModel,bodies:[sourceBody]});
hook=useEditorDocuments(()=>[]);
hook.setAssemblyInstances([occurrence,follower]);
hook=useEditorDocuments(()=>[]);
const cylinderCatalog={kind:'planar-faces',brep:sourceBody.brep,faces:[],cylinders:[
 {faceIndex:0,origin:[0,0,1],direction:[0,0,1],radius:2}
]};
const captureAxes=(inspect,signal={aborted:false})=>
 hook.attachAssemblyFaceMate(occurrence.id,follower.id,0,0,inspect,signal,'coaxial');
const beforeAxes=hook.exportDocument().json;
await assert.rejects(captureAxes(async()=>({...cylinderCatalog,cylinders:[]})),/Цилиндрическая грань/);
await assert.rejects(captureAxes(async()=>({...cylinderCatalog,brep:'stale'})),/Цилиндрическая грань/);
await assert.rejects(captureAxes(async()=>cylinderCatalog,{aborted:true}),/Документ изменился/);
assert.equal(hook.exportDocument().json,beforeAxes);
assert.throws(()=>hook.attachAssemblyMate(occurrence.id,follower.id,{kind:'coaxial',value:1}),/цилиндрические грани/);
await assert.rejects(hook.attachAssemblyFaceMate(occurrence.id,follower.id,0,0,async()=>cylinderCatalog,
 {aborted:false},'coaxial',1000001),/смещение/);
await assert.rejects(hook.attachAssemblyFaceMate(occurrence.id,follower.id,0,0,async()=>cylinderCatalog,
 {aborted:false},'coaxial',0,181),/угол/);
await assert.rejects(hook.attachAssemblyFaceMate(occurrence.id,follower.id,0,0,async()=>cylinderCatalog,
 {aborted:false},'coaxial',3,0,[-2,2]),/пределы/);
const outdated=captureAxes(async()=>cylinderCatalog);
hook.setAssemblyInstances([occurrence,{...follower,position:[9,7,2]}]);
hook=useEditorDocuments(()=>[]);
await assert.rejects(outdated,/Документ изменился/);
let inspections=0;
await captureAxes(async()=>{inspections++;return cylinderCatalog;});
assert.equal(inspections,1);
hook=useEditorDocuments(()=>[]);
assert.equal(hook.assemblyFixedMates[0].coaxial,true);
const aligned=poses(hook).get(follower.id);
assert.ok(aligned.position.every((x,i)=>Math.abs(x-[1,2,2][i])<1e-8));
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.equal(hook.assemblyFixedMates?.length??0,0);
hook.modelRedo();
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),aligned);
console.log('PASS coaxial confirmation, shared inspection, cancellation, stale document, Undo and Redo');
const zeroMate=plain(hook.assemblyFixedMates[0]);
assert.deepEqual(zeroMate.coaxialAxis,[0,0,1]);
assert.equal(zeroMate.axialOffset,0);
cylinderCatalog.cylinders[0].direction[2]=-1;
const changeOffset=value=>hook.setAssemblyMateParameter(follower.id,{kind:'coaxial',value});
for(const invalid of [NaN,Infinity,-1000001,'1'])assert.throws(()=>changeOffset(invalid));
assert.deepEqual(plain(hook.assemblyFixedMates[0]),zeroMate);
for(const value of [2.5,-4,0]){
 changeOffset(value);
 hook=useEditorDocuments(()=>[]);
 const native=plain(parseDocument(hook.exportDocument().json));
 assert.deepEqual(native.assemblyFixedMates,[{...zeroMate,axialOffset:value}]);
 samePose(poses(native).get(follower.id),{...aligned,position:[1,2,2+value]});
}
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),{...aligned,position:[1,2,-2]});
hook.modelRedo();
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),aligned);
console.log('PASS schema42 signed coaxial offset, independent axis, zero return, validation, Undo and Redo');
assert.deepEqual(zeroMate.coaxialPivot,[0,0,1]);
assert.equal(zeroMate.coaxialAngle,0);
cylinderCatalog.cylinders[0].origin[0]=10;
const spin=(value,coaxialAngle)=>hook.setAssemblyMateParameter(follower.id,{kind:'coaxial',value,coaxialAngle});
for(const angle of [181,-181,NaN,null,'90'])assert.throws(()=>spin(5,angle));
assert.deepEqual(plain(hook.assemblyFixedMates[0]),zeroMate);
spin(-2,90);
hook=useEditorDocuments(()=>[]);
const spun=plain(parseDocument(hook.exportDocument().json));
assert.deepEqual(spun.assemblyFixedMates,[{...zeroMate,axialOffset:-2,coaxialAngle:90}]);
assert.throws(()=>validateDocument({...spun,schemaVersion:42}),/схему 43/);
const spunPose=poses(spun).get(follower.id);
assert.ok(spunPose.position.every((x,i)=>Math.abs(x-[1,2,0][i])<1e-8));
changeOffset(4);
hook=useEditorDocuments(()=>[]);
assert.equal(hook.assemblyFixedMates[0].coaxialAngle,90);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),spunPose);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),aligned);
hook.modelRedo();
hook=useEditorDocuments(()=>[]);
samePose(poses(hook).get(follower.id),spunPose);
console.log('PASS schema43 atomic angle and offset edit, independent pivot, Undo and Redo');
assert.deepEqual(plain(validateDocument({...spun,schemaVersion:43})),spun);
const limitTravel=(value,axialLimits)=>hook.setAssemblyMateParameter(follower.id,{kind:'coaxial',value,axialLimits});
const stops=[-2,3];
limitTravel(-2,stops);
stops[0]=-100;
hook=useEditorDocuments(()=>[]);
const bounded=plain(parseDocument(hook.exportDocument().json));
assert.deepEqual(bounded.assemblyFixedMates,[{...spun.assemblyFixedMates[0],axialLimits:[-2,3]}]);
assert.throws(()=>validateDocument({...bounded,schemaVersion:43}),/схему 44/);
assert.throws(()=>changeOffset(-2.01),/пределы/);
assert.throws(()=>spin(3.01,0),/пределы/);
assert.throws(()=>limitTravel(0,[2,1]),/пределы/);
assert.deepEqual(plain(parseDocument(hook.exportDocument().json)),bounded);
changeOffset(3);
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyFixedMates[0].axialLimits),[-2,3]);
limitTravel(10,null);
hook=useEditorDocuments(()=>[]);
assert.ok(!Object.hasOwn(hook.assemblyFixedMates[0],'axialLimits'));
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyFixedMates[0]),{...bounded.assemblyFixedMates[0],axialOffset:3});
hook.modelRedo();
hook=useEditorDocuments(()=>[]);
assert.equal(hook.assemblyFixedMates[0].axialOffset,10);
assert.ok(!Object.hasOwn(hook.assemblyFixedMates[0],'axialLimits'));
hook.detachAssemblyMate(follower.id);
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(validateDocument({...bounded,schemaVersion:44})),bounded);
await assert.rejects(hook.attachAssemblyFaceMate(occurrence.id,follower.id,0,0,async()=>cylinderCatalog,
 {aborted:false},'coaxial',1,46,[-1,1],[-45,45]),/пределы угла/);
const pendingAngles=[-45,45];
const pendingLimits=[-1,1];
const attachLimited=hook.attachAssemblyFaceMate(occurrence.id,follower.id,0,0,async()=>cylinderCatalog,
 {aborted:false},'coaxial',1,0,pendingLimits,pendingAngles);
pendingAngles[1]=0;
pendingLimits[1]=0;
await attachLimited;
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyFixedMates[0].axialLimits),[-1,1]);
console.log('PASS schema44 axial travel, preservation, removal, atomic rejection, Undo and Redo');
const limitedSpin=plain(parseDocument(hook.exportDocument().json));
assert.deepEqual(limitedSpin.assemblyFixedMates[0].angularLimits,[-45,45]);
assert.deepEqual(plain(validateDocument({...limitedSpin,schemaVersion:45})),limitedSpin);
assert.throws(()=>validateDocument({...limitedSpin,schemaVersion:44}),/схему 45/);
assert.throws(()=>spin(0,46),/пределы угла/);
assert.throws(()=>spin(-2,45),/осевого хода/);
assert.deepEqual(plain(parseDocument(hook.exportDocument().json)),limitedSpin);
const setAngles=(coaxialAngle,angularLimits)=>hook.setAssemblyMateParameter(follower.id,
 {kind:'coaxial',value:0,coaxialAngle,angularLimits});
const fixedAngle=[-45,-45];
setAngles(-45,fixedAngle);
fixedAngle[0]=-60;
hook=useEditorDocuments(()=>[]);
changeOffset(-1);
hook=useEditorDocuments(()=>[]);
assert.deepEqual(plain(hook.assemblyFixedMates[0].angularLimits),[-45,-45]);
assert.throws(()=>spin(0,-44),/пределы угла/);
setAngles(120,null);
hook=useEditorDocuments(()=>[]);
assert.ok(!Object.hasOwn(hook.assemblyFixedMates[0],'angularLimits'));
assert.deepEqual(plain(hook.assemblyFixedMates[0].axialLimits),[-1,1]);
hook.modelUndo();
hook=useEditorDocuments(()=>[]);
assert.equal(hook.assemblyFixedMates[0].axialOffset,-1);
assert.deepEqual(plain(hook.assemblyFixedMates[0].angularLimits),[-45,-45]);
hook.modelRedo();
hook=useEditorDocuments(()=>[]);
assert.equal(hook.assemblyFixedMates[0].coaxialAngle,120);
assert.ok(!Object.hasOwn(hook.assemblyFixedMates[0],'angularLimits'));
console.log('PASS schema45 independent angular and axial limits, removal, atomic rejection, Undo and Redo');
const {OcctKernel}=await import('occt-wasm');
const kernel=await OcctKernel.init();
try{
 const migratedBox=kernel.fromBREP(parseDocument(JSON.stringify(legacyExactDocument)).exactModel.bodies[0].brep);
 assert.equal(kernel.isValid(migratedBox),true);
 assert.ok(Math.abs(kernel.getVolume(migratedBox)-6000)<1e-7);
 const a=kernel.makeBox(2,2,2),b=kernel.translate(kernel.makeBox(2,2,2),1,0,0),common=kernel.common(a,b),cut=kernel.cut(a,b),source={version:1,units:'mm',sketches:[],extrusions:[],bodyBooleans:[{id:'bc',bodyId:'bc-out',aBodyId:'ba',bBodyId:'bb',operation:'common'},{id:'bd',bodyId:'bd-out',aBodyId:'ba',bBodyId:'bb',operation:'cut'}]},native={...exactCore.createExactModelState(),bodies:[{id:'ba',name:'A',brep:kernel.toBREP(a),color:'#123456',visible:false},{id:'bb',name:'B',brep:kernel.toBREP(b),color:'#abcdef',visible:false},{id:'bc-out',name:'Common',brep:kernel.toBREP(common),color:'#123456',visible:true},{id:'bd-out',name:'Difference',brep:kernel.toBREP(cut),color:'#123456',visible:true}]},nativeDoc={...document,id:'body-bool-document',sketchModel:source,exactModel:native};assert.deepEqual(plain(parseDocument(serializeDocument(nativeDoc))),plain(nativeDoc));for(const id of ['ba','bb','bc-out','bd-out']){const missing=plain(nativeDoc);missing.exactModel.bodies=missing.exactModel.bodies.filter(b=>b.id!==id);assert.throws(()=>validateDocument(missing));}
state=undefined;storage.clear();hook=useEditorDocuments(()=>[]);hook.markSaved(hook.exportDocument());hook=useEditorDocuments(()=>[]);hook.setSketchModel(source,native);hook=useEditorDocuments(()=>[]);assert.equal(hook.modelHistoryCount,1);assert.equal(hook.sketchModel.bodyBooleans.length,2);assert.equal(hook.tabs[0].dirty,true);const before=plain(hook.document);const mutated=plain(hook.exactModel);mutated.bodies[0].brep+='\n';assert.throws(()=>hook.setExactModel(mutated),/эскиз/);assert.deepEqual(plain(hook.document),before);
const branch=plain(hook.exactModel);branch.bodies=branch.bodies.filter(b=>b.id!=='bc-out');hook.setExactModel(branch);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.bodyBooleans.length,1);assert.equal(hook.exactModel.bodies.find(b=>b.id==='ba').visible,false);const deletedInput=plain(hook.exactModel);deletedInput.bodies=deletedInput.bodies.filter(b=>b.id!=='ba');hook.setExactModel(deletedInput);hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.bodyBooleans.length,0);assert.ok(!hook.exactModel.bodies.some(b=>b.id==='bd-out'));assert.equal(hook.exactModel.bodies.find(b=>b.id==='bb').visible,true);hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.bodyBooleans.length,1);const restored=kernel.fromBREP(hook.exactModel.bodies.find(b=>b.id==='bd-out').brep);assert.ok(Math.abs(kernel.getVolume(restored)-4)<1e-7);hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.sketchModel.bodyBooleans.length,2);hook.modelUndo();hook=useEditorDocuments(()=>[]);assert.equal(hook.tabs[0].dirty,false);console.log('PASS schema12 actual OCCT common/difference persistence, guards, shared operands, cascading deletion and unified Undo');}finally{kernel[Symbol.dispose]();}})().catch(error=>{console.error(error);process.exitCode=1;});
