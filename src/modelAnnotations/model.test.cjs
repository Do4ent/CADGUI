const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ts=require('typescript');
function load(filename){
 const exports={};
 const js=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(js,{exports,require:id=>id.startsWith('.')?load(path.resolve(path.dirname(filename),id+'.ts')):require(id)});
 return exports;
}
const m=load(path.join(__dirname,'model.ts'));
const clone=value=>JSON.parse(JSON.stringify(value));let checks=0;
const equal=(a,b)=>{checks++;assert.deepEqual(clone(a),clone(b));},throws=(fn,pattern)=>{checks++;assert.throws(fn,pattern);},ok=(value)=>{checks++;assert.ok(value);};
let state=m.createModelAnnotationState();equal(state,{version:1,annotations:[]});const world=m.createModelAnnotation('world');equal(world,{id:'world',text:'Примечание',anchor:{kind:'world',point:[0,0,0]},offset:[1,1,0],orientation:'screen',fontSize:0.4,color:'#176b9c',visible:true,leader:true});
const component=m.createModelAnnotation('component-note','part-1');equal(component.anchor,{kind:'component',componentId:'part-1',point:[0,0,0]});const created=m.upsertModelAnnotation(state,component);equal(state.annotations.length,0);equal(created.annotations.length,1);component.text='Изменён исходный черновик';component.anchor.point[0]=123;equal(created.annotations[0].text,'Примечание');equal(created.annotations[0].anchor.point,[0,0,0]);
state=m.upsertModelAnnotation(created,world);const before=JSON.stringify(state),changed=clone(state.annotations[0]);changed.text='Примечание 2\nКириллица / 日本語 / 😀';changed.offset=[2,3,4];const edited=m.upsertModelAnnotation(state,changed);equal(JSON.stringify(state),before);equal(edited.annotations.length,2);equal(edited.annotations[0].text,changed.text);equal(edited.annotations[0].offset,[2,3,4]);
const restored=m.validateModelAnnotationState(JSON.parse(JSON.stringify(edited)));equal(restored,edited);restored.annotations[0].anchor.point[0]=999;restored.annotations[0].offset[0]=999;equal(edited.annotations[0].anchor.point,[0,0,0]);equal(edited.annotations[0].offset,[2,3,4]);
equal(m.resolveModelAnnotation(world,[]),{status:'visible',anchor:[0,0,0],position:[1,1,0]});const source=[{id:'part-1',name:'Деталь',pos:[10,20,30],visible:true}];let note=m.createModelAnnotation('local','part-1');note.anchor.point=[1,2,3];note.offset=[4,5,6];let position=m.resolveModelAnnotation(note,source);equal(position,{status:'visible',anchor:[11,22,33],position:[15,27,39]});equal(source[0].pos,[10,20,30]);source[0].pos=[100,200,300];equal(m.resolveModelAnnotation(note,source),{status:'visible',anchor:[101,202,303],position:[105,207,309]});equal(note.anchor.point,[1,2,3]);position.anchor[0]=-5;position.position[0]=-5;equal(note.anchor.point,[1,2,3]);
source[0].rotation=[20,45,75];
const {Euler,Vector3}=require('three');
const angles=source[0].rotation.map(angle=>angle*Math.PI/180);
const rotated=new Vector3(...note.anchor.point).applyEuler(new Euler(...angles,'XYZ')).add(new Vector3(...source[0].pos));
equal(m.resolveModelAnnotation(note,source),{status:'visible',anchor:rotated.toArray(),position:rotated.add(new Vector3(...note.offset)).toArray()});
delete source[0].rotation;
source[0].visible=false;equal(m.resolveModelAnnotation(note,source).status,'hidden');source[0].visible=true;note.visible=false;equal(m.resolveModelAnnotation(note,source).status,'hidden');equal(m.resolveModelAnnotation(note,[]),{status:'missing',anchor:null,position:null});note.visible=true;equal(m.resolveModelAnnotation(note,[]).status,'missing');world.visible=false;equal(m.resolveModelAnnotation(world,[]).status,'hidden');world.visible=true;
const deleted=m.removeModelAnnotations(edited,['component-note','component-note','absent']);equal(deleted.annotations.map(item=>item.id),['world']);equal(edited.annotations.length,2);const unchanged=m.removeModelAnnotations(edited,[]);unchanged.annotations[0].text='Отдельный результат';equal(edited.annotations[0].text,changed.text);
for(const invalid of [null,[],{},42,{version:2,annotations:[]},{version:1,annotations:'notes'},{version:1,annotations:[],unknown:true}])throws(()=>m.validateModelAnnotationState(invalid));
const invalidNotes=[{unknown:true},{id:''},{id:'   '},{text:''},{text:'bad\u0000text'},{anchor:{kind:'face',point:[0,0,0]}},{anchor:{kind:'world',point:[0,0]}},{anchor:{kind:'world',point:[0,0,NaN]}},{anchor:{kind:'world',point:[0,0,0],componentId:'stray'}},{anchor:{kind:'component',componentId:'',point:[0,0,0]}},{offset:[1,2,Infinity]},{offset:[1,2,3,4]},{fontSize:NaN},{fontSize:0.049},{fontSize:2.001},{color:'red'},{color:'#123'},{color:'url(x)'},{orientation:'camera'},{visible:1},{leader:'true'}];
for(const patch of invalidNotes){const bad={...m.createModelAnnotation('bad'),...patch};throws(()=>m.validateModelAnnotationState({version:1,annotations:[bad]}));}
const duplicate=m.createModelAnnotation('same');throws(()=>m.validateModelAnnotationState({version:1,annotations:[duplicate,duplicate]}),/повторяется/);
for(const size of [0.05,2]){const boundary=m.createModelAnnotation('boundary');boundary.fontSize=size;equal(m.validateModelAnnotationState({version:1,annotations:[boundary]}).annotations[0].fontSize,size);}
const overflow=m.createModelAnnotation('overflow');overflow.anchor.point=[Number.MAX_VALUE,0,0];overflow.offset=[Number.MAX_VALUE,0,0];throws(()=>m.upsertModelAnnotation(m.createModelAnnotationState(),overflow),/конечным/);
const movedOverflow=m.createModelAnnotation('moved','overflow-part');movedOverflow.anchor.point=[Number.MAX_VALUE,0,0];throws(()=>m.resolveModelAnnotation(movedOverflow,[{id:'overflow-part',name:'Part',pos:[Number.MAX_VALUE,0,0],visible:true}]),/конечным/);
throws(()=>m.resolveModelAnnotation(note,[...source,...source]),/неоднозначный/);throws(()=>m.removeModelAnnotations(edited,[null]));throws(()=>m.createModelAnnotation('bad',''));throws(()=>m.createModelAnnotation('\u0000id'));throws(()=>m.upsertModelAnnotation({version:2,annotations:[]},m.createModelAnnotation('valid')));
const error=(()=>{try{m.validateModelAnnotationState({version:1,annotations:[{...m.createModelAnnotation('error'),fontSize:4}]});}catch(error){return error;}})();equal(error.name,'ModelAnnotationValidationError');equal(error.path,'modelAnnotations.annotations[0].fontSize');
const malicious=JSON.parse('{"version":1,"annotations":[],"__proto__":{"polluted":true}}');throws(()=>m.validateModelAnnotationState(malicious),/неподдерживаемое/);ok(!{}.polluted);
throws(()=>m.validateModelAnnotationState({version:1,annotations:new Array(1)}));const sparse=m.createModelAnnotation('sparse');sparse.offset=new Array(3);throws(()=>m.upsertModelAnnotation(m.createModelAnnotationState(),sparse));throws(()=>m.removeModelAnnotations(edited,new Array(1)));
console.log(`PASS: ${checks} visual 3D annotation defaults, schema, persistence, immutable CRUD, source movement and invalid-data checks`);
