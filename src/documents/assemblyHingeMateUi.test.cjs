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

const {MateParameterField,parseMateParameter} = require('./AssemblyFixedMateDialog.tsx');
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
console.log('PASS hinge angle validation and occurrence row');
