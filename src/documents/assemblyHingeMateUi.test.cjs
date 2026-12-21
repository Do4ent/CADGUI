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

const {CoaxialAngleField,CoaxialDirection,CoaxialPreview,hingeAxisInput,HingeAxisFields,HingePivotFields,HingePreview,MateParameterField,parseCoaxialAngle,parseHingeAxis,parseHingePivot,parseMateParameter} = require('./AssemblyFixedMateDialog.tsx');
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

assert.equal(parseHingeAxis(hingeAxisInput()), 'Z');
assert.equal(parseHingeAxis(hingeAxisInput('X')), 'X');
assert.deepEqual(hingeAxisInput([-3,0.25,6]), {mode:'custom',values:['-3','0.25','6']});
assert.deepEqual(parseHingeAxis({mode:'custom',values:[' -1e6 ', '0,25', '2']}), [-1000000,0.25,2]);
assert.equal(parseHingeAxis({mode:'custom',values:['0', '-0', '0,0']}), undefined);
for (const text of ['1000000.1', '-1000000.1', '2,5x', '1e999', 'Infinity', '0x10', '']) {
  assert.equal(parseHingeAxis({mode:'custom',values:['1',text,'0']}), undefined);
}

const principalAxisFields = renderToStaticMarkup(createElement(HingeAxisFields,{
  input:hingeAxisInput('X'),onChange:noop,
}));
assert.match(principalAxisFields, /<option value="X" selected="">X/);
assert.match(principalAxisFields, /<option value="custom">Произвольное направление/);
assert.doesNotMatch(principalAxisFields, /Направление X/);

const directionFields = renderToStaticMarkup(createElement(HingeAxisFields,{
  input:{mode:'custom',values:['0','0,25','1000001']},onChange:noop,
}));
for (const axis of ['X','Y','Z']) {
  assert.match(directionFields, new RegExp(`<label[^>]*>.*?</span>Направление ${axis}</label>`));
}
assert.match(directionFields, /aria-invalid="false"[^>]*value="0,25"/);
assert.match(directionFields, /aria-invalid="true"[^>]*value="1000001"/);
assert.match(directionFields, /Значение должно быть не больше 1000000/);
assert.doesNotMatch(directionFields, /Задайте ненулевое направление оси/);

const zeroDirectionFields = renderToStaticMarkup(createElement(HingeAxisFields,{
  input:hingeAxisInput([0,0,0]),onChange:noop,
}));
assert.match(zeroDirectionFields, /role="alert">Задайте ненулевое направление оси/);

const leader = {id:'leader', sourceBodyId:'part', name:'Ведущее', position:[0,0,0], rotation:[0,0,0]};
const follower = {...leader,id:'follower',name:'Ведомое',position:[10,0,0]};
const instances = [leader,follower];
const occurrenceMarkup = hingeAxis => renderToStaticMarkup(createElement(AssemblyInstancesPanel,{
  instances, displayInstances:instances, groups:[], paths:new Map(), world:new Map(),
  bodies:[{id:'part',name:'Деталь'}], canCreateMate:true,
  mates:[{
    leaderId:leader.id, followerId:follower.id, translation:follower.position,
    quaternion:[0,0,0,1], hingeAngle:-90, hingeAxis,
  }],
  onCreateMate:noop,onDetach:noop,onEditParameter:noop,onChange:noop,onGroupsChange:noop,
}));
const markup = occurrenceMarkup('Y');
assert.match(markup, /Шарнир · ось Y · -90 ° · Ведущее/);
assert.match(markup, />Изменить угол шарнира<\/button>/);
assert.match(occurrenceMarkup([-3,0.25,6]), /Шарнир · ось \(-3; 0,25; 6\) · -90 ° · Ведущее/);
const previewMarkup = hingeAxis => renderToStaticMarkup(createElement(HingePreview,{
  mate:{
    leaderId:leader.id, followerId:follower.id, translation:follower.position,
    quaternion:[0,0,0,1], hingeAngle:90, hingeAxis, hingePivot:[4,1,0],
  },
}));
const preview = previewMarkup('Z');
assert.match(preview, />X = 5 мм</);
assert.match(preview, />Y = 7 мм</);
assert.match(preview, />Z = 0 мм</);
const customPreview = previewMarkup([1,1,0]);
assert.match(customPreview, /вокруг \(1; 1; 0\)/);
assert.match(customPreview, />X = 6,5 мм</);
assert.match(customPreview, />Y = 3,5 мм</);
assert.match(customPreview, />Z = -4,9497 мм</);
console.log('PASS hinge angle, pivot and direction validation, preview and occurrence row');

