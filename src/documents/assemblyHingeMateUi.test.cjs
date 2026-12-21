const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const {createElement} = require('react');
const {renderToStaticMarkup} = require('react-dom/server');

for (const extension of ['.ts', '.tsx']) {
  require.extensions[extension] = (module, file) => module._compile(ts.transpileModule(
    fs.readFileSync(file, 'utf8'),
    {compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    }},
  ).outputText, file);
}
require.extensions['.css'] = () => {};

const {HingePivotFields,HingePreview,MateParameterField,parseHingePivot,parseMateParameter} = require('./AssemblyFixedMateDialog.tsx');
const {AssemblyInstancesPanel} = require('./AssemblyInstancesPanel.tsx');
const noop = () => {};

assert.equal(parseMateParameter('hinge', '-90,5'), -90.5);
assert.equal(parseMateParameter('hinge', '180'), 180);
assert.equal(parseMateParameter('hinge', '-180'), -180);
for (const text of ['179.9x', '180.1', '-180.1', '', 'Infinity']) {
  assert.equal(parseMateParameter('hinge', text), undefined);
}

const invalidField = renderToStaticMarkup(createElement(MateParameterField,{
  kind:'hinge', value:'181', onChange:noop,
}));
assert.match(invalidField, /Угол шарнира \(°\)/);
assert.match(invalidField, /aria-invalid="true"/);
assert.match(invalidField, /Значение должно быть не больше 180/);

assert.deepEqual(parseHingePivot(['0', '0', '0']), [0, 0, 0]);
assert.deepEqual(parseHingePivot(['-1000000', ' 0,25 ', '1e6']), [-1000000, 0.25, 1000000]);
for (const text of ['1000000.1', '-1000000.1', '2,5x', '1e999', 'Infinity', '0x10', '']) {
  assert.equal(parseHingePivot(['0', text, '0']), undefined);
}
const pivotFields = renderToStaticMarkup(createElement(HingePivotFields,{
  values:['0','0,25','1000001'], onChange:noop,
}));
for (const axis of ['X','Y','Z']) {
  assert.match(pivotFields, new RegExp(`<label[^>]*>.*?</span>Точка оси ${axis} \\(мм\\)</label>`));
}
assert.match(pivotFields, /aria-invalid="false"[^>]*value="0,25"/);
assert.match(pivotFields, /aria-invalid="true"[^>]*value="1000001"/);
assert.match(pivotFields, /Значение должно быть не больше 1000000/);

const leader = {id:'leader', sourceBodyId:'part', name:'Ведущее', position:[0,0,0], rotation:[0,0,0]};
const follower = {...leader,id:'follower',name:'Ведомое',position:[10,0,0]};
const instances = [leader,follower];
const markup = renderToStaticMarkup(createElement(AssemblyInstancesPanel,{
  instances, displayInstances:instances, groups:[], paths:new Map(), world:new Map(),
  bodies:[{id:'part',name:'Деталь'}], canCreateMate:true,
  mates:[{
    leaderId:leader.id, followerId:follower.id, translation:follower.position,
    quaternion:[0,0,0,1], hingeAngle:-90, hingeAxis:'Y',
  }],
  onCreateMate:noop,onDetach:noop,onEditParameter:noop,onChange:noop,onGroupsChange:noop,
}));
assert.match(markup, /Шарнир · ось Y · -90 ° · Ведущее/);
assert.match(markup, />Изменить угол шарнира<\/button>/);
const preview = renderToStaticMarkup(createElement(HingePreview,{
  mate:{
    leaderId:leader.id, followerId:follower.id, translation:follower.position,
    quaternion:[0,0,0,1], hingeAngle:90, hingeAxis:'Z', hingePivot:[4,1,0],
  },
}));
assert.match(preview, />X = 5 мм</);
assert.match(preview, />Y = 7 мм</);
assert.match(preview, />Z = 0 мм</);
console.log('PASS hinge angle and pivot validation, preview and occurrence row');
