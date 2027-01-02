import {Box, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Eye, EyeOff} from 'lucide-react';
import {useId} from 'react';
import type {KeyboardEvent} from 'react';

import type {AssemblyModelTreeRow} from './buildAssemblyModelTree';
import './assemblyModelTree.css';

interface AssemblyTreeActionsProps {
  canCollapse: boolean;
  canExpand: boolean;
  filtering: boolean;
  onCollapse: () => void;
  onExpand: () => void;
}

export function AssemblyTreeActions({canCollapse, canExpand, filtering, onCollapse, onExpand}: AssemblyTreeActionsProps) {
  const descriptionId = useId();
  const filterHelp = filtering ? 'Очистите фильтр, чтобы свернуть или развернуть все группы' : undefined;
  const describedBy = filtering ? descriptionId : undefined;

  return <div className="assembly-tree-actions" role="group" aria-label="Управление группами дерева сборки"
    aria-describedby={describedBy} title={filterHelp}>
    <button type="button" aria-label="Свернуть всё" aria-describedby={describedBy}
      title="Свернуть всё" disabled={filtering || !canCollapse} onClick={onCollapse}>
      <ChevronsDownUp size={16} aria-hidden="true"/>
    </button>
    <button type="button" aria-label="Развернуть всё" aria-describedby={describedBy}
      title="Развернуть всё" disabled={filtering || !canExpand} onClick={onExpand}>
      <ChevronsUpDown size={16} aria-hidden="true"/>
    </button>
    {filterHelp && <span id={descriptionId} hidden>{filterHelp}</span>}
  </div>;
}

interface AssemblyModelTreeProps {
  rows: readonly AssemblyModelTreeRow[];
  selectedId?: string;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  onToggleGroup: (id: string) => void;
}

function activateOnKey(event: KeyboardEvent<HTMLDivElement>, action: () => void) {
  if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
  event.preventDefault();
  action();
}

export function AssemblyModelTree({rows, selectedId, onSelect, onToggle, onToggleGroup}: AssemblyModelTreeProps) {
  const activeRow = rows.find(row => row.kind === 'instance' && row.id === selectedId)
    ?? rows.find(row => row.kind === 'instance')
    ?? rows[0];

  return <>{rows.map(row => {
    const indent = row.depth * 15;
    if (row.kind === 'group') {
      const canToggle = row.expanded !== undefined && !row.forcedOpen;
      const Chevron = row.expanded ? ChevronDown : ChevronRight;
      const toggle = canToggle ? () => onToggleGroup(row.id) : undefined;
      return <div key={`group:${row.id}`} className={canToggle ? 'tree-group assembly-tree-toggle' : 'tree-group'}
        role="treeitem" aria-label={row.name} aria-level={row.depth + 1} aria-expanded={row.expanded}
        tabIndex={row === activeRow ? 0 : -1} data-group-id={row.id}
        title={row.forcedOpen ? 'Группа раскрыта для показа результатов поиска' : undefined}
        style={{paddingLeft: 15 + indent}} onClick={toggle}
        onKeyDown={toggle ? event => activateOnKey(event, toggle) : undefined}>
        <span className="assembly-tree-chevron" aria-hidden="true">
          {row.expanded !== undefined && <Chevron size={13}/>}
        </span>
        <span aria-hidden="true">{row.expanded ? '📂' : '📁'}</span> <span>{row.name}</span>
      </div>;
    }

    const selected = row.id === selectedId;
    return <div key={`instance:${row.id}`} className={selected ? 'tree-item selected' : 'tree-item'}
      role="treeitem" aria-selected={selected} aria-level={row.depth + 1}
      tabIndex={row === activeRow ? 0 : -1} data-occurrence-id={row.id}
      style={{paddingLeft: 30 + indent}} onClick={() => onSelect(row.id)}
      onKeyDown={event => activateOnKey(event, () => onSelect(row.id))}>
      <button type="button" title={row.visible ? 'Скрыть' : 'Показать'} onClick={event => {
        event.stopPropagation();
        onToggle(row.id);
      }}>{row.visible ? <Eye size={14} aria-hidden="true"/> : <EyeOff size={14} aria-hidden="true"/>}</button>
      <Box size={14} className="part-icon" aria-hidden="true"/>
      <span title={row.designation && `${row.name} · ${row.designation}`}>{row.name}{row.designation && ' · '+row.designation}</span>
    </div>;
  })}</>;
}

const russianPlural = new Intl.PluralRules('ru');
const componentForms: Partial<Record<Intl.LDMLPluralRule, string>> = {
  one: 'компонент', few: 'компонента', many: 'компонентов', other: 'компонента',
};

export function ModelTreeCount({total, visible, totalOnly}: {total: number; visible: number; totalOnly?: boolean}) {
  const totalForm = russianPlural.select(total);
  const component = componentForms[totalForm] ?? componentForms.other;
  if (totalOnly) return <>{total} {component}</>;
  const visibleForm = russianPlural.select(visible) === 'one' ? 'видимый' : 'видимых';
  return <>{total} {component} · {visible} {visibleForm}</>;
}