for (const [input, expected] of [['0', 0], ['-12,5', -12.5], ['+12,5', 12.5], ['-1000000', -1000000], ['1000000', 1000000]]) {
  assert.equal(parseMateParameter('coaxial', input), expected);
}
for (const input of ['', '1000000.1', '-1000000.1', 'Infinity', '-1,2x']) {
  assert.equal(parseMateParameter('coaxial', input), undefined);
  const field = renderToStaticMarkup(createElement(MateParameterField,{kind:'coaxial',value:input,onChange:noop}));
  assert.match(field, /Осевое смещение \(мм\)/);
  assert.match(field, /aria-invalid="true"/);
}

const legacyCoaxial = {
  leaderId:leader.id, followerId:follower.id, translation:follower.position,
  quaternion:[0,0,0,1], coaxial:true,
};
const drivenCoaxial = {...legacyCoaxial,coaxialAxis:[0,-1,0],axialOffset:-12.5};
const coaxialOccurrenceMarkup = mate => renderToStaticMarkup(createElement(AssemblyInstancesPanel,{
  instances, displayInstances:instances, groups:[], paths:new Map(), world:new Map(),
  bodies:[{id:'part',name:'Деталь'}], canCreateMate:true, mates:[mate],
  onCreateMate:noop,onDetach:noop,onEditParameter:noop,onChange:noop,onGroupsChange:noop,
}));
const legacyCoaxialMarkup = coaxialOccurrenceMarkup(legacyCoaxial);
assert.match(legacyCoaxialMarkup, /Соосность · Ведущее/);
assert.doesNotMatch(legacyCoaxialMarkup, /Изменить осевое смещение/);
const drivenCoaxialMarkup = coaxialOccurrenceMarkup(drivenCoaxial);
assert.match(drivenCoaxialMarkup, /Соосность · Ведущее/);
assert.match(drivenCoaxialMarkup, /Осевое смещение -12,5 мм/);
assert.match(drivenCoaxialMarkup, />Изменить осевое смещение<\/button>/);
assert.match(coaxialOccurrenceMarkup({...drivenCoaxial,axialOffset:0}), /Осевое смещение 0 мм/);
const coaxialDirection = renderToStaticMarkup(createElement(CoaxialDirection,{axis:drivenCoaxial.coaxialAxis}));
assert.match(coaxialDirection, /Направление оси ведущего \(0; -1; 0\)/);
const coaxialPreview = renderToStaticMarkup(createElement(CoaxialPreview,{mate:drivenCoaxial}));
assert.match(coaxialPreview, /data-coaxial-preview/);
assert.match(coaxialPreview, />X = 10 мм</);
assert.match(coaxialPreview, />Y = 12,5 мм</);
assert.match(coaxialPreview, />Z = 0 мм</);
console.log('PASS signed coaxial offset validation, preview and legacy occurrence row');

for (const [input, expected] of [['0', 0], ['-12,5', -12.5], ['+12,5', 12.5], ['-180', -180], ['180', 180]]) {
  assert.equal(parseCoaxialAngle(input), expected);
  const field = renderToStaticMarkup(createElement(CoaxialAngleField,{value:input,onChange:noop}));
  assert.match(field, /Угол поворота \(°\)/);
  assert.match(field, /aria-invalid="false"/);
}
for (const input of ['', ' ', '180,01', '-180.01', 'Infinity', '-1,2x']) {
  assert.equal(parseCoaxialAngle(input), undefined);
  const field = renderToStaticMarkup(createElement(CoaxialAngleField,{value:input,onChange:noop}));
  assert.match(field, /aria-invalid="true"/);
}

const spinningCoaxial = {...drivenCoaxial,coaxialPivot:[2,0,0],coaxialAngle:90};
assert.doesNotMatch(legacyCoaxialMarkup, /Угол поворота|Изменить смещение и угол/);
assert.doesNotMatch(drivenCoaxialMarkup, /Угол поворота|Изменить смещение и угол/);
const spinningCoaxialMarkup = coaxialOccurrenceMarkup(spinningCoaxial);
assert.match(spinningCoaxialMarkup, /Осевое смещение -12,5 мм/);
assert.match(spinningCoaxialMarkup, /Угол поворота 90°/);
assert.match(spinningCoaxialMarkup, />Изменить смещение и угол<\/button>/);
assert.match(coaxialOccurrenceMarkup({...spinningCoaxial,coaxialAngle:0}), /Угол поворота 0°/);
const spinningCoaxialPreview = renderToStaticMarkup(createElement(CoaxialPreview,{mate:spinningCoaxial}));
assert.match(spinningCoaxialPreview, />X = 2 мм</);
assert.match(spinningCoaxialPreview, />Y = 12,5 мм</);
assert.match(spinningCoaxialPreview, />Z = 8 мм</);
console.log('PASS signed coaxial spin validation, preview and occurrence row');
