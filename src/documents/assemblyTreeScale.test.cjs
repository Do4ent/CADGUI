'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const {performance} = require('node:perf_hooks');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {buildAssemblySearchIndex} = require('./assemblyTreeSearch.ts');
const {MAX_ASSEMBLY_GROUPS} = require('./assemblyHierarchy.ts');
const {buildAssemblyModelTree} = require('./buildAssemblyModelTree.ts');

// Exercise the tree projection directly. Saved assemblies currently allow only 100 occurrences.
const total = 10_000;
const placement = (id, name, parentId) => Object.freeze({
  id, name, ...(parentId === undefined ? {} : {parentId}),
  position: Object.freeze([0, 0, 0]), rotation: Object.freeze([0, 0, 0]),
});

for (const shape of ['wide', 'deep']) {
  const groups = Object.freeze(Array.from({length: MAX_ASSEMBLY_GROUPS}, (_, index) => placement(
    `group-${index}`, `Module ${index}`, shape === 'deep' && index > 0 ? `group-${index - 1}` : undefined,
  )));
  const instances = Object.freeze(Array.from({length: total}, (_, index) => Object.freeze({
    ...placement(`occurrence-${index}`, index === total - 1 ? 'Service hatch' : `Fastener ${index}`,
      groups[Math.floor(index * groups.length / total)].id),
    sourceBodyId: index === total - 1 ? 'hatch' : 'fastener',
  })));
  const target = instances.at(-1);
  const hidden = new Set([instances[0].id, target.id]);
  const collapsed = new Set(groups.map(group => group.id));
  const original = structuredClone({instances, groups, hidden, collapsed});

  function project(scenario, filter, folded) {
    const start = performance.now();
    const result = buildAssemblyModelTree(instances, groups, filter, hidden, folded);
    console.log(`Assembly tree ${shape}, ${scenario}: ${(performance.now() - start).toFixed(1)} ms`);
    assert.equal(result.total, total);
    assert.equal(result.visible, total - 2);
    return result.rows;
  }

  const open = project('all groups open', '');
  assert.equal(open.length, total + groups.length);
  assert.equal(new Set(open.map(row => row.id)).size, open.length);
  const openGroups = open.filter(row => row.kind === 'group');
  assert.deepEqual(openGroups.map(row => row.id), groups.map(group => group.id));
  assert.ok(openGroups.every(row => row.visible && row.expanded && row.forcedOpen === undefined));
  const openInstances = open.filter(row => row.kind === 'instance');
  const expectedOrder = shape === 'deep' ? groups.toReversed() : groups;
  const instancesByGroup = Map.groupBy(instances, instance => instance.parentId);
  assert.deepEqual(openInstances.map(row => row.id),
    expectedOrder.flatMap(group => instancesByGroup.get(group.id).map(instance => instance.id)));
  assert.deepEqual(openInstances.filter(row => !row.visible).map(row => row.id).sort(), [...hidden].sort());

  const folded = project('all groups folded', '', collapsed);
  const rootGroups = groups.filter(group => group.parentId === undefined);
  assert.deepEqual(folded, rootGroups.map(({id, name}) => ({
    id, name, depth: 0, kind: 'group', visible: true, expanded: false,
  })));

  const filtered = project('filtered hidden occurrence', ' SERVICE HATCH ', collapsed);
  const path = shape === 'deep' ? groups : [groups.at(-1)];
  assert.deepEqual(filtered, [
    ...path.map(({id, name}, depth) => ({
      id, name, depth, kind: 'group', visible: true, expanded: true, forcedOpen: true,
    })),
    {id: target.id, name: target.name, depth: path.length, kind: 'instance', visible: false},
  ]);

  const search = buildAssemblySearchIndex(instances, [{id:'hatch', name:'Access panel', color:'#aabbcc', visible:true}]);
  const byProperty = buildAssemblyModelTree(instances, groups, '#AABBCC', hidden, collapsed, search);
  assert.deepEqual(byProperty.rows, filtered);
  assert.deepEqual({instances, groups, hidden, collapsed}, original);
}

console.log('PASS assembly model tree projection at 10,000 occurrences');
