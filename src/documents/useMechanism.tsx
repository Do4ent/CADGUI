import {useEffect, useMemo, useState} from 'react';
import {driveLimits, driveValue, previewDrive, type DriveMode} from './mechanism';
import type {AssemblyMate} from './assemblyMates';
import type {CadDocument} from './documentModel';

interface Session {
  source: CadDocument;
  id: string;
  mode: DriveMode;
  value: number;
  close: boolean;
  checked: boolean;
  draft?: string;
}

const modes = ['slide','rotate'] as const;
const format = new Intl.NumberFormat('ru-RU',{maximumSignificantDigits:7});

export function useMechanism(source: CadDocument, enabled: boolean, apply: (mates:AssemblyMate[])=>void) {
  const [session,setSession] = useState<Session|null>(null);
  const [error,setError] = useState('');
  const active = enabled && session?.source===source ? session : null;
  const mate = source.assemblyFixedMates?.find(m=>m.followerId===active?.id);
  const cancel = () => setSession(null);
  useEffect(()=>{
    if(!active){setSession(null);return;}
    function escape(event:KeyboardEvent){
      if(event.key==='Escape'&&!document.querySelector('dialog[open]')){
        event.preventDefault();
        setSession(null);
      }
    }
    window.addEventListener('keydown',escape,true);
    return ()=>window.removeEventListener('keydown',escape,true);
  },[!!active,source]);

  function start(m:AssemblyMate,mode:DriveMode){
    const value=driveValue(m,mode);
    if(value===undefined)return;
    setError('');
    setSession({source,id:m.followerId,mode,value,close:false,checked:false});
  }
  const preview=useMemo(()=>{
    if(!active||!mate)return null;
    try{
      return {result:previewDrive(source.assemblyInstances??[],source.assemblyGroups??[],
        source.assemblyFixedMates??[],active.id,active.mode,active.value,active.close)};
    }catch(issue){
      return {message:issue instanceof Error?issue.message:String(issue)};
    }
  },[active,mate,source]);
  if(!active||!mate||!preview)return {
    open:(m:AssemblyMate)=>{
      const mode=modes.find(k=>driveValue(m,k)!==undefined);
      if(!enabled||mode===undefined)return null;
      return <button type="button" onClick={()=>start(m,mode)}>Перетащить компонент</button>;
    },
    drag:null,
  };

  const {mode,id,close,value}=active;
  const rotation=mode==='rotate';
  const unit=rotation?'°':'мм';
  const [min,max]=driveLimits(mate,mode);
  const initial=driveValue(mate,mode)!;
  // Keep the track useful for an unbounded slide. Numeric input covers the full range.
  const lower=rotation?min:Math.max(min,Math.min(initial-100,value));
  const upper=rotation?max:Math.min(max,Math.max(initial+100,value));
  function change(get:(previous:number)=>number,draft?:string){
    setError('');
    setSession(previous=>{
      if(!previous||previous.source!==source||previous.mode!==mode||previous.id!==id)return previous;
      const next=get(previous.value);
      if(!Number.isFinite(next)||next<min||next>max){
        if(draft!==undefined)return {...previous,draft,checked:false};
        if(!Number.isFinite(next))return previous;
      }
      return {...previous,value:Math.max(min,Math.min(max,next)),draft:undefined,checked:false};
    });
  }
  const drag={followerId:id,cancel,move:(pixels:number)=>change(v=>v+pixels*(rotation?0.5:0.1))};
  const result=active.draft===undefined?preview.result:undefined;
  return {drag, mates:result?.mates, open:(m:AssemblyMate)=>m.followerId===id?
    <fieldset style={{display:'grid',gap:6,minWidth:0,padding:8,border:'1px solid var(--accent,#287db4)'}}>
      <legend>Перетащить компонент</legend>
      {modes.map(k=>driveValue(mate,k)===undefined?null:
        <button type="button" key={k} aria-pressed={mode===k} onClick={()=>{if(mode!==k)start(mate,k);}}>
          {k==='rotate'?'Свободное вращение':'Свободное скольжение'}
        </button>)}
      <span>Перетащите деталь по горизонтали в 3D или используйте ползунок. Esc отменяет перемещение.</span>
      <output data-mechanism-value={value}>{format.format(value)} {unit}</output>
      <input type="range" aria-label="Перемещение механизма" style={{width:'100%',minWidth:0}}
        min={lower} max={upper} step="any" value={value} disabled={min===max}
        onChange={event=>{const n=event.target.valueAsNumber;change(()=>n);}}/>
      <label>Значение перемещения ({unit})
        <input type="number" aria-label="Значение перемещения" min={min} max={max} step="any"
          value={active.draft??value} aria-invalid={active.draft!==undefined} disabled={min===max} style={{width:'100%',minWidth:0}}
          onChange={event=>{const n=event.target.valueAsNumber;change(()=>n,event.target.value);}}/>
      </label>
      {active.draft!==undefined&&<span role="alert">Введите число в пределах хода.</span>}
      <span>Пределы: {format.format(min)} … {format.format(max)} {unit}</span>
      <label><input type="checkbox" checked={close} onChange={()=>{
        setError('');setSession({...active,close:!close,checked:false});
      }}/> Замкнуть кинематическую цепь</label>
      {close&&<span>Второй привод удерживает конечное вхождение в исходной позе до применения.</span>}
      {preview.message&&<div role="alert">{preview.message}</div>}
      <button type="button" disabled={!result} onClick={()=>setSession({...active,checked:true})}>Проверить механизм</button>
      {result&&active.checked&&<div role="status" data-mechanism-check="ok">
        Положение и пределы проверены.
        {close&&` Невязка замыкания: ${format.format(result.positionError)} мм, ${format.format(result.angleError)}°.`}
      </div>}
      {error&&<div role="alert">{error}</div>}
      <button type="button" disabled={!result||value===initial} onClick={()=>{
        if(!result)return;
        try{apply(result.mates);cancel();}catch(issue){setError(String(issue));}
      }}>Применить перемещение</button>
      <button type="button" onClick={cancel}>Отменить перемещение</button>
    </fieldset>:null};
}
