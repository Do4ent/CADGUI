import type {AssemblyGroup} from './assemblyHierarchy';
import type {AssemblyInstance} from './assemblyInstances';

export type AssemblyModelTreeRow = {
  id: string;
  name: string;
  designation?: string;
  depth: number;
  kind: 'group' | 'instance';
  visible: boolean;
  expanded?: boolean;
  forcedOpen?: boolean;
};

export function buildAssemblyModelTree(
  instances: readonly AssemblyInstance[],
  groups: readonly AssemblyGroup[],
  filter: string,
  hidden: ReadonlySet<string> = new Set(),
  collapsed: ReadonlySet<string> = new Set(),
  searchIndex?: ReadonlyMap<string, string>,
): {rows: AssemblyModelTreeRow[]; total: number; visible: number} {
  const childrenByParent = new Map<string | undefined, Omit<AssemblyModelTreeRow, 'depth' | 'visible'>[]>();
  function addChildren(items: readonly (AssemblyGroup | AssemblyInstance)[], kind: AssemblyModelTreeRow['kind']) {
    for (const item of items) {
      const {id, name, parentId} = item;
      const row = {id, name, kind, ...('designation' in item ? {designation: item.designation} : {})};
      const siblings = childrenByParent.get(parentId);
      if (siblings) siblings.push(row);
      else childrenByParent.set(parentId, [row]);
    }
  }
  addChildren(groups, 'group');
  addChildren(instances, 'instance');

  const query = filter.trim().toLowerCase();
  const filtering = query.length > 0;
  const rows: AssemblyModelTreeRow[] = [];
  function visit(parentId: string | undefined, depth: number, ancestorMatches: boolean) {
    for (const row of childrenByParent.get(parentId) ?? []) {
      const matches = ancestorMatches || row.name.toLowerCase().includes(query) ||
        (row.kind === 'instance' && !!searchIndex?.get(row.id)?.includes(query));
      const index = rows.length;
      const treeRow: AssemblyModelTreeRow = {
        ...row, depth, visible: row.kind === 'group' || !hidden.has(row.id),
      };
      rows.push(treeRow);
      if (row.kind === 'group' && childrenByParent.has(row.id)) {
        treeRow.expanded = filtering || !collapsed.has(row.id);
        if (filtering) treeRow.forcedOpen = true;
        if (treeRow.expanded) visit(row.id, depth + 1, matches);
      }
      if (!matches && rows.length === index + 1) rows.pop();
    }
  }
  visit(undefined, 0, false);

  const visible = instances.filter(instance => !hidden.has(instance.id)).length;
  return {rows, total: instances.length, visible};
}
