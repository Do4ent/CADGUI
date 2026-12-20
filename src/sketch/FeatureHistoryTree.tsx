import {useEffect,useId,useMemo,useRef,useState,type HTMLAttributes,type KeyboardEvent} from 'react';
import {TechnicalIcon,type TechnicalIconKind} from '../components/icons/TechnicalIcon';
import {getFeatureHistoryRelations,type FeatureHistory,type FeatureHistoryNode,type FeatureHistoryKind} from './featureHistory';
import {findHistoryTypeaheadMatch,indexFeatureHistory,type HistoryTypeahead} from './featureHistoryNavigation';
import {VirtualFeatureHistory,VIRTUAL_HISTORY_THRESHOLD} from './VirtualFeatureHistory';
import './feature-history-tree.css';

export interface FeatureHistoryTreeProps {
 history:FeatureHistory;
 selectedId?:string|null;
 onSelect:(nodeId:string,bodyId?:string)=>void;
 disabled?:boolean;
}
const kindNames:Record<FeatureHistoryKind,string>={draft:'Уклон',shell:'Оболочка','edge-modifier':'Обработка ребра',sketch:'Эскиз',body:'Статическое тело',extrusion:'Выдавливание',revolution:'Вращение',cut:'Вырезание',fusion:'Объединение','body-boolean':'Булева операция'};
const kindIcons:Record<FeatureHistoryKind,TechnicalIconKind>={draft:'angle',shell:'thickness','edge-modifier':'length',sketch:'profile',body:'material',extrusion:'direction',revolution:'angle',cut:'thickness',fusion:'material','body-boolean':'thickness'};

