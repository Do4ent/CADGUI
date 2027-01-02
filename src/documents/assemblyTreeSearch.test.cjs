const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {buildAssemblySearchIndex} = require('./assemblyTreeSearch.ts');

const body = {
  id: 'shared-body', name: 'Корпус резьбовой', color: '#AA1234', visible: false,
  brep: 'CASCADE Topology V1', tube: {kind: 'reducer', diameter: 40, endDiameter: 20, wall: 2, length: 60},
};
const occurrence = {
  id: 'left-occurrence', name: 'Левый', designation: 'АБВ.034-КР', sourceBodyId: body.id, parentId: 'rear-frame',
  position: [12.5, 30, 100], rotation: [15, 20, 45],
};
const occurrences = [
  occurrence,
  {...occurrence, id: 'right-occurrence', name: 'Правый', designation: 'DEF.42'},
  {id: 'offline-occurrence', name: 'Крышка', sourceBodyId: 'offline-body', position: [0, 0, 0], rotation: [0, 0, 0]},
];

const index = buildAssemblySearchIndex(occurrences, [body]);
const matches = query => [...index].filter(([, value]) => value.includes(query.toLowerCase())).map(([id]) => id);

for (const query of ['КОРПУС РЕЗЬБО', 'SHARED-BODY', '#AA1234', 'Тело скрыто', 'Конический переход', 'rear-frame', '12.5, 30', '15, 20, 45']) {
  assert.deepEqual(matches(query), ['left-occurrence', 'right-occurrence'], query);
}
assert.deepEqual(matches('АБВ.034'), ['left-occurrence']);
assert.deepEqual(matches('def.42'), ['right-occurrence']);
assert.deepEqual(matches('ЛЕВЫЙ'), ['left-occurrence']);
assert.deepEqual(matches('RIGHT-OCCURRENCE'), ['right-occurrence']);
assert.deepEqual(matches('КРЫШКА'), ['offline-occurrence']);
assert.deepEqual(matches('OFFLINE-BODY'), ['offline-occurrence']);
assert.deepEqual(matches('CASCADE Topology'), []);
assert.deepEqual(matches('Левый АБВ'), []);
assert.equal(buildAssemblySearchIndex([], [body]).size, 0);

console.log('PASS assembly search index fields, independent designations and missing sources');
