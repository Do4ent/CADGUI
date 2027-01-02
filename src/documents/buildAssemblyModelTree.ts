import type {AssemblyGroup} from './assemblyHierarchy';
import type {AssemblyInstance} from './assemblyInstances';

export type AssemblyModelTreeRow = {
  id: string;
  name: string;
  depth: number;
  kind: 'group' | 'instance';
  visible: boolean;
};

export function buildAssemblyModelTree(
  instances: readonly AssemblyInstance[],
  groups: readonly AssemblyGroup[],
  filter: string,
  hidden: ReadonlySet<string> = new Set(),
): {rows: AssemblyModelTreeRow[]; total: number; visible: number} {
  const childrenByParent = new Map<string | undefined, Omit<AssemblyModelTreeRow, 'depth' | 'visible'>[]>();
  function addChildren(items: readonly (AssemblyGroup | AssemblyInstance)[], kind: AssemblyModelTreeRow['kind']) {
    for (const {id, name, parentId} of items) {
      const row = {id, name, kind};
      const siblings = childrenByParent.get(parentId);
      if (siblings) siblings.push(row);
      else childrenByParent.set(parentId, [row]);
    }
  }
  addChildren(groups, 'group');
  addChildren(instances, 'instance');

  const query = filter.trim().toLowerCase();
  const rows: AssemblyModelTreeRow[] = [];
  function visit(parentId: string | undefined, depth: number, ancestorMatches: boolean) {
    for (const row of childrenByParent.get(parentId) ?? []) {
      const matches = ancestorMatches || row.name.toLowerCase().includes(query);
      const index = rows.length;
      rows.push({...row, depth, visible: row.kind === 'group' || !hidden.has(row.id)});
      if (row.kind === 'group') visit(row.id, depth + 1, matches);
      if (!matches && rows.length === index + 1) rows.pop();
    }
  }
  visit(undefined, 0, false);

  const visible = instances.filter(instance => !hidden.has(instance.id)).length;
  return {rows, total: instances.length, visible};
}