/** Flat inspection tree: a shared DAG source occurs once, not once per consumer. */
export function FeatureHistoryTree({history,selectedId=null,onSelect,disabled=false}:FeatureHistoryTreeProps){
 const id=useId(),tree=useRef<HTMLDivElement>(null),hadFocus=useRef(false);
 const virtualScroll=useRef<((index:number)=>void)|null>(null);
 const typeahead=useRef<HistoryTypeahead>({text:'',time:-Infinity});
 const {nodes,indexById,labels}=useMemo(()=>indexFeatureHistory(history.nodes),[history.nodes]);
 const virtual=nodes.length>=VIRTUAL_HISTORY_THRESHOLD;
 const selectedIndex=indexById.get(selectedId??'');
 const active=selectedIndex===undefined?undefined:nodes[selectedIndex];
 const [focusedId,setFocusedId]=useState<string|null>(()=>active?.id??nodes[0]?.id??null);
 const focusedIndex=indexById.get(focusedId??'')??selectedIndex??0;
 const tabStop=nodes[focusedIndex]?.id??null;
 const relations=useMemo(()=>active?getFeatureHistoryRelations(history,active.id):{upstream:[],downstream:[]},[history,active]);
 const row=(index:number)=>tree.current?.querySelector<HTMLButtonElement>(`[data-history-index="${index}"]`);
 const rowId=(index:number)=>`${id}-node-${index}`;

 useEffect(()=>{
  if(selectedId&&selectedIndex!==undefined)setFocusedId(selectedId);
 },[selectedId,selectedIndex]);
 useEffect(()=>{
  if(focusedId===tabStop)return;
  setFocusedId(tabStop);
  if(disabled||!hadFocus.current||document.activeElement!==document.body||!tabStop)return;
  if(virtual)tree.current?.focus();
  else row(focusedIndex)?.focus();
 },[focusedId,tabStop,disabled,virtual,focusedIndex]);

 const choose=(node:FeatureHistoryNode)=>{
  if(disabled)return;
  setFocusedId(node.id);
  onSelect(node.id,node.bodyId);
 };
 const focusRow=(index:number)=>{
  setFocusedId(nodes[index].id);
  if(virtual){
   tree.current?.focus({preventScroll:true});
   virtualScroll.current?.(index);
  }else row(index)?.focus();
 };
 const handleKeyDown=(event:KeyboardEvent,index:number)=>{
  if(disabled)return;
  let next=-1;
  switch(event.key){
   case 'Home':next=0;break;
   case 'End':next=nodes.length-1;break;
   case 'ArrowDown':next=Math.min(nodes.length-1,index+1);break;
   case 'ArrowUp':next=Math.max(0,index-1);break;
   case 'Enter':
   case ' ':
    typeahead.current={text:'',time:-Infinity};
    event.preventDefault();
    event.stopPropagation();
    choose(nodes[index]);
    return;
   default:{
    if(event.altKey||event.ctrlKey||event.metaKey||event.nativeEvent?.isComposing||[...event.key].length!==1)return;
    const result=findHistoryTypeaheadMatch(labels,index,event.key,event.timeStamp,typeahead.current);
    typeahead.current=result.state;
    next=result.match;
   }
  }
  if([...event.key].length>1)typeahead.current={text:'',time:-Infinity};
  event.preventDefault();
  event.stopPropagation();
  if(next>=0)focusRow(next);
 };
 const navigate=(nodeId:string)=>{
  const index=indexById.get(nodeId);
  if(index===undefined||disabled)return;
  choose(nodes[index]);
  focusRow(index);
 };
 const relationList=(title:string,direct:readonly string[],all:readonly string[])=>{
  const directIds=new Set(direct);
  return <div className="feature-history-relations"><h5>{title} <span>({all.length})</span></h5>{all.length?<ul>{all.map(nodeId=>{
   const index=indexById.get(nodeId);
   return <li key={nodeId}>{index!==undefined?<button type="button" disabled={disabled} onClick={()=>navigate(nodeId)}>{nodes[index].label} <small>{directIds.has(nodeId)?'прямая связь':'через другие операции'}</small></button>:<span>Источник отсутствует: {nodeId}</span>}</li>;
  })}</ul>:<p>Нет связей</p>}</div>;
 };
 const issues=useMemo(()=>history.diagnostics.filter(diagnostic=>!active||!diagnostic.nodeId||diagnostic.nodeId===active.id),[history,active]);
 const treeProps:HTMLAttributes<HTMLDivElement>={
  role:'tree',
  'aria-label':'Объекты истории построения',
  'aria-describedby':`${id}-help`,
  'aria-disabled':disabled||undefined,
  onFocusCapture:()=>{hadFocus.current=true;},
  onBlurCapture:event=>{if(event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget as Node))hadFocus.current=false;},
 };
 const renderRow=(index:number)=>{
  const node=nodes[index];
  return <button key={node.id} id={rowId(index)} type="button" role="treeitem" aria-level={1}
   aria-selected={active?.id===node.id} aria-describedby={node.status==='broken'?`${id}-broken`:undefined}
   aria-posinset={virtual?index+1:undefined} aria-setsize={virtual?nodes.length:undefined}
   tabIndex={!virtual&&!disabled&&focusedIndex===index?0:-1} disabled={disabled}
   data-history-id={node.id} data-history-index={index} data-history-focused={virtual&&focusedIndex===index?'':undefined}
   className="feature-history-node" title={virtual?node.label:undefined}
   onFocus={virtual?undefined:()=>setFocusedId(node.id)}
   onClick={()=>{choose(node);if(virtual&&!disabled)focusRow(index);}}
   onKeyDown={virtual?undefined:event=>handleKeyDown(event,index)}>
   <span aria-hidden="true"><TechnicalIcon kind={kindIcons[node.kind]} size={18}/></span><span className="feature-history-label"><span>{node.label}</span><small>{kindNames[node.kind]} · {node.sourceId}</small></span>{node.status==='broken'&&<span className="feature-history-broken">Связь нарушена</span>}{node.status==='suppressed'&&<span>Подавлено</span>}
  </button>;
 };
 return <section className="feature-history" aria-label="История построения"><h3><span aria-hidden="true"><TechnicalIcon kind="profile" size={18}/></span>История построения</h3>
  <p id={`${id}-help`} className="feature-history-help">Объекты и зависимости. Порядок списка не означает хронологию создания. ↑/↓, Home/End — навигация; Enter/Пробел — выбрать. Введите начало названия для перехода к объекту.</p>
  {history.diagnostics.length>0&&<p role="status" className="feature-history-warning">Обнаружены проблемы связей: {history.diagnostics.length}. Выберите объект для просмотра.</p>}
  {!nodes.length?<p>История построения пуста.</p>:virtual?
   <VirtualFeatureHistory count={nodes.length} focusedIndex={focusedIndex} treeRef={tree} scrollRef={virtualScroll} renderRow={renderRow}
    treeProps={{...treeProps,tabIndex:disabled?-1:0,'aria-activedescendant':rowId(focusedIndex),onKeyDown:event=>handleKeyDown(event,focusedIndex)}}/>:
   <div {...treeProps} ref={tree}>{nodes.map((_,index)=>renderRow(index))}</div>}
  <span id={`${id}-broken`} className="feature-history-sr">Связь с источником отсутствует или граф содержит ошибку; доступна диагностика.</span>
  <div className="feature-history-inspector" aria-label="Зависимости выбранного объекта">{active?<><h4>{active.label}</h4><dl><dt>Тип</dt><dd>{kindNames[active.kind]}</dd><dt>ID источника</dt><dd>{active.sourceId}</dd>{active.bodyId&&<><dt>Результирующее тело</dt><dd>{active.bodyId}</dd></>}</dl>{relationList('Исходные объекты',active.upstream,relations.upstream)}{relationList('Зависимые объекты',active.downstream,relations.downstream)}</>:<p>Выберите объект истории для просмотра связей.</p>}
   {issues.length>0&&<ul className="feature-history-diagnostics" aria-label="Диагностика истории">{issues.map((issue,index)=><li key={index}>{issue.message}{issue.sourceId?` (${issue.sourceId})`:''}</li>)}</ul>}
  </div>
 </section>;
}
