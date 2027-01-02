import {Box, ChevronDown, Eye, EyeOff} from 'lucide-react';
import type {KeyboardEvent} from 'react';

interface AssemblyModelTreeRow {
  id: string;
  name: string;
  depth: number;
  kind: 'group' | 'instance';
  visible: boolean;
}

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
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;

    event.preventDefault();
    const nodes = Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[data-occurrence-id]') ?? []);
    const index = nodes.indexOf(event.currentTarget);
    let next = 0;
    if (event.key === 'End') next = nodes.length - 1;
    if (event.key === 'ArrowDown') next = Math.min(nodes.length - 1, index + 1);
    if (event.key === 'ArrowUp') next = Math.max(0, index - 1);

    const target = nodes[next];
    const targetId = target?.dataset.occurrenceId;
    if (targetId !== undefined) {
      target.focus();
      onSelect(targetId);
    }
  }

  return <>{rows.map(row => {
    const indent = row.depth * 15;
    if (row.kind === 'group') {
      return <div key={`group:${row.id}`} className="tree-group" style={{paddingLeft: 15 + indent}}>
        <ChevronDown size={13} aria-hidden="true"/> 📂 {row.name}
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

export function ModelTreeCount({total, visible}: {total: number; visible: number}) {
  const totalForm = russianPlural.select(total);
  const component = componentForms[totalForm] ?? componentForms.other;
  const visibleForm = russianPlural.select(visible) === 'one' ? 'видимый' : 'видимых';
  return <>{total} {component} · {visible} {visibleForm}</>;
}
