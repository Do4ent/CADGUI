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

const {CoaxialAngleField,CoaxialAngularLimitsFields,CoaxialDirection,coaxialLimitsInput,CoaxialLimitsFields,CoaxialPreview,hingeAxisInput,HingeAxisFields,HingePivotFields,HingePreview,MateParameterField,parseCoaxialAngle,parseCoaxialAngularLimits,parseCoaxialLimits,parseHingeAxis,parseHingePivot,resolveHingePivot,parseMateParameter,SliderPreview} = require('./AssemblyFixedMateDialog.tsx');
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
const manual = ['1', '0,25', '-3'];
const center = [-1.5, 0, 2];
assert.deepEqual(resolveHingePivot(manual, undefined, center), [1, 0.25, -3]);
assert.deepEqual(resolveHingePivot(['', '', ''], ['0','0','0'], center), center);
for (const invalid of [undefined, [0, Infinity, 0], [1000001, 0, 0]]) {
  assert.equal(resolveHingePivot(manual, ['0','0','0'], invalid), undefined);
}
const offset = ['1,5', '-0.25', '2'];
assert.deepEqual(resolveHingePivot(manual, offset, center), [0, -0.25, 4]);
assert.deepEqual(resolveHingePivot(manual, offset, [1, 2, 3]), [2.5, 1.75, 5]);
assert.deepEqual(resolveHingePivot(manual, ['0','0','999998'], center), [-1.5, 0, 1000000]);
for (const invalid of [['', '0','0'], ['-1000000','0','0'], ['0','0','999999'], ['0','0','Infinity']]) {
  assert.equal(resolveHingePivot(manual, invalid, center), undefined);
}
const offsetFields = renderToStaticMarkup(createElement(HingePivotFields,{
  values:manual, center, offset, onChange:noop, onOffset:noop,
}));
for (const axis of 'XYZ') assert.ok(offsetFields.includes(`Смещение от центра ${axis} (мм)`));
assert.match(offsetFields, /value="4"/);
const overflowFields = renderToStaticMarkup(createElement(HingePivotFields,{
  values:manual, center, offset:['0','0','999999'], onChange:noop, onOffset:noop,
}));
assert.match(overflowFields, /role="alert"/);
assert.doesNotMatch(overflowFields, /Точка оси X/);
const pivotFields = renderToStaticMarkup(createElement(HingePivotFields,{
  values:['0','0,25','1000001'], onChange:noop,
}));
for (const axis of ['X','Y','Z']) {
  assert.match(pivotFields, new RegExp(`<label[^>]*>.*?</span>Точка оси ${axis} \\(мм\\)</label>`));
}
assert.doesNotMatch(pivotFields, /Смещение от центра/);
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
const occurrenceMarkup = (hingeAxis, angularLimits) => renderToStaticMarkup(createElement(AssemblyInstancesPanel,{
  instances, displayInstances:instances, groups:[], paths:new Map(), world:new Map(),
  bodies:[{id:'part',name:'Деталь'}], canCreateMate:true,
  mates:[{
    leaderId:leader.id, followerId:follower.id, translation:follower.position,
    quaternion:[0,0,0,1], hingeAngle:-90, hingeAxis,
    ...(angularLimits?{angularLimits}:{}),
  }],
  onCreateMate:noop,onDetach:noop,onEditParameter:noop,onChange:noop,onGroupsChange:noop,
}));
const markup = occurrenceMarkup('Y');
assert.match(markup, /Шарнир · ось Y · -90 ° · Ведущее/);
assert.match(markup, />Изменить угол шарнира<\/button>/);
assert.doesNotMatch(markup, /Диапазон поворота/);
assert.match(occurrenceMarkup('Y',[-90.5,0]), /Диапазон поворота от -90,5° до 0°/);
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
const mateOccurrenceMarkup = mate => renderToStaticMarkup(createElement(AssemblyInstancesPanel,{
  instances, displayInstances:instances, groups:[], paths:new Map(), world:new Map(),
  bodies:[{id:'part',name:'Деталь'}], canCreateMate:true, mates:[mate],
  onCreateMate:noop,onDetach:noop,onEditParameter:noop,onChange:noop,onGroupsChange:noop,
}));
const legacyCoaxialMarkup = mateOccurrenceMarkup(legacyCoaxial);
assert.match(legacyCoaxialMarkup, /Соосность · Ведущее/);
assert.doesNotMatch(legacyCoaxialMarkup, /Изменить осевое смещение/);
const drivenCoaxialMarkup = mateOccurrenceMarkup(drivenCoaxial);
assert.match(drivenCoaxialMarkup, /Соосность · Ведущее/);
assert.match(drivenCoaxialMarkup, /Осевое смещение -12,5 мм/);
assert.match(drivenCoaxialMarkup, />Изменить осевое смещение<\/button>/);
assert.match(mateOccurrenceMarkup({...drivenCoaxial,axialOffset:0}), /Осевое смещение 0 мм/);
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
const spinningCoaxialMarkup = mateOccurrenceMarkup(spinningCoaxial);
assert.match(spinningCoaxialMarkup, /Осевое смещение -12,5 мм/);
assert.match(spinningCoaxialMarkup, /Угол поворота 90°/);
assert.match(spinningCoaxialMarkup, />Изменить смещение и угол<\/button>/);
assert.match(mateOccurrenceMarkup({...spinningCoaxial,coaxialAngle:0}), /Угол поворота 0°/);
const spinningCoaxialPreview = renderToStaticMarkup(createElement(CoaxialPreview,{mate:spinningCoaxial}));
assert.match(spinningCoaxialPreview, />X = 2 мм</);
assert.match(spinningCoaxialPreview, />Y = 12,5 мм</);
assert.match(spinningCoaxialPreview, />Z = 8 мм</);
console.log('PASS signed coaxial spin validation, preview and occurrence row');


