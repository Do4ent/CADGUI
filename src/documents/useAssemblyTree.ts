import {useEffect, useLayoutEffect, useMemo, useState} from 'react';
import {buildAssemblySearchIndex} from './assemblyTreeSearch';
import type {ExactBody} from '../kernel/types';
import type {AssemblyGroup} from './assemblyHierarchy';
import type {AssemblyInstance} from './assemblyInstances';
import {buildAssemblyModelTree} from './buildAssemblyModelTree';

const none: ReadonlySet<string> = new Set();

const foldKey = 'bendcore.assembly.folds.v1';
type Preferences = Map<string, ReadonlySet<string>>;

function loadFolds(): Preferences {
  const result: Preferences = new Map();
  try {
    const entries: unknown = JSON.parse(sessionStorage.getItem(foldKey) ?? '[]');
    if (Array.isArray(entries)) {
      for (const entry of entries) {
        if (!Array.isArray(entry)) continue;
        const [id, groups] = entry;
        if (typeof id === 'string' && Array.isArray(groups) && groups.every(v => typeof v === 'string'))
          result.set(id, new Set(groups));
      }
    }
  } catch { /* Storage can be unavailable or contain stale UI data. */ }
  return result;
}

function toggleId(current: Preferences, documentId: string, id: string) {
  const next = new Map(current);
  const ids = new Set(current.get(documentId));
  if (!ids.delete(id)) ids.add(id);
  if (ids.size) next.set(documentId, ids);
  else next.delete(documentId);
  return next;
}

/** View preferences never change occurrence identity, BOM membership or mate geometry. */
export function useAssemblyTree(
  documentId: string, tabs: readonly {id: string}[], enabled: boolean,
  instances: readonly AssemblyInstance[], groups: readonly AssemblyGroup[], filter: string, bodies: readonly ExactBody[],
) {
  const [byDocument, setByDocument] = useState(new Map<string, ReadonlySet<string>>());
  const [folds, setFolds] = useState(loadFolds);
  const collapsed = folds.get(documentId) ?? none;
  useEffect(() => {
    try {
      if (folds.size) sessionStorage.setItem(foldKey, JSON.stringify([...folds].map(([id, ids]) => [id, [...ids]])));
      else sessionStorage.removeItem(foldKey);
    } catch { /* In-memory disclosure still works when storage is blocked. */ }
  }, [folds]);
  const hidden = byDocument.get(documentId) ?? none;
  const [selectedId, select] = useState<string>();
  const selected = enabled ? instances.find(item => item.id === selectedId) : undefined;
  useLayoutEffect(() => select(undefined), [documentId, enabled]);
  useLayoutEffect(() => {
    if (selectedId && !selected) select(undefined);
  }, [selectedId, selected]);
  useLayoutEffect(() => {
    const open = new Set(tabs.map(tab => tab.id));
    function prune(current: Preferences) {
      if ([...current.keys()].every(id => open.has(id))) return current;
      return new Map([...current].filter(([id]) => open.has(id)));
    }
    if (byDocument.size) setByDocument(prune);
    if (folds.size) setFolds(prune);
  }, [tabs, byDocument.size, folds.size]);

  function toggle(id: string) {
    setByDocument(current => toggleId(current, documentId, id));
  }

  function toggleGroup(id: string) {
    if (!filter.trim()) setFolds(current => toggleId(current, documentId, id));
  }

  function showAll() {
    setByDocument(current => {
      const next = new Map(current);
      next.delete(documentId);
      return next;
    });
  }

  const expandable = useMemo(() => {
    const parents = new Set<string>();
    if (enabled) {
      for (const item of groups) if (item.parentId) parents.add(item.parentId);
      for (const item of instances) if (item.parentId) parents.add(item.parentId);
    }
    return parents;
  }, [enabled, groups, instances]);

  function setAllCollapsed(value: boolean) {
    if (filter.trim() || !expandable.size) return;
    setFolds(current => {
      const next = new Map(current);
      if (value) next.set(documentId, expandable);
      else next.delete(documentId);
      return next;
    });
  }

  const filtering = !!filter.trim();
  const searchIndex = useMemo(() => enabled && filtering ? buildAssemblySearchIndex(instances, bodies) : undefined,
    [enabled, filtering, instances, bodies]);
  const tree = useMemo(() => enabled ? buildAssemblyModelTree(instances, groups, filter, hidden, collapsed, searchIndex)
    : {rows: [], total: 0, visible: 0}, [enabled, instances, groups, filter, hidden, collapsed, searchIndex]);
  return {...tree, hidden, selected, select, toggle, toggleGroup, showAll, setAllCollapsed, filtering,
    canCollapse: [...expandable].some(id => !collapsed.has(id)),
    canExpand: [...expandable].some(id => collapsed.has(id)),
  };
}
