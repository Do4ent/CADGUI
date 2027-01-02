const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {buildAssemblyModelTree} = require('./buildAssemblyModelTree.ts');
const placement = (id, name, parentId) => ({id, name, parentId, position: [0, 0, 0], rotation: [0, 0, 0]});
const instance = (...fields) => ({...placement(...fields), sourceBodyId: 'shared-source'});
const groups = [
  placement('housing', 'Корпус'),
  placement('empty', 'Пустая сборка'),
  placement('drive', 'Привод', 'housing'),
];
const instances = [
  instance('input', 'Вал', 'drive'),
  instance('cover', 'Крышка', 'housing'),
  instance('output', 'Вал'),
];
const row = (id, name, depth, kind) => ({id, name, depth, kind, visible: true});
const allRows = [
  row('housing', 'Корпус', 0, 'group'),
  row('drive', 'Привод', 1, 'group'),
  row('input', 'Вал', 2, 'instance'),
  row('cover', 'Крышка', 1, 'instance'),
  row('empty', 'Пустая сборка', 0, 'group'),
  row('output', 'Вал', 0, 'instance'),
];
const original = structuredClone({instances, groups});
const result = rows => ({rows, total: 3, visible: 3});

assert.deepEqual(buildAssemblyModelTree(instances, groups, ''), result(allRows));
assert.deepEqual(buildAssemblyModelTree(instances, groups, ' ВАЛ '),
  result([allRows[0], allRows[1], allRows[2], allRows[5]]));
assert.deepEqual(buildAssemblyModelTree(instances, groups, 'корпус'), result(allRows.slice(0, 4)));
assert.deepEqual(buildAssemblyModelTree(instances, groups, 'привод'), result(allRows.slice(0, 3)));
assert.deepEqual(buildAssemblyModelTree(instances, groups, 'пустая'), result([allRows[4]]));
assert.deepEqual(buildAssemblyModelTree(instances, groups, 'missing'), result([]));
const hidden = new Set(['input', 'housing', 'removed-occurrence']);
assert.deepEqual(buildAssemblyModelTree(instances, groups, 'Вал', hidden), {
  rows: [allRows[0], allRows[1], {...allRows[2], visible: false}, allRows[5]],
  total: 3,
  visible: 2,
});
assert.deepEqual(buildAssemblyModelTree(instances, groups, 'missing', hidden), {rows: [], total: 3, visible: 2});
assert.deepEqual(buildAssemblyModelTree([], [], '  '), {rows: [], total: 0, visible: 0});
assert.deepEqual({instances, groups}, original);

console.log('PASS assembly model tree nesting, occurrence counts and filtering');