const disabledLimits = coaxialLimitsInput();
const limitsMarkup = (input, offset) => renderToStaticMarkup(createElement(CoaxialLimitsFields,{input,offset,onChange:noop}));
assert.match(limitsMarkup(disabledLimits,0), /Ограничить осевой ход/);
assert.doesNotMatch(limitsMarkup(disabledLimits,0), /checked|Минимум|Максимум/);
assert.equal(parseCoaxialLimits(disabledLimits,0), null);
assert.equal(parseCoaxialLimits({...disabledLimits,enabled:true},0), undefined);

const existingLimits = coaxialLimitsInput([-20.5,-10]);
assert.deepEqual(existingLimits, {enabled:true,min:'-20.5',max:'-10'});
assert.deepEqual(parseCoaxialLimits({...existingLimits,min:'-20,5'},-10), [-20.5,-10]);
assert.deepEqual(parseCoaxialLimits(coaxialLimitsInput([-10,-10]),-10), [-10,-10]);
assert.deepEqual(parseCoaxialLimits(coaxialLimitsInput([-1e6,1e6]),-1e6), [-1e6,1e6]);
assert.equal(parseCoaxialLimits(existingLimits,undefined), undefined);
const activeLimitsMarkup = limitsMarkup(existingLimits,-10);
assert.match(activeLimitsMarkup, /checked/);
assert.match(activeLimitsMarkup, /Минимум \(мм\)/);
assert.match(activeLimitsMarkup, /Максимум \(мм\)/);
assert.doesNotMatch(activeLimitsMarkup, /role="alert"/);

assert.equal(parseCoaxialLimits(existingLimits,25), undefined);
assert.match(limitsMarkup(existingLimits,25), /Осевое смещение должно быть в пределах осевого хода/);
assert.deepEqual(parseCoaxialLimits({...existingLimits,max:'25'},25), [-20.5,25]);
assert.equal(parseCoaxialLimits({...existingLimits,enabled:false},25), null);

const invertedLimits = {...existingLimits,max:'-21'};
assert.equal(parseCoaxialLimits(invertedLimits,-20.5), undefined);
assert.match(limitsMarkup(invertedLimits,-20.5), /Минимум не может превышать максимум/);
for (const invalid of ['', '1x', 'Infinity', '1000000,1', '-1000000,1']) {
  const invalidLimits = {...existingLimits,max:invalid};
  assert.equal(parseCoaxialLimits(invalidLimits,-10), undefined);
  assert.match(limitsMarkup(invalidLimits,-10), /aria-invalid="true"/);
}
assert.doesNotMatch(drivenCoaxialMarkup, /Осевой ход/);
assert.match(mateOccurrenceMarkup({...drivenCoaxial,axialLimits:[-20.5,-10]}), /Осевой ход от -20,5 до -10 мм/);
assert.match(mateOccurrenceMarkup({...spinningCoaxial,axialLimits:[-20.5,-10]}), /Осевой ход от -20,5 до -10 мм/);
console.log('PASS optional coaxial travel validation and occurrence rows');

const angularLimitsMarkup = (input, angle) =>
  renderToStaticMarkup(createElement(CoaxialAngularLimitsFields,{input,angle,onChange:noop}));
assert.match(angularLimitsMarkup(disabledLimits,0), /Ограничить угол поворота/);
assert.doesNotMatch(angularLimitsMarkup(disabledLimits,0), /checked|Минимум|Максимум/);
assert.equal(parseCoaxialAngularLimits(disabledLimits,0), null);
assert.equal(parseCoaxialAngularLimits({...disabledLimits,enabled:true},0), undefined);

