import {useLayoutEffect, useMemo, useState} from 'react';
import type {AssemblyGroup} from './assemblyHierarchy';
import type {AssemblyInstance} from './assemblyInstances';
import {buildAssemblyModelTree} from './buildAssemblyModelTree';

const none: ReadonlySet<string> = new Set();

/** View preferences never change occurrence identity, BOM membership or mate geometry. */
export function useAssemblyTree(
  documentId: string, tabs: readonly {id: string}[], enabled: boolean,
  instances: readonly AssemblyInstance[], groups: readonly AssemblyGroup[], filter: string,
) {
  const [byDocument, setByDocument] = useState(new Map<string, ReadonlySet<string>>());
  const hidden = byDocument.get(documentId) ?? none;
  const [selectedId, select] = useState<string>();
  const selected = enabled ? instances.find(item => item.id === selectedId) : undefined;
  useLayoutEffect(() => select(undefined), [documentId, enabled]);
  useLayoutEffect(() => {
    if (selectedId && !selected) select(undefined);
  }, [selectedId, selected]);
  useLayoutEffect(() => {
    const closed = [...byDocument.keys()].filter(id => !tabs.some(tab => tab.id === id));
    if (!closed.length) return;
    setByDocument(current => {
      const next = new Map(current);
      for (const id of closed) next.delete(id);
      return next;
    });
  }, [tabs, byDocument]);

  function toggle(id: string) {
    setByDocument(current => {
      const next = new Map(current);
      const ids = new Set(current.get(documentId));
      if (!ids.delete(id)) ids.add(id);
      if (ids.size) next.set(documentId, ids);
      else next.delete(documentId);
      return next;
    });
  }

  function showAll() {
    setByDocument(current => {
      const next = new Map(current);
      next.delete(documentId);
      return next;
    });
  }

  const tree = useMemo(() => enabled ? buildAssemblyModelTree(instances, groups, filter, hidden)
    : {rows: [], total: 0, visible: 0}, [enabled, instances, groups, filter, hidden]);
  return {...tree, hidden, selected, select, toggle, showAll};
}
