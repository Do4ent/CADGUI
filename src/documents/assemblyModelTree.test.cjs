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
  {...row('housing', 'Корпус', 0, 'group'), expanded: true},
  {...row('drive', 'Привод', 1, 'group'), expanded: true},
  row('input', 'Вал', 2, 'instance'),
  row('cover', 'Крышка', 1, 'instance'),
  row('empty', 'Пустая сборка', 0, 'group'),
  row('output', 'Вал', 0, 'instance'),
];
const filteredRows = allRows.map(item => item.expanded ? {...item, forcedOpen: true} : item);
const original = structuredClone({instances, groups});
const result = rows => ({rows, total: 3, visible: 3});

assert.deepEqual(buildAssemblyModelTree(instances, groups, ''), result(allRows));
assert.deepEqual(buildAssemblyModelTree(instances, groups, ' ВАЛ '),
  result([filteredRows[0], filteredRows[1], filteredRows[2], filteredRows[5]]));
assert.deepEqual(buildAssemblyModelTree(instances, groups, 'корпус'), result(filteredRows.slice(0, 4)));
assert.deepEqual(buildAssemblyModelTree(instances, groups, 'привод'), result(filteredRows.slice(0, 3)));
assert.deepEqual(buildAssemblyModelTree(instances, groups, 'пустая'), result([allRows[4]]));
assert.deepEqual(buildAssemblyModelTree(instances, groups, 'missing'), result([]));
const hidden = new Set(['input', 'housing', 'removed-occurrence']);
assert.deepEqual(buildAssemblyModelTree(instances, groups, 'Вал', hidden), {
  rows: [filteredRows[0], filteredRows[1], {...filteredRows[2], visible: false}, filteredRows[5]],
  total: 3,
  visible: 2,
});
assert.deepEqual(buildAssemblyModelTree(instances, groups, 'missing', hidden), {rows: [], total: 3, visible: 2});
const collapsed = new Set(['housing', 'drive', 'empty', 'input', 'removed-group']);
assert.deepEqual(buildAssemblyModelTree(instances, groups, '', hidden, collapsed), {
  rows: [{...allRows[0], expanded: false}, allRows[4], allRows[5]],
  total: 3,
  visible: 2,
});
assert.deepEqual(buildAssemblyModelTree(instances, groups, ' ВАЛ ', hidden, collapsed), {
  rows: [filteredRows[0], filteredRows[1], {...filteredRows[2], visible: false}, filteredRows[5]],
  total: 3,
  visible: 2,
});
assert.deepEqual(buildAssemblyModelTree(instances, groups, 'корпус', undefined, collapsed),
  result(filteredRows.slice(0, 4)));
assert.deepEqual(buildAssemblyModelTree(instances, groups, '  ', undefined, new Set(['drive'])),
  result([allRows[0], {...allRows[1], expanded: false}, ...allRows.slice(3)]));
assert.deepEqual([...collapsed], ['housing', 'drive', 'empty', 'input', 'removed-group']);
assert.deepEqual(buildAssemblyModelTree([], [], '  '), {rows: [], total: 0, visible: 0});
assert.deepEqual({instances, groups}, original);

console.log('PASS assembly model tree nesting, collapse, occurrence counts and filtering');