const angularStops = {...coaxialLimitsInput([-45.5,90]),min:'-45,5'};
assert.deepEqual(parseCoaxialAngularLimits(angularStops,90), [-45.5,90]);
assert.deepEqual(parseCoaxialAngularLimits(angularStops,-45.5), [-45.5,90]);
assert.deepEqual(parseCoaxialAngularLimits(coaxialLimitsInput([-180,-180]),-180), [-180,-180]);
assert.deepEqual(parseCoaxialAngularLimits(coaxialLimitsInput([-180,180]),180), [-180,180]);
assert.equal(parseCoaxialAngularLimits(angularStops,undefined), undefined);
assert.match(angularLimitsMarkup(angularStops,90), /checked/);
assert.match(angularLimitsMarkup(angularStops,90), /Минимум \(°\)/);
assert.match(angularLimitsMarkup(angularStops,90), /Максимум \(°\)/);
assert.doesNotMatch(angularLimitsMarkup(angularStops,90), /role="alert"/);

assert.equal(parseCoaxialAngularLimits(angularStops,95), undefined);
assert.match(angularLimitsMarkup(angularStops,95), /Угол поворота должен быть в пределах диапазона поворота/);
assert.deepEqual(parseCoaxialAngularLimits({...angularStops,max:'95'},95), [-45.5,95]);
assert.equal(parseCoaxialAngularLimits({...angularStops,enabled:false},95), null);
assert.equal(parseCoaxialAngularLimits({...angularStops,max:'-50'},0), undefined);
assert.match(angularLimitsMarkup({...angularStops,max:'-50'},0), /Минимум не может превышать максимум/);
for (const invalid of ['', '1x', 'Infinity', '180,1', '-180,1']) {
  const invalidStops = {...angularStops,max:invalid};
  assert.equal(parseCoaxialAngularLimits(invalidStops,0), undefined);
  assert.match(angularLimitsMarkup(invalidStops,0), /aria-invalid="true"/);
}

assert.doesNotMatch(drivenCoaxialMarkup, /Диапазон поворота/);
assert.doesNotMatch(spinningCoaxialMarkup, /Диапазон поворота/);
const coaxialWithBothLimits = mateOccurrenceMarkup({...spinningCoaxial,axialLimits:[-20.5,-10],angularLimits:[-45.5,90]});
assert.match(coaxialWithBothLimits, /Осевой ход от -20,5 до -10 мм/);
assert.match(coaxialWithBothLimits, /Диапазон поворота от -45,5° до 90°/);
console.log('PASS optional coaxial angular limit validation and occurrence rows');

assert.equal(parseMateParameter('slider', '-12,5'), -12.5);
assert.equal(parseMateParameter('slider', '+1000000'), 1000000);
for (const input of ['', '1000000.1', '-1000000.1', 'Infinity', '-2,5x']) {
  assert.equal(parseMateParameter('slider', input), undefined);
  const field = renderToStaticMarkup(createElement(MateParameterField,{kind:'slider',value:input,onChange:noop}));
  assert.match(field, /Осевое смещение \(мм\)/);
  assert.match(field, /aria-invalid="true"/);
}
const sliderAxisFields = renderToStaticMarkup(createElement(HingeAxisFields,{
  label:'Ось ползуна',input:hingeAxisInput('X'),onChange:noop,
}));
assert.match(sliderAxisFields, /aria-label="Ось ползуна"/);
assert.match(sliderAxisFields, /<option value="X" selected="">X/);
const sliderMate = {
  leaderId:leader.id, followerId:follower.id, translation:follower.position,
  quaternion:[0,0,0,1], sliderAxis:[0,-2,0], sliderOffset:-12.5, axialLimits:[-20.5,-10],
};
const sliderOccurrence = mateOccurrenceMarkup(sliderMate);
assert.match(sliderOccurrence, /Ползун · ось \(0; -2; 0\) · -12.5 мм · Ведущее/);
assert.match(sliderOccurrence, /Осевой ход от -20,5 до -10 мм/);
assert.match(sliderOccurrence, />Изменить смещение ползуна<\/button>/);
const sliderPreview = renderToStaticMarkup(createElement(SliderPreview,{mate:sliderMate}));
assert.match(sliderPreview, /data-slider-preview/);
assert.match(sliderPreview, />X = 10 мм</);
assert.match(sliderPreview, />Y = 12,5 мм</);
assert.match(sliderPreview, />Z = 0 мм</);
console.log('PASS signed slider offset validation, axis, preview and occurrence row');
