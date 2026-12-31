import {SplitFaceDialog} from '../sketch/SplitFaceDialog';
import type {ChooseSplitFace,SplitFaceRequest} from '../documents/rebuildPlanarMates';
import {SurfaceDialog} from './SurfaceDialog';
import {StripDialog} from './StripDialog';
import {stripMetrics} from './sheetStrip';
import {SheetDialog} from './SheetDialog';
import {sheetMetrics} from './sheetParameters';
import {ZSheetDialog} from './ZSheetDialog';
import {TubeRouteDialog} from './TubeRouteDialog';
import {zSheetMetrics} from './sheetZ';
import {planarTubeMetrics} from './tubeSweep';
import {TubeDialog} from './TubeDialog';
import {tubeMetrics} from './tubeParameters';
import {useEffect,useRef,useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import {ParameterField} from '../components/dialog/ParameterField';
import {TechnicalIcon} from '../components/icons/TechnicalIcon';
import {kernelClient} from './client';
import {removeExactBodies,upsertExactBody} from './model';
import type {ExactModelState,ExactSelection,KernelRequest,KernelOutput,KernelBodyResult,Vec3} from './types';
import {ExactSelectionRuntime} from './selection';
import './exactModel.css';
export interface ExactModelPanelProps {runtime:ExactSelectionRuntime;onSelectBody:(bodyId:string)=>void;state:ExactModelState;onChange:(state:ExactModelState,label?:string,current?:()=>boolean,choose?:ChooseSplitFace)=>void|Promise<void>;selected:ExactSelection|null;onSelect:(selection:ExactSelection|null)=>void;documentId:string;revision?:object}
export function validExactNumber(value:string,size=false){const n=Number(value);return value.trim()!==''&&Number.isFinite(n)&&(size?n>=1e-5&&n<=1e6:Math.abs(n)<=1e6);}
export function ExactModelPanel({runtime,state,onChange,selected,onSelect,onSelectBody,documentId,revision=state}:ExactModelPanelProps){
 const [surfaceDraft,setSurfaceDraft]=useState<{
  mode:Parameters<typeof SurfaceDialog>[0]['mode'];target?:ExactModelState['bodies'][number]
 }|null>(null);
 const [sheetDraft,setSheetDraft]=useState<{z?:boolean;strip?:boolean;target?:ExactModelState['bodies'][number]}|null>(null);
 const [tubeDraft,setTubeDraft]=useState<{route?:boolean;target?:ExactModelState['bodies'][number]}|null>(null);
 const [mode,setMode]=useState<'box'|'cylinder'|'boolean'|null>(null),[values,setValues]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[inspection,setInspection]=useState<{id:string;brep:string;result:KernelBodyResult}|null>(null);
 type Choice={request:SplitFaceRequest;resolve:(index:number)=>void;cancel:()=>void};
 const [choice,setChoice]=useState<Choice|null>(null);
 const pendingChoice=useRef<Choice|null>(null);
 useEffect(()=>()=>{
  pendingChoice.current?.cancel();
  pendingChoice.current=null;
 },[documentId,revision]);
 const alive=useRef(true),generation=useRef(0),current=useRef({state,documentId,onChange,revision});current.current={state,documentId,onChange,revision};
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;generation.current++;};},[]);
 useEffect(()=>{generation.current++;setMode(null);setTubeDraft(null);setSheetDraft(null);setSurfaceDraft(null);setBusy(false);setInspection(null);setError('');},[documentId]);
 const validSelection=runtime.validate(selected,state);const body=state.bodies.find(b=>b.id===validSelection?.reference.bodyId);
 const [exportingDxf,setExportingDxf]=useState(false),[dxfError,setDxfError]=useState('');
 const pendingDxf=useRef<object|null>(null);
 const selectedBody=useRef(body);
 selectedBody.current=body;
 useEffect(()=>{
  setExportingDxf(false);
  setDxfError('');
  return()=>{pendingDxf.current=null;};
 },[body,documentId,revision]);
 const cancel=()=>{generation.current++;setMode(null);setTubeDraft(null);setSheetDraft(null);setSurfaceDraft(null);setBusy(false);setError('');};
 const solids=state.bodies.filter(candidate=>!candidate.surface);
 const firstSolid=body&&!body.surface?body:solids[0];
 const start=(kind:'box'|'cylinder'|'boolean')=>{generation.current++;setMode(kind);setError('');setValues({name:kind==='box'?'Параллелепипед':kind==='cylinder'?'Цилиндр':'Булево тело',color:'#2378e8',x:'0',y:'0',z:'0',sx:'20',sy:'20',sz:'20',radius:'5',height:'25',a:firstSolid?.id||'',b:solids.find(b=>b.id!==firstSolid?.id)?.id||'',kind:'fuse'});};
 const run=async(request:KernelRequest,commit=false,name=values.name,color=values.color,stripTarget=sheetDraft?.target)=>{
  const token=++generation.current,base=state,doc=documentId,change=onChange,sourceRevision=revision;setBusy(true);setError('');
  const fresh=()=>alive.current&&token===generation.current&&current.current.documentId===doc&&current.current.state===base&&current.current.revision===sourceRevision;
  try{const result:KernelOutput=await kernelClient.execute(request);if(!fresh()){if(alive.current&&token===generation.current)setError('Документ изменился во время вычисления. Результат не применён; повторите операцию.');return;}
   if(request.op==='export-surface'||request.op==='export-step'||request.op==='export-reducer-surface'){if(typeof result!=='string'||!result.trim())throw Error('Ядро вернуло пустой STEP');const url=URL.createObjectURL(new Blob([result],{type:'application/step'}));const a=document.createElement('a');a.href=url;a.download=request.op==='export-surface'?'surface.step':request.op==='export-step'?'body.step':'reducer-surface.step';a.click();setTimeout(()=>URL.revokeObjectURL(url),0);}
   else{
    if(typeof result==='string'||!result.brep.trim())throw Error('Пустой ответ ядра');
    const skin=request.op==='surface'||request.op==='inspect-surface'||request.op==='import-surface';
    if(skin){
     if(result.topology.solids!==0||result.topology.faces<1||!Number.isFinite(result.area)||result.area<=0)throw Error('Некорректная поверхность');
    }else if(result.topology.solids<1||!Number.isFinite(result.volume)||result.volume<=0)throw Error('Ядро не вернуло непустое объёмное тело');
    if(commit){
     const target=request.op==='surface'?surfaceDraft?.target:request.op==='sheet-strip'?stripTarget:request.op==='tube'||request.op==='tube-route'?tubeDraft?.target:request.op==='sheet-metal'||request.op==='sheet-z'?sheetDraft?.target:undefined;
     if(target&&!base.bodies.includes(target))throw Error('Тело изменилось. Откройте параметры заново.');
     const id=target?.id??crypto.randomUUID();
     const created={id,name:target?.name??name,brep:result.brep,color:target?.color??color,visible:target?.visible??true,
      ...(request.op==='surface'?{surface:request.parameters}:skin?{surface:'snapshot' as const}:
          request.op==='sheet-strip'?{sheetStrip:request.parameters}:
          request.op==='tube-route'?{tubeRoute:request.parameters}:request.op==='sheet-z'?{sheetZ:request.parameters}:
          request.op==='tube'?{tube:request.parameters}:request.op==='sheet-metal'?{sheetMetal:request.parameters}:{})};
     const choose:ChooseSplitFace=request=>new Promise((resolve,reject)=>{
      const cancel=()=>reject(Error('Замена грани отменена. Геометрия и положение сохранены.'));
      if(!fresh()){cancel();return;}
      const prompt={request,resolve,cancel};
      pendingChoice.current=prompt;
      setChoice(prompt);
     });
     const update=change(upsertExactBody(base,created),undefined,fresh,choose);
     if(update)await update;
     if(!alive.current||token!==generation.current)return;
     onSelectBody(id);setInspection({id,brep:created.brep,result});setMode(null);setTubeDraft(null);setSheetDraft(null);setSurfaceDraft(null);
    }else if(body)setInspection({id:body.id,brep:body.brep,result});}
  }catch(e){if(fresh())setError(e instanceof Error?e.message:String(e));}finally{if(alive.current&&token===generation.current)setBusy(false);}
 };
 const put=(key:string,value:string)=>setValues(v=>({...v,[key]:value}));
 const dimensions=mode==='box'?['sx','sy','sz']:mode==='cylinder'?['radius','height']:[];
 const invalid=!!mode&&(!values.name?.trim()||values.name.length>200||!/^#[\da-f]{6}$/i.test(values.color||'')||(mode==='boolean'? !values.a||!values.b||values.a===values.b||!state.bodies.some(b=>b.id===values.a)||!state.bodies.some(b=>b.id===values.b):['x','y','z',...dimensions].some(k=>!validExactNumber(values[k]||'',dimensions.includes(k)))));
 const confirm=()=>{if(invalid||busy||!mode)return;const origin=['x','y','z'].map(k=>Number(values[k])) as Vec3;if(mode==='box')void run({op:'box',origin,size:['sx','sy','sz'].map(k=>Number(values[k])) as Vec3},true);else if(mode==='cylinder')void run({op:'cylinder',origin,radius:Number(values.radius),height:Number(values.height)},true);else void run({op:'boolean',kind:values.kind as 'fuse'|'cut'|'common',a:state.bodies.find(b=>b.id===values.a)!.brep,b:state.bodies.find(b=>b.id===values.b)!.brep},true);};
 const field=(key:string,label:string,size=false)=><ParameterField key={key} label={label} icon="length" value={values[key]||''} onChange={v=>put(key,v)} unit="мм" error={validExactNumber(values[key]||'',size)?undefined:size?'Размер от 0,00001 до 1000000 мм':'Координата от −1000000 до 1000000 мм'}/>;
 const button=(label:string,action:()=>void,disabled=false,workspaceAction?:'loft'|'sweep'|'measure')=>
  <button type="button" data-workspace-action={workspaceAction} onClick={action} disabled={disabled||busy}><span aria-hidden="true"><TechnicalIcon kind="profile" size={16}/></span>{label}</button>;
 const surface=body?.surface;
 const openSurface=(mode:Parameters<typeof SurfaceDialog>[0]['mode'])=>{
  setError('');
  setSurfaceDraft({mode,target:mode==='loft'||mode==='sweep'?undefined:body});
 };
 const strip=body?.sheetStrip;
 const flatLength=strip&&stripMetrics(strip).flatLength;
 const exportDxf=async()=>{
  if(pendingDxf.current||!body)return;
  const {sheetMetal,sheetZ,sheetStrip}=body;
  if(!sheetMetal&&!sheetZ&&!sheetStrip)return;
  const token={};
  pendingDxf.current=token;
  setExportingDxf(true);
  setDxfError('');
  const fresh=()=>alive.current&&pendingDxf.current===token&&selectedBody.current===body&&
   current.current.documentId===documentId&&current.current.revision===revision;
  try{
   const {sheetDxf,zSheetDxf,stripDxf}=await import('./sheetDxf');
   if(!fresh())return;
   const content=sheetStrip?stripDxf(sheetStrip):sheetZ?zSheetDxf(sheetZ):sheetDxf(sheetMetal!);
   const url=URL.createObjectURL(new Blob([content],{type:'application/dxf'}));
   const a=document.createElement('a');a.href=url;a.download='flat-pattern.dxf';
   a.hidden=true;
   try{document.body.appendChild(a);a.click();}
   finally{setTimeout(()=>{a.remove();URL.revokeObjectURL(url);},1000);}
  }catch(e){
   if(fresh())setDxfError(e instanceof Error?e.message:String(e));
  }finally{
   if(pendingDxf.current===token){pendingDxf.current=null;setExportingDxf(false);}
  }
 };
 const surfaceImport=useRef(false);
 const fileRef=useRef<HTMLInputElement>(null);
 return <section className="exact-panel" aria-label="Точная геометрия"><h3>Точная геометрия</h3><p>Open CASCADE · миллиметры (мм)</p><p>STEP: только геометрия; дерево сборки, цвета и семантические PMI не переносятся. Несколько тел импортируются как одно составное тело с сохранением размещений. Экспортируется выбранное тело.</p><div className="exact-actions">
 {button('Создать точный параллелепипед',()=>start('box'))}{button('Создать точный цилиндр',()=>start('cylinder'))}{button('Булева операция',()=>start('boolean'),solids.length<2)}
 {button('Поверхность по сечениям',()=>openSurface('loft'),false,'loft')}
 {button('Поверхность по траектории',()=>openSurface('sweep'),false,'sweep')}
 {surface&&surface!=='snapshot'&&<>
  {button('Редактировать поверхность',()=>openSurface('edit'))}
  {button('Обрезать поверхность',()=>openSurface('trim'))}
  {button('Сшить поверхности',()=>openSurface('sew'))}
 </>}
 {button('Создать листовую деталь',()=>{setError('');setSheetDraft({});})}
 {button('Создать многосгибную деталь',()=>{setError('');setSheetDraft({strip:true});})}
 {strip&&button('Редактировать многосгибную деталь',()=>{setError('');setSheetDraft({strip:true,target:body});})}
 {strip&&body&&button(strip.flat?'Свернуть деталь':'Развернуть деталь',()=>
   void run({op:'sheet-strip',parameters:{...strip,flat:!strip.flat}},true,body.name,body.color,body))}
 {button('Создать Z-профиль',()=>{setError('');setSheetDraft({z:true});})}
 {body?.sheetZ&&button('Редактировать Z-профиль',()=>{setError('');setSheetDraft({z:true,target:body});})}
 {body?.sheetMetal&&button('Редактировать листовую деталь',()=>{setError('');setSheetDraft({target:body});})}
 {(body?.sheetMetal||body?.sheetZ||body?.sheetStrip)&&button('Развёртка DXF',()=>void exportDxf(),exportingDxf)}
 {button('Создать трубную деталь',()=>{setError('');setTubeDraft({});})}
 {button('Создать маршрут трубы',()=>{setError('');setTubeDraft({route:true});})}
 {body?.tubeRoute&&button('Редактировать маршрут трубы',()=>{setError('');setTubeDraft({route:true,target:body});})}
 {body?.tube&&button('Редактировать трубную деталь',()=>{setError('');setTubeDraft({target:body});})}
 {body?.tube?.kind==='reducer'&&button('Экспорт наружной поверхности STEP',()=>{
  if(body.tube?.kind==='reducer')void run({op:'export-reducer-surface',parameters:body.tube});
 })}
 {button('Импорт поверхности STEP',()=>{surfaceImport.current=true;fileRef.current?.click();})}
 {button('Импорт STEP',()=>{surfaceImport.current=false;fileRef.current?.click();})}
 {button('Экспорт STEP',()=>body&&void run({op:surface?'export-surface':'export-step',brep:body.brep}),!body)}
 {button('Проверить тело',()=>body&&void run({op:surface?'inspect-surface':'inspect',brep:body.brep}),!body,'measure')}
 {button('Удалить тело',()=>{if(body){onChange(removeExactBodies(state,[body.id]));onSelect(null);setInspection(null);}},!body)}
 </div><input ref={fileRef} type="file" accept=".step,.stp" aria-label="Файл STEP" onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;if(!/\.(step|stp)$/i.test(file.name)||file.size===0||file.size>10_000_000){setError('Выберите непустой STEP-файл размером до 10 МБ');return;}const importSkin=surfaceImport.current,snapshot=current.current,readGeneration=generation.current;try{const text=await file.text();if(readGeneration!==generation.current||!alive.current||current.current.state!==snapshot.state||current.current.documentId!==snapshot.documentId||current.current.revision!==snapshot.revision)return;void run({op:importSkin?'import-surface':'import-step',text},true,file.name.slice(0,200),'#2378e8');}catch(e){setError(String(e));}}}/>
 {choice&&pendingChoice.current===choice&&<SplitFaceDialog {...choice.request}
  onChoose={index=>{pendingChoice.current=null;setChoice(null);choice.resolve(index);}}
  onCancel={()=>{pendingChoice.current=null;setChoice(null);choice.cancel();}}/>}
 {exportingDxf&&<div role="status">Подготовка развёртки DXF…</div>}
 {dxfError&&<div role="alert">Не удалось экспортировать развёртку DXF. {dxfError}</div>}
 {busy&&<div role="status">Вычисление точной геометрии… <button type="button" onClick={cancel}>Отменить вычисление</button></div>}{error&&!tubeDraft&&!sheetDraft&&!surfaceDraft&&<div role="alert">{error}</div>}
 <ul aria-label="Точные тела">{state.bodies.map(b=><li key={b.id} data-exact-body-row={b.id} data-exact-body-id={b.id}><button type="button" aria-pressed={validSelection?.reference.bodyId===b.id} onClick={()=>{onSelectBody(b.id);setInspection(null);}}>{b.name}</button><label><input type="checkbox" aria-label={`Показывать тело ${b.name}`} checked={b.visible} disabled={busy} onChange={()=>onChange(upsertExactBody(state,{...b,visible:!b.visible}))}/>Видимость</label><input type="color" aria-label={`Цвет тела ${b.name}`} value={b.color} disabled={busy} onChange={e=>onChange(upsertExactBody(state,{...b,color:e.target.value}))}/></li>)}</ul>
 {inspection&&inspection.id===body?.id&&inspection.brep===body.brep&&<dl>{!surface&&<><dt>Объём, мм³</dt><dd data-exact-volume={inspection.result.volume}>{inspection.result.volume}</dd></>}<dt>Площадь, мм²</dt><dd data-exact-area={inspection.result.area}>{inspection.result.area}</dd><dt>Границы, мм</dt><dd data-exact-bounds={JSON.stringify(inspection.result.bounds)}>{inspection.result.bounds.map(p=>p.join(', ')).join(' → ')}</dd><dt>Топология</dt><dd data-exact-solids={inspection.result.topology.solids}>Тел: {inspection.result.topology.solids}; граней: {inspection.result.topology.faces}; рёбер: {inspection.result.topology.edges}; вершин: {inspection.result.topology.vertices}</dd></dl>}
 {surface&&<p>{surface==='snapshot'?'Поверхность без параметров':
  <>Две открытые границы · {surface.extension===0?'без продолжения':
   surface.kind==='loft'&&surface.radius!==surface.endRadius?'стык с изломом (G0)':'касательный стык (G1)'}</>}</p>}
 {surfaceDraft&&<SurfaceDialog mode={surfaceDraft.mode}
  initial={surfaceDraft.target?.surface==='snapshot'?undefined:surfaceDraft.target?.surface}
  onCancel={cancel} busy={busy} error={error}
  onConfirm={parameters=>void run({op:'surface',parameters},true,
   parameters.kind==='loft'?'Переход по сечениям':'Оболочка по дуге','#328aaf')}/>}
 {body?.sheetMetal&&<p data-flat-length={sheetMetrics(body.sheetMetal).flatLength}>
  Развёртка {Number(sheetMetrics(body.sheetMetal).flatLength.toFixed(4))} × {body.sheetMetal.width} мм · K = {body.sheetMetal.kFactor}
 </p>}
 {body?.sheetZ&&<p data-flat-length={zSheetMetrics(body.sheetZ).flatLength}>
  Развёртка {Number(zSheetMetrics(body.sheetZ).flatLength.toFixed(4))} × {body.sheetZ.width} мм · K = {body.sheetZ.kFactor}
 </p>}
 {strip&&<p data-flat-length={flatLength}>
  {strip.flat?'Развёрнуто':'Согнуто'} · Развёртка {Number(flatLength?.toFixed(4))} × {strip.width} мм · K = {strip.kFactor}
 </p>}
 {sheetDraft?.strip&&<StripDialog initial={sheetDraft.target?.sheetStrip} onCancel={cancel} busy={busy} error={error}
  onConfirm={parameters=>void run({op:'sheet-strip',parameters},true,'Многосгибная деталь','#2378e8')}/>}
 {sheetDraft?.z&&<ZSheetDialog initial={sheetDraft.target?.sheetZ} onCancel={cancel} busy={busy} error={error}
  onConfirm={parameters=>void run({op:'sheet-z',parameters},true,'Z-профиль','#2378e8')}/>}
 {sheetDraft&&!sheetDraft.z&&!sheetDraft.strip&&<SheetDialog initial={sheetDraft.target?.sheetMetal} onCancel={cancel} busy={busy} error={error}
  onConfirm={parameters=>void run({op:'sheet-metal',parameters},true,'Листовая деталь','#2378e8')}/>}
 {body?.tube&&<p data-tube-length={tubeMetrics(body.tube).cutLength}>
  {body.tube.kind==='bend'?'Длина реза по оси':'Длина перехода'} {Number(tubeMetrics(body.tube).cutLength.toFixed(4))} мм
 </p>}
 {body?.tubeRoute&&<p data-tube-length={planarTubeMetrics(body.tubeRoute).cutLength}>
  Длина реза по оси {Number(planarTubeMetrics(body.tubeRoute).cutLength.toFixed(4))} мм
 </p>}
 {tubeDraft?.route&&<TubeRouteDialog initial={tubeDraft.target?.tubeRoute} onCancel={cancel} busy={busy} error={error}
  onConfirm={parameters=>void run({op:'tube-route',parameters},true,'Маршрут трубы','#2378e8')}/>}
 {tubeDraft&&!tubeDraft.route&&<TubeDialog initial={tubeDraft.target?.tube} onCancel={cancel} busy={busy} error={error}
  onConfirm={parameters=>void run({op:'tube',parameters},true,parameters.kind==='bend'?'Гнутая труба':'Конический переход','#2378e8')}/>}
 {mode&&<Dialog open title={mode==='box'?'Точный параллелепипед':mode==='cylinder'?'Точный цилиндр':'Булева операция'} onCancel={cancel} onConfirm={confirm} confirmDisabled={invalid||busy}><fieldset disabled={busy} className="exact-fields" style={{border:0,margin:0,padding:0,minWidth:0}}><label><span aria-hidden="true"><TechnicalIcon kind="material"/></span>Имя тела<input value={values.name} maxLength={200} onChange={e=>put('name',e.target.value)}/></label><label><span aria-hidden="true"><TechnicalIcon kind="material"/></span>Цвет тела<input type="color" value={values.color} onChange={e=>put('color',e.target.value)}/></label>
 {mode==='boolean'?<>{(['a','b'] as const).map(k=><label key={k}><span aria-hidden="true"><TechnicalIcon kind="profile"/></span>Тело {k.toUpperCase()}<select aria-label={'Тело '+k.toUpperCase()} value={values[k]} onChange={e=>put(k,e.target.value)}>{solids.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>)}<label><span aria-hidden="true"><TechnicalIcon kind="direction"/></span>Операция<select aria-label="Операция" value={values.kind} onChange={e=>put('kind',e.target.value)}><option value="fuse">Объединение</option><option value="cut">Вычитание A − B</option><option value="common">Пересечение</option></select></label><p>Исходные тела сохраняются.</p></>:<>{field('x','Начало X')}{field('y','Начало Y')}{field('z','Начало Z')}{mode==='box'?<>{field('sx','Длина X',true)}{field('sy','Ширина Y',true)}{field('sz','Высота Z',true)}</>:<>{field('radius','Радиус',true)}{field('height','Высота',true)}</>}</>}{busy&&<p role="status">Вычисление… Отмена отменяет сохранение результата.</p>}{error&&<p role="alert">{error}</p>}</fieldset></Dialog>}
 </section>;
}
