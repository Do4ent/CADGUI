import {useLayoutEffect,useRef,useState} from 'react';

const prerequisites:Record<string,string>={
 hole:'Создайте прямоугольное выдавливание в плоскости XY без последующих операций',
 mirror:'Выберите эскиз для зеркального копирования',
 sketch:'Откройте панель эскизов и завершите текущую операцию',
 extrude:'Выберите эскиз в панели эскизов и завершите текущую операцию',
 fillet:'Выберите доступное ребро в истории построения тела',
 chamfer:'Выберите доступное ребро в истории построения тела',
 shell:'Выберите торец выдавливания в истории построения тела',
 loft:'Откройте панель точной геометрии и завершите текущую операцию',
 sweep:'Откройте панель точной геометрии и завершите текущую операцию',
 measure:'Выберите точное тело для проверки площади, объёма и габаритов',
};
const unavailable:Record<string,string>={
 dimension:'Задавайте размеры в редакторе эскиза',
};
export type DrawingAction='sheet'|'draft'|'weld';
export interface WorkspaceActions {
 reason:(id:string)=>string|undefined;
 execute:(id:string)=>void;
 sectionActive:boolean;
}

export function workspaceReason(id:string,enabled:ReadonlySet<string>,canProject:boolean,patternReason?:string){
 if(id==='pattern')return patternReason;
 if(Object.hasOwn(unavailable,id))return unavailable[id];
 if(Object.hasOwn(prerequisites,id))return enabled.has(id)?undefined:prerequisites[id];
 if(id==='draft')return canProject?undefined:'Добавьте в сборку вхождение точного тела';
 if(id==='surface')return enabled.has('loft')||enabled.has('sweep')?undefined:prerequisites.loft;
 if(['section','sheet','weld'].includes(id))return undefined;
 return 'Команда недоступна';
}

const selector='button[data-workspace-action]';
function controls(root:HTMLElement|null){
 return Array.from(root?.querySelectorAll<HTMLButtonElement>(selector)??[])
  .filter(button=>!button.matches(':disabled')&&!button.closest('[hidden],[inert]'));
}

/** Mirror the panel buttons' actual guards, including docking and asynchronous selection changes. */
export function usePanelActions(){
 const root=useRef<HTMLElement>(null);
 const [enabled,setEnabled]=useState<ReadonlySet<string>>(new Set());
 useLayoutEffect(()=>{
  const host=root.current;
  if(!host)return;
  const sync=()=>{
   const ids=new Set(controls(host).map(button=>button.dataset.workspaceAction!));
   setEnabled(old=>ids.size===old.size&&[...ids].every(id=>old.has(id))?old:ids);
  };
  sync();
  const containsAction=(node:Node)=>node instanceof Element&&(node.matches(selector)||!!node.querySelector(selector));
  const observer=new MutationObserver(records=>{
   if(records.some(record=>record.type==='attributes'?containsAction(record.target):
    Array.from(record.addedNodes).some(containsAction)||Array.from(record.removedNodes).some(containsAction)))sync();
  });
  observer.observe(host,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled','hidden','inert','data-workspace-action']});
  return ()=>observer.disconnect();
 },[]);
 function invoke(id:string){
  const button=controls(root.current).find(control=>control.dataset.workspaceAction===id);
  if(!button)return;
  button.scrollIntoView({block:'nearest'});
  button.click();
 }
 return {root,enabled,invoke};
}
