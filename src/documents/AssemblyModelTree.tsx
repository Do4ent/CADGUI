import {Box, ChevronDown, Eye, EyeOff} from 'lucide-react';
import type {KeyboardEvent} from 'react';

import type {AssemblyModelTreeRow} from './buildAssemblyModelTree';

interface AssemblyModelTreeProps {
  rows: readonly AssemblyModelTreeRow[];
  selectedId?: string;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
}

export function AssemblyModelTree({rows, selectedId, onSelect, onToggle}: AssemblyModelTreeProps) {
  const activeId = rows.find(row => row.kind === 'instance' && row.id === selectedId)?.id
    ?? rows.find(row => row.kind === 'instance')?.id;

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>, id: string) {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(id);
      return;
    }
  }

  return <>{rows.map(row => {
    const indent = row.depth * 15;
    if (row.kind === 'group') {
      return <div key={`group:${row.id}`} className="tree-group" style={{paddingLeft: 15 + indent}}>
        <ChevronDown size={13} aria-hidden="true"/> 📂 <span>{row.name}</span>
      </div>;
    }

    const selected = row.id === selectedId;
    return <div key={`instance:${row.id}`} className={selected ? 'tree-item selected' : 'tree-item'}
      role="treeitem" aria-selected={selected} aria-level={row.depth + 1}
      tabIndex={row.id === activeId ? 0 : -1} data-occurrence-id={row.id}
      style={{paddingLeft: 30 + indent}} onClick={() => onSelect(row.id)}
      onKeyDown={event => handleKeyDown(event, row.id)}>
      <button type="button" title={row.visible ? 'Скрыть' : 'Показать'} onClick={event => {
        event.stopPropagation();
        onToggle(row.id);
      }}>{row.visible ? <Eye size={14} aria-hidden="true"/> : <EyeOff size={14} aria-hidden="true"/>}</button>
      <Box size={14} className="part-icon" aria-hidden="true"/>
      <span>{row.name}</span>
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
