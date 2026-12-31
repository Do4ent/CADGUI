import {useEffect,useId,useMemo,useRef,useState} from 'react';
import type {PointerEvent as ReactPointerEvent} from 'react';
import type {Sketch,SketchConstraint,SketchPoint,SketchSegment} from './types';
import {constraintPoints, dependentElements, isolateConflict} from './coupledDiagnostics';
import {dimensionConflicts} from './dimensionConflicts';
import {linearDiagnostics, projectedLengthConflicts} from './linearDiagnostics';
import {angleConflicts} from './angleConflicts';
import {lengthConflicts} from './lengthConflicts';
import {createRectangleSketch,createCircleSketch,createArcSketch,createMixedSketch,curvedProfile,mixedProfile,moveSketchPoint,profilePoints,solveSketch} from './model';

export type SketchEditorProps={sketch:Sketch;onChange:(sketch:Sketch)=>void;disabled?:boolean;onValidityChange?:(valid:boolean)=>void};
export function sketchViewBox(points:readonly SketchPoint[]):[number,number,number,number]{
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
 const minX=Math.min(0,...xs),maxX=Math.max(10,...xs),minY=Math.min(0,...ys),maxY=Math.max(10,...ys);
 const pad=Math.max(3,Math.max(maxX-minX,maxY-minY)*.15);
 return [minX-pad,-maxY-pad,maxX-minX+2*pad,maxY-minY+2*pad];
}
export function snapSketchCoordinate(value:number,snap:boolean):number{return snap?Math.round(value):value}
export function nextSketchId(prefix:string,ids:readonly string[]):string{let n=1;while(ids.includes(prefix+n))n++;return prefix+n}
export function solvedSketchDraft(candidate:Sketch):Sketch{const next=structuredClone(candidate),result=solveSketch(next);if(result.status==='inconsistent')throw new Error(result.message||'Противоречивые ограничения');return {...next,points:result.points}}
export function removeSketchPointDraft(sketch:Sketch,id:string):Sketch{
 if(sketch.geometry&&sketch.geometry.kind!=='mixed')throw new Error('Опорные точки окружности и дуги нельзя удалять. Выберите другой тип профиля.');
 const geometryRef=sketch.geometry?.kind==='mixed'&&sketch.geometry.segments.some(e=>e.start===id||e.end===id||(e.kind==='arc'&&e.center===id));
 const constraintRef=sketch.constraints.some(c=>c.kind==='fixed'?c.pointId===id:c.kind==='tangent'?c.center===id||c.point===id||c.other===id:c.a===id||c.b===id||((c.kind==='equal-length'||c.kind==='angle')&&(c.c===id||c.d===id)));
 if(geometryRef||constraintRef)throw new Error(`Точка ${id} используется в геометрии или ограничениях. Сначала удалите эти ссылки.`);
 return solvedSketchDraft({...sketch,points:sketch.points.filter(p=>p.id!==id)});
}
/** SVG uses downwards Y: model CCW arcs therefore use SVG sweep flag 0. */
export function sketchCurveSvg(sketch:Sketch):{kind:'circle'|'arc';center:[number,number];radius:number;path?:string;sweep?:number}|null {
 const g=sketch.geometry;if(!g||g.kind==='mixed')return null;
 const center=sketch.points.find(p=>p.id===g.center),start=sketch.points.find(p=>p.id===(g.kind==='circle'?g.rim:g.start));
 if(!center||!start)return null;const radius=Math.hypot(start.x-center.x,start.y-center.y);if(!(radius>0))return null;
 const c:[number,number]=[center.x,center.y];if(g.kind==='circle')return {kind:'circle',center:c,radius};
 const end=sketch.points.find(p=>p.id===g.end);if(!end)return null;
 const a=Math.atan2(start.y-center.y,start.x-center.x),b=Math.atan2(end.y-center.y,end.x-center.x),tau=Math.PI*2;
 const sweep=g.ccw?((b-a)%tau+tau)%tau:-(((a-b)%tau+tau)%tau);
 const arc=`A ${radius} ${radius} 0 ${Math.abs(sweep)>Math.PI?1:0} ${g.ccw?0:1} ${end.x} ${-end.y}`;
 return {kind:'arc',center:c,radius,sweep,path:sketch.closed?`M ${center.x} ${-center.y} L ${start.x} ${-start.y} ${arc} Z`:`M ${start.x} ${-start.y} ${arc}`};
}
export function mixedSvgEdges(sketch:Sketch):{id:string;kind:'line'|'arc';path:string;command:string;start:[number,number];sweep?:number}[]{
 if(sketch.geometry?.kind!=='mixed')return [];
 return sketch.geometry.segments.flatMap<{id:string;kind:'line'|'arc';path:string;command:string;start:[number,number];sweep?:number}>(e=>{const start=sketch.points.find(p=>p.id===e.start),end=sketch.points.find(p=>p.id===e.end);if(!start||!end)return [];
  const move=`M ${start.x} ${-start.y}`;if(e.kind==='line'){const command=`L ${end.x} ${-end.y}`;return [{id:e.id,kind:e.kind,path:`${move} ${command}`,command,start:[start.x,start.y] as [number,number]}]}
  const curve=sketchCurveSvg({...sketch,closed:false,geometry:{kind:'arc',center:e.center,start:e.start,end:e.end,ccw:e.ccw}});if(!curve?.path)return [];
  const command=curve.path.slice(curve.path.indexOf('A '));return [{id:e.id,kind:e.kind,path:curve.path,command,start:[start.x,start.y] as [number,number],sweep:curve.sweep}];
 });
}
export function sketchGeometryViewBox(sketch:Sketch):[number,number,number,number]{
 const curves=sketch.geometry?.kind==='mixed'?sketch.geometry.segments.flatMap(e=>e.kind==='arc'?[sketchCurveSvg({...sketch,geometry:{kind:'arc',center:e.center,start:e.start,end:e.end,ccw:e.ccw}})]:[]):[sketchCurveSvg(sketch)];
 return sketchViewBox([...sketch.points,...curves.flatMap(curve=>curve?[{id:'__boundMin',x:curve.center[0]-curve.radius,y:curve.center[1]-curve.radius},{id:'__boundMax',x:curve.center[0]+curve.radius,y:curve.center[1]+curve.radius}]:[])]);
}
/** Split a real mixed edge; no unused point can leak into the strict source model. */
export function addMixedSketchPoint(sketch:Sketch,selected:string|null):{sketch:Sketch;pointId:string}{
 if(sketch.geometry?.kind!=='mixed')throw Error('Нужен смешанный контур');
 const edges=structuredClone(sketch.geometry.segments),index=Math.max(0,edges.findIndex(e=>e.start===selected)),edge=edges[index];if(edges.length>=32)throw Error('Не более 32 сегментов');
 const a=sketch.points.find(p=>p.id===edge.start)!,b=sketch.points.find(p=>p.id===edge.end)!;let x=(a.x+b.x)/2,y=(a.y+b.y)/2;
 if(edge.kind==='arc'){const curve=sketchCurveSvg({...sketch,geometry:{kind:'arc',center:edge.center,start:edge.start,end:edge.end,ccw:edge.ccw}});if(!curve)throw Error('Неверная дуга');const start=Math.atan2(a.y-curve.center[1],a.x-curve.center[0]),angle=start+curve.sweep!/2;x=curve.center[0]+curve.radius*Math.cos(angle);y=curve.center[1]+curve.radius*Math.sin(angle)}
 const pointId=nextSketchId('p',sketch.points.map(p=>p.id)),nextId=nextSketchId('s',edges.map(e=>e.id));
 edges.splice(index,1,{...edge,end:pointId},{...edge,id:nextId,start:pointId});
 const constraints=sketch.constraints.map(c=>edge.kind==='line'&&c.kind==='tangent'&&((c.point===edge.start&&c.other===edge.end)||(c.point===edge.end&&c.other===edge.start))?{...c,other:pointId}:c);
 return {pointId,sketch:solvedSketchDraft({...sketch,points:[...sketch.points,{id:pointId,x,y}],geometry:{kind:'mixed',segments:edges},constraints})};
}
export function sketchLabelFontSize(view:readonly number[],renderWidth=600,renderHeight=260):number{return 12*Math.max(view[2]/Math.max(1,renderWidth),view[3]/Math.max(1,renderHeight))}
const square={borderRadius:0};
function TechIcon({kind='constraint'}:{kind?:string}){return <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style={{verticalAlign:'middle',marginRight:4}}><path d={kind==='circle'?'M3 8a5 5 0 1010 0A5 5 0 003 8':kind==='arc'?'M3 11a5 5 0 119-4':kind==='vertical'?'M8 2V14':kind==='horizontal'?'M2 8H14':kind==='fixed'?'M4 7V4a4 4 0 018 0v3M3 7h10v7H3z':'M2 12L6 4l7 6'} fill="none" stroke="#2480b5" strokeWidth="1.6"/><circle cx="3" cy="12" r="2" fill="#da8b35"/><circle cx="13" cy="4" r="2" fill="#7056af"/></svg>}
function NumericField({label,value,onCommit,disabled,onValidityChange}:{label:string;value:number;onCommit:(n:number)=>void;disabled?:boolean;onValidityChange?:(valid:boolean)=>void}){
 const [text,setText]=useState(String(value)),[invalid,setInvalid]=useState(false);
 useEffect(()=>{setText(String(value));setInvalid(false);onValidityChange?.(true)},[value]);
 useEffect(()=>()=>onValidityChange?.(true),[]);
 const commit=()=>{const n=text.trim()===''?NaN:Number(text);if(!Number.isFinite(n)){setInvalid(true);onValidityChange?.(false);return}setInvalid(false);onCommit(n);onValidityChange?.(true)};
 return <label style={{display:'inline-flex',gap:4,alignItems:'center'}}><span><TechIcon kind={label.startsWith('X')?'horizontal':'vertical'}/>{label}</span><input aria-label={label} aria-invalid={invalid} type="number" step="any" value={text} disabled={disabled} style={{...square,width:92}} onChange={e=>{setText(e.target.value);setInvalid(e.target.value.trim()===''||!Number.isFinite(Number(e.target.value)));onValidityChange?.(e.target.value.trim()!==''&&Number.isFinite(Number(e.target.value))&&Number(e.target.value)===value)}} onBlur={commit} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();commit()}if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setText(String(value));setInvalid(false);onValidityChange?.(true)}}}/>{invalid&&<span role="alert">Введите конечное число</span>}</label>
}
const names:Record<SketchConstraint['kind'],string>={horizontal:'Горизонтальность',vertical:'Вертикальность',coincident:'Совпадение',fixed:'Фиксация',dx:'Расстояние X',dy:'Расстояние Y',distance:'Длина отрезка','equal-length':'Равные длины',angle:'Угол отрезков',tangent:'Касательность'};
// Fixing one solved point in a temporary copy removes exactly its independent
// local motions from the linearized system. These counts do not add across points.
export function pointMobility(sketch: Sketch, solved: ReturnType<typeof solveSketch>, id: string) {
 const point = solved.points.find(p => p.id === id);
 if (!point || solved.status === 'inconsistent') return;
 if (!solved.dof) return 0;
 try {
  const fixed: SketchConstraint = {
   id:nextSketchId('probe', sketch.constraints.map(c => c.id)), kind:'fixed', pointId:id, x:point.x, y:point.y,
  };
  const probe = solveSketch({...sketch, points:solved.points, constraints:[...sketch.constraints, fixed]});
  const delta = probe.rank - solved.rank;
  if (probe.status !== 'inconsistent' && delta >= 0 && delta <= 2) return delta;
 } catch {
  // At the constraint limit a probe cannot be added. Keep the global count.
  return;
 }
}

export function SketchEditor({sketch,onChange,disabled=false,onValidityChange}:SketchEditorProps){
 const [svgWidth,setSvgWidth]=useState(600);
 const [pruneUnused,setPruneUnused]=useState(false);
 const [segmentDraft,setSegmentDraft]=useState<SketchSegment[]|null>(null);
 const [numericValidity,setNumericValidity]=useState<Record<string,boolean>>({});
 const reportNumeric=(label:string)=>(valid:boolean)=>setNumericValidity(previous=>previous[label]===valid?previous:{...previous,[label]:valid});
 const [selected,setSelected]=useState<string|null>(sketch.points[0]?.id??null),[snap,setSnap]=useState(true);
 const [failure,setFailure]=useState<{message:string;candidate?:Sketch}|null>(null),[resetKey,setResetKey]=useState(0);
 const [kind,setKind]=useState<SketchConstraint['kind']>('horizontal'),[a,setA]=useState(sketch.points[0]?.id??''),[b,setB]=useState(sketch.points[1]?.id??'');
 const [c,setC]=useState(sketch.points[2]?.id??sketch.points[0]?.id??''),[d,setD]=useState(sketch.points[3]?.id??sketch.points[1]?.id??'');
 const [value,setValue]=useState('10'),[fixedX,setFixedX]=useState('0'),[fixedY,setFixedY]=useState('0');
 const svgRef=useRef<SVGSVGElement>(null),drag=useRef<{pointerId:number;id:string;view:[number,number,number,number]}|null>(null);
 useEffect(()=>{const svg=svgRef.current;if(!svg||typeof ResizeObserver==='undefined')return;const update=()=>setSvgWidth(svg.getBoundingClientRect().width||600);update();const observer=new ResizeObserver(update);observer.observe(svg);return()=>observer.disconnect()},[]);
 const [dragView,setDragView]=useState<[number,number,number,number]|null>(null);const gridId=useId().replace(/:/g,'');
 useEffect(()=>{if(!sketch.points.some(p=>p.id===selected))setSelected(sketch.points[0]?.id??null);if(!sketch.points.some(p=>p.id===a))setA(sketch.points[0]?.id??'');if(!sketch.points.some(p=>p.id===b))setB(sketch.points[1]?.id??sketch.points[0]?.id??'');if(!sketch.points.some(p=>p.id===c))setC(sketch.points[2]?.id??sketch.points[0]?.id??'');if(!sketch.points.some(p=>p.id===d))setD(sketch.points[3]?.id??sketch.points[1]?.id??'')},[sketch.points,selected,a,b,c,d]);
 useEffect(()=>{setFailure(null)},[sketch.id]);
 const summary=useMemo(()=>{try{return {result:solveSketch(sketch),error:''}}catch(error){return {result:null,error:String(error)}}},[sketch]);
 const conflicts = useMemo(() => {
   const candidate = failure?.candidate;
   if (!candidate) return [];
   // Prefer direct contradictions over longer chains involving the same edit.
   const direct = [...linearDiagnostics(candidate).conflicts, ...dimensionConflicts(candidate.constraints)];
   const chain = direct.length ? direct : [
     ...lengthConflicts(candidate.constraints, candidate.geometry),
     ...angleConflicts(candidate.constraints),
   ];
   const ids = new Set(chain.length ? chain : projectedLengthConflicts(candidate));
   return candidate.constraints.filter(c => ids.has(c.id));
 }, [failure]);
 const [showDof,setShowDof]=useState(false);
 const [showDependent,setShowDependent]=useState(false);
 const [probe,setProbe]=useState<{
  candidate:Sketch;result?:ReturnType<typeof isolateConflict>;error?:string
 }|null>(null);
 const activeProbe=probe && probe.candidate===failure?.candidate ? probe : null;
 const diagnosis=activeProbe?.result;
 const pending=activeProbe&&!diagnosis&&!activeProbe.error ? activeProbe.candidate : null;
 useEffect(()=>{
  if(!pending)return;
  let worker:Worker|undefined;
  let cancelled=false;
  const fail=()=>{
   if(!cancelled)setProbe({candidate:pending,error:'Не удалось проверить ограничения. Повторите проверку.'});
  };
  const timeout=window.setTimeout(fail,15000);
  void import('./startConflictWorker').then(({startConflictWorker})=>{
   if(cancelled)return;
   worker=startConflictWorker();
   worker.onmessage=event=>{if(!cancelled)setProbe({candidate:pending,result:event.data});};
   worker.onerror=fail;
   worker.onmessageerror=fail;
   worker.postMessage(pending);
  }).catch(fail);
  return ()=>{cancelled=true;window.clearTimeout(timeout);worker?.terminate();};
 },[pending]);
 const mobility=useMemo(()=>showDof && selected && summary.result
  ? pointMobility(sketch,summary.result,selected) : undefined,[showDof,selected,summary.result,sketch]);
 const linked=useMemo(()=>showDependent && selected ? dependentElements(sketch,selected) : null,
  [showDependent,selected,sketch]);
 const suspects=failure?.candidate?.constraints.filter(c=>diagnosis?.ids.includes(c.id))??[];
 const suspectPoints=new Set(suspects.flatMap(constraintPoints));
 const conflictingIds = useMemo(() => new Set(conflicts.map(c => c.id)), [conflicts]);
 const redundant = useMemo(() => new Set(summary.result?.redundant
   ? linearDiagnostics(sketch).redundant : []), [sketch, summary.result]);
 const profileError=useMemo(()=>{if(!sketch.closed)return 'Открытый профиль: выдавливание недоступно';try{if(sketch.geometry?.kind==='mixed')mixedProfile(sketch);else if(sketch.geometry)curvedProfile(sketch);else profilePoints(sketch);return ''}catch(error){return error instanceof Error?error.message:String(error)}},[sketch]);
 const activeNumberValid=(text:string)=>text.trim()!==''&&Number.isFinite(Number(text));
 const formValid=kind==='fixed'?activeNumberValid(fixedX)&&activeNumberValid(fixedY):kind==='dx'||kind==='dy'||kind==='distance'||kind==='angle'?activeNumberValid(value)&&(kind!=='distance'||Number(value)>=.00001)&&(kind!=='angle'||Math.abs(Number(value))<=180):true;
 const editorValid=segmentDraft===null&&!failure&&!summary.error&&summary.result?.status!=='inconsistent'&&Object.values(numericValidity).every(Boolean)&&formValid;
 useEffect(()=>{onValidityChange?.(editorValid)},[editorValid,onValidityChange]);
 const mixedEdges=mixedSvgEdges(sketch);
 const curve=sketchCurveSvg(sketch);
 const view=dragView??sketchGeometryViewBox(sketch),r=Math.max(view[2],view[3])*.012;
 const cancelUnapplied=()=>{setFailure(null);setSegmentDraft(null);setPruneUnused(false);setResetKey(k=>k+1);setNumericValidity({});setValue('10');setFixedX('0');setFixedY('0')};
 const attempt=(candidate:Sketch)=>{if(disabled)return false;try{onChange(solvedSketchDraft(candidate));setFailure(null);return true}catch(error){setFailure({message:error instanceof Error?error.message:String(error),candidate:structuredClone(candidate)});return false}};
 const move=(id:string,x:number,y:number)=>{if(disabled)return;try{onChange(moveSketchPoint(sketch,id,x,y));setFailure(null)}catch(error){setFailure({message:error instanceof Error?error.message:String(error)})}};
 const position=(event:ReactPointerEvent)=>{const svg=svgRef.current,ctm=svg?.getScreenCTM();if(!svg||!ctm)return null;const p=svg.createSVGPoint();p.x=event.clientX;p.y=event.clientY;const q=p.matrixTransform(ctm.inverse());return [snapSketchCoordinate(q.x,snap),snapSketchCoordinate(-q.y,snap)] as const};
 const endDrag=(event:ReactPointerEvent)=>{if(drag.current?.pointerId!==event.pointerId)return;drag.current=null;setDragView(null);if(svgRef.current?.hasPointerCapture(event.pointerId))svgRef.current.releasePointerCapture(event.pointerId)};
 const applySegmentDraft=()=>{if(sketch.geometry?.kind!=='mixed'||!segmentDraft)return;let candidate:Sketch={...sketch,geometry:{kind:'mixed',segments:segmentDraft}};
  if(pruneUnused){const used=new Set(segmentDraft.flatMap(e=>e.kind==='arc'?[e.start,e.end,e.center]:[e.start,e.end]));candidate={...candidate,points:sketch.points.filter(p=>used.has(p.id)),constraints:sketch.constraints.filter(c=>c.kind==='fixed'?used.has(c.pointId):c.kind==='tangent'?[c.center,c.point,c.other].every(id=>used.has(id)):[c.a,c.b,...(c.kind==='angle'||c.kind==='equal-length'?[c.c,c.d]:[])].every(id=>used.has(id)))}}
  if(attempt(candidate)){setSegmentDraft(null);setPruneUnused(false)}
 };
 const editSegments=(edit:(segments:SketchSegment[])=>SketchSegment[])=>{if(disabled||sketch.geometry?.kind!=='mixed')return;setSegmentDraft(edit(structuredClone(segmentDraft??sketch.geometry.segments)));setFailure(null)};
 const addConstraint=()=>{try{
  const id=nextSketchId('c',sketch.constraints.map(c=>c.id));let constraint:SketchConstraint;
  if(kind==='fixed'){const x=Number(fixedX),y=Number(fixedY);if(!fixedX.trim()||!fixedY.trim()||!Number.isFinite(x)||!Number.isFinite(y))throw Error('Введите конечные координаты фиксации');constraint={id,kind,pointId:a,x,y}}
  else if(kind==='tangent'){if(new Set([a,b,c]).size!==3)throw Error('Нужны разные центр, точка касания и другая точка');constraint={id,kind,center:a,point:b,other:c}}
  else {if(a===b)throw Error('Выберите две разные точки');if(kind==='equal-length'||kind==='angle'){if(c===d||!c||!d)throw Error('Выберите две разные точки второго отрезка');if(kind==='angle'){const n=Number(value);if(!value.trim()||!Number.isFinite(n)||Math.abs(n)>180)throw Error('Введите угол от −180 до 180 градусов');constraint={id,kind,a,b,c,d,value:n}}else constraint={id,kind,a,b,c,d}}else if(kind==='dx'||kind==='dy'||kind==='distance'){const n=Number(value);if(!value.trim()||!Number.isFinite(n))throw Error('Введите конечное знаковое расстояние');constraint={id,kind,a,b,value:n}}else constraint={id,kind,a,b}}
  attempt({...sketch,constraints:[...sketch.constraints,constraint]});
 }catch(error){setFailure({message:error instanceof Error?error.message:String(error)})}};
 return <div className="sketch-editor" data-sketch-editor-valid={editorValid} data-sketch-draft-status={failure?'rejected':summary.result?.status??'invalid'} style={{display:'grid',gap:8}}>
  {sketch.constraintAngle!==undefined && <small>Оси ограничений повёрнуты на {sketch.constraintAngle}°. Горизонтальность, вертикальность, ΔX и ΔY заданы по этим осям. Координаты точек заданы в плоскости эскиза.</small>}
  <div role="status" data-sketch-solver-status={summary.result?.status} style={{fontSize:12}}>Статус: {summary.result?.status==='fully-constrained'?'полностью определён':summary.result?.status==='under-constrained'?'недоопределён':'противоречивый'} · DOF: {summary.result?.dof??'—'} · Ранг: {summary.result?.rank??'—'} · Избыточность: {summary.result?.redundant??'—'} · Невязка: {summary.result?.residual.toPrecision(3)??'—'}</div>
  <div role="group" aria-label="Диагностика эскиза" style={{display:'flex',gap:6,flexWrap:'wrap'}}>
   <button type="button" style={square} disabled={disabled||!failure?.candidate||!!pending}
    onClick={()=>{
     const candidate=failure?.candidate;
     if(candidate)setProbe({candidate});
    }}>Найти конфликтующие ограничения</button>
   <button type="button" style={square} aria-pressed={showDof} disabled={!summary.result}
    onClick={()=>setShowDof(!showDof)}>Показать степени свободы</button>
   <button type="button" style={square} aria-pressed={showDependent} disabled={!selected}
    onClick={()=>setShowDependent(!showDependent)}>Выделить зависимые элементы</button>
  </div>
  {showDof&&summary.result&&<div data-sketch-dof={summary.result.dof} role="status">
   Принятый эскиз · Степени свободы: {summary.result.dof} · Координаты: {sketch.points.length*2} · Ранг: {summary.result.rank}
   {selected&&<div data-sketch-point-dof={mobility}>Подвижность точки {selected}: {mobility??'нет оценки'}
    {mobility===0?' · закреплена':mobility===1?' · одно направление':mobility===2?' · два направления':''}</div>}
  </div>}
  {linked&&<div role="status">Связи точки {selected} · Точки: {linked.points.join(', ')} · Ограничения: {linked.constraints.join(', ')||'нет'}</div>}
  {pending&&<div role="status">Проверка ограничений…</div>}
  {activeProbe?.error&&<div role="alert">{activeProbe.error}</div>}
  {diagnosis&&<div role="status" data-sketch-diagnosis="">
   {diagnosis.limited?'Повторное решение доступно для эскизов до 10 точек, 16 ограничений и 16 сегментов.':
    !suspects.length?'Не удалось изолировать конфликт. Проверьте геометрию и начальное положение точек.':
    <>Неудачный черновик · Решатель не нашёл решение для группы. Без любого одного ограничения из неё решение найдено.
     <ul>{suspects.map(c=><li key={c.id}><span data-sketch-suspect="true" data-sketch-suspect-id={c.id}>
      <strong>{c.id}</strong> · {names[c.kind]} · {constraintPoints(c).join(', ')}
      {'value' in c&&` = ${c.value}${c.kind==='angle'?'°':' мм'}`}
     </span></li>)}</ul>
    </>}
  </div>}
  {summary.error&&<div role="alert">{summary.error}</div>}
  {failure && <div role="alert" style={{border:'1px solid #b44535', padding:6}}>
    <strong>Изменение не применено: </strong>
    {conflicts.length ? <div data-sketch-conflicts="">
      Конфликт ограничений
      <ul>{conflicts.map(c => <li key={c.id} data-conflicting-id={c.id}>
        <strong>{c.id}</strong> · {names[c.kind]}{' '}
        {c.kind === 'fixed' ? `${c.pointId} (${c.x}, ${c.y})` :
          c.kind === 'angle' || c.kind === 'equal-length' ? `${c.a} → ${c.b}, ${c.c} → ${c.d}` :
          c.kind === 'tangent' ? `${c.center} → ${c.point}, ${c.point} → ${c.other}` :
          'a' in c ? `${c.a} → ${c.b}` : ''}
        {'value' in c && ` = ${c.value}${c.kind === 'angle' ? '°' : ' мм'}`}
      </li>)}</ul>
    </div> : <>{failure.message}
      {failure.candidate && <div>Неудачный черновик: {failure.candidate.constraints.map(c =>
        `${c.id}: ${names[c.kind]}${'value' in c ? ` = ${c.value}` : ''}`).join('; ')}</div>}
    </>}
    <button type="button" style={square} onPointerDown={e=>e.preventDefault()} onClick={cancelUnapplied}>
      Отменить неудачное изменение
    </button>
  </div>}
  {!failure&&!editorValid&&<button type="button" style={square} onPointerDown={e=>e.preventDefault()} onClick={cancelUnapplied}>Отменить ввод</button>}
  <div style={{display:'flex',gap:12,flexWrap:'wrap'}}><label><input type="checkbox" checked={snap} disabled={disabled} onChange={e=>setSnap(e.target.checked)}/><TechIcon/>Сетка 1 мм</label><label><input type="checkbox" checked={sketch.closed} disabled={disabled||sketch.geometry?.kind==='circle'} onChange={e=>attempt({...sketch,closed:e.target.checked})}/><TechIcon/>Замкнутый профиль</label><span>Плоскость {sketch.plane}, координаты в мм</span></div>
  <svg ref={svgRef} role="group" aria-label="Геометрия эскиза" viewBox={view.join(' ')} style={{width:'100%',height:260,border:'1px solid #687887',background:'var(--panel,#f4f7fa)',touchAction:'none'}} onPointerMove={event=>{const d=drag.current;if(!d||d.pointerId!==event.pointerId)return;const p=position(event);if(p)move(d.id,p[0],p[1])}} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={event=>{if(drag.current?.pointerId===event.pointerId){drag.current=null;setDragView(null)}}}>
   <defs><pattern id={gridId} width="1" height="1" patternUnits="userSpaceOnUse"><path d="M 1 0 L 0 0 0 1" fill="none" stroke="#8393a3" strokeWidth={.025}/></pattern></defs>
   {snap&&<rect x={view[0]} y={view[1]} width={view[2]} height={view[3]} fill={`url(#${gridId})`} pointerEvents="none"/>}
   <path d={`M${view[0]} 0H${view[0]+view[2]}M0 ${view[1]}V${view[1]+view[3]}`} stroke="#778895" strokeWidth={r*.15} pointerEvents="none"/>
   {!sketch.geometry&&sketch.points.length>1&&<path d={sketch.points.map((p,i)=>`${i?'L':'M'}${p.x} ${-p.y}`).join(' ')+(sketch.closed?'Z':'')} fill={sketch.closed?'#3584ad18':'none'} stroke="#287da7" strokeWidth={r*.3} pointerEvents="none"/>}
   {mixedEdges.length>0&&<g><path data-sketch-mixed-path d={`M ${mixedEdges[0].start[0]} ${-mixedEdges[0].start[1]} ${mixedEdges.map(e=>e.command).join(' ')}${sketch.closed?' Z':''}`} fill={sketch.closed?'#3584ad18':'none'} pointerEvents="none"/>{mixedEdges.map(e=><path key={e.id} data-sketch-segment-id={e.id} data-sketch-segment-kind={e.kind} data-sketch-arc-sweep={e.sweep} d={e.path} fill="none" stroke="#287da7" strokeWidth={r*.3} pointerEvents="none"/>)}</g>}
   {curve?.kind==='circle'&&<circle data-sketch-curve="circle" cx={curve.center[0]} cy={-curve.center[1]} r={curve.radius} fill={sketch.closed?'#3584ad18':'none'} stroke="#287da7" strokeWidth={r*.3} pointerEvents="none"/>}
   {curve?.kind==='arc'&&<path data-sketch-curve="arc" data-sketch-arc-sweep={curve.sweep} d={curve.path} fill={sketch.closed?'#3584ad18':'none'} stroke="#287da7" strokeWidth={r*.3} pointerEvents="none"/>}
   {sketch.points.map(p=><g key={p.id}><circle role="button" tabIndex={disabled?-1:0} aria-label={`Точка ${p.id}`} aria-pressed={selected===p.id} data-sketch-point-id={p.id} data-sketch-dependent={linked?.points.includes(p.id)||undefined} data-sketch-point-x={p.x} data-sketch-point-y={p.y} cx={p.x} cy={-p.y} r={r} fill={selected===p.id?'#e5a345':'#237da8'} stroke={suspectPoints.has(p.id)?'#d24537':linked?.points.includes(p.id)?'#0a927f':'#fff'}
    strokeWidth={r*(suspectPoints.has(p.id)||linked?.points.includes(p.id)?0.55:0.2)} style={{cursor:disabled?'default':'grab'}} onClick={()=>setSelected(p.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();setSelected(p.id)}}} onPointerDown={event=>{if(disabled||event.button!==0)return;event.preventDefault();setSelected(p.id);drag.current={pointerId:event.pointerId,id:p.id,view};setDragView(view);svgRef.current?.setPointerCapture(event.pointerId)}}/><text x={p.x+r*1.5} y={-p.y-r} fontSize={sketchLabelFontSize(view,svgWidth)} data-sketch-point-label={p.id} fill="currentColor" pointerEvents="none">{p.id}</text></g>)}
  </svg>
  {profileError&&<div role="status" data-sketch-profile-diagnostic>{profileError}</div>}
  <div style={{display:'flex',gap:6,flexWrap:'wrap'}}><button type="button" style={square} disabled={disabled||!!sketch.geometry&&sketch.geometry.kind!=='mixed'||sketch.points.length>=32} onClick={()=>{if(sketch.geometry?.kind==='mixed'){try{const next=addMixedSketchPoint(sketch,selected);if(attempt(next.sketch))setSelected(next.pointId)}catch(error){setFailure({message:error instanceof Error?error.message:String(error)})}return}const last=sketch.points.at(-1);const id=nextSketchId('p',sketch.points.map(p=>p.id));attempt({...sketch,points:[...sketch.points,{id,x:(last?.x??-5)+5,y:(last?.y??-5)+5}]});setSelected(id)}}><TechIcon/>Добавить точку</button><button type="button" style={square} disabled={disabled||!!sketch.geometry&&sketch.geometry.kind!=='mixed'||!selected} onClick={()=>{try{onChange(removeSketchPointDraft(sketch,selected!));setFailure(null)}catch(error){setFailure({message:error instanceof Error?error.message:String(error)})}}}><TechIcon/>Удалить точку</button><button type="button" style={square} disabled={disabled} onClick={()=>{const rectangle=createRectangleSketch(sketch.id);if(attempt({...rectangle,name:sketch.name,plane:sketch.plane,origin:[...sketch.origin],...(sketch.holes?{holes:[...sketch.holes]}:{})}))setSegmentDraft(null)}}><TechIcon/>Прямоугольник</button><button type="button" style={square} disabled={disabled} onClick={()=>{const next=createCircleSketch(sketch.id);if(attempt({...next,name:sketch.name,plane:sketch.plane,origin:[...sketch.origin],...(sketch.holes?{holes:[...sketch.holes]}:{})}))setSegmentDraft(null)}}><TechIcon kind="circle"/>Окружность</button><button type="button" style={square} disabled={disabled} onClick={()=>{const next=createArcSketch(sketch.id);if(attempt({...next,name:sketch.name,plane:sketch.plane,origin:[...sketch.origin],...(sketch.holes?{holes:[...sketch.holes]}:{})}))setSegmentDraft(null)}}><TechIcon kind="arc"/>Дуга</button><button type="button" style={square} disabled={disabled} onClick={()=>{const next=createMixedSketch(sketch.id);if(attempt({...next,name:sketch.name,plane:sketch.plane,origin:[...sketch.origin],...(sketch.holes?{holes:[...sketch.holes]}:{})}))setSegmentDraft(null)}}><TechIcon/>Смешанный контур</button></div>
  <div style={{fontSize:12}}>Кнопки «Прямоугольник», «Окружность» , «Дуга» и «Смешанный контур» заменяют точки, тип геометрии и все ограничения; имя и плоскость сохраняются. В смешанном контуре новая точка делит сегмент, начинающийся в выбранной точке, либо первый сегмент; касательность линии переносится на соседнюю новую точку; удалить используемую точку можно только после удаления ссылок на неё. У окружности две опорные точки (центр и точка радиуса), у дуги три (центр, начало, конец); добавление и удаление опорных точек недоступно.</div>
  {sketch.geometry?.kind==='arc'&&<label><input type="checkbox" aria-label="Против часовой стрелки" checked={sketch.geometry.ccw} disabled={disabled} onChange={e=>{if(sketch.geometry?.kind==='arc')attempt({...sketch,geometry:{...sketch.geometry,ccw:e.target.checked}})}}/><TechIcon kind="arc"/>Против часовой стрелки</label>}
  {sketch.geometry?.kind==='mixed'&&<fieldset disabled={disabled} style={square}><legend><TechIcon/>Сегменты смешанного контура</legend>
   <div style={{fontSize:12}}>Упорядоченная цепочка линий и точных дуг. Неявно: равные радиусы концов каждой дуги; касательность задаётся отдельным ограничением. Изменения таблицы применяются только после проверки цепочки.</div>
   <table aria-label="Сегменты контура"><thead><tr><th>ID</th><th>Геометрия</th><th>Начало</th><th>Конец</th><th>Центр</th><th>Направление</th><th>Порядок</th></tr></thead><tbody>{(segmentDraft??sketch.geometry.segments).map((edge,index)=><tr key={edge.id} data-sketch-segment-row={edge.id}><td>{edge.id}</td><td><select style={square} aria-label={`Тип сегмента ${edge.id}`} value={edge.kind} onChange={event=>editSegments(rows=>rows.map(e=>e.id===edge.id?event.target.value==='line'?{id:e.id,kind:'line',start:e.start,end:e.end}:{id:e.id,kind:'arc',start:e.start,end:e.end,center:e.kind==='arc'?e.center:sketch.points.find(p=>p.id!==e.start&&p.id!==e.end)?.id??'',ccw:e.kind==='arc'?e.ccw:true}:e))}><option value="line">Линия</option><option value="arc">Дуга</option></select></td>
   {(['start','end'] as const).map(key=><td key={key}><select style={square} aria-label={`${key==='start'?'Начало':'Конец'} сегмента ${edge.id}`} value={edge[key]} onChange={event=>editSegments(rows=>rows.map(e=>e.id===edge.id?{...e,[key]:event.target.value}:e))}>{sketch.points.map(p=><option key={p.id}>{p.id}</option>)}</select></td>)}
   <td>{edge.kind==='arc'?<select style={square} aria-label={`Центр сегмента ${edge.id}`} value={edge.center} onChange={event=>editSegments(rows=>rows.map(e=>e.id===edge.id&&e.kind==='arc'?{...e,center:event.target.value}:e))}>{sketch.points.map(p=><option key={p.id}>{p.id}</option>)}</select>:'—'}</td><td>{edge.kind==='arc'&&<label><input type="checkbox" aria-label={`Против часовой стрелки ${edge.id}`} checked={edge.ccw} onChange={event=>editSegments(rows=>rows.map(e=>e.id===edge.id&&e.kind==='arc'?{...e,ccw:event.target.checked}:e))}/>CCW</label>}</td>
   <td><button type="button" style={square} aria-label={`Выше сегмент ${edge.id}`} disabled={index===0} onClick={()=>editSegments(rows=>{[rows[index-1],rows[index]]=[rows[index],rows[index-1]];return rows})}>↑</button><button type="button" style={square} aria-label={`Ниже сегмент ${edge.id}`} disabled={index===(segmentDraft??(sketch.geometry?.kind==='mixed'?sketch.geometry.segments:[])).length-1} onClick={()=>editSegments(rows=>{[rows[index+1],rows[index]]=[rows[index],rows[index+1]];return rows})}>↓</button><button type="button" style={square} aria-label={`Удалить сегмент ${edge.id}`} onClick={()=>editSegments(rows=>rows.filter(e=>e.id!==edge.id))}>Удалить</button></td></tr>)}</tbody></table>
   <label><input type="checkbox" aria-label="Удалить неиспользуемые точки и ограничения" checked={pruneUnused} onChange={e=>setPruneUnused(e.target.checked)}/>При применении удалить неиспользуемые точки и связанные ограничения</label>
   <div style={{display:'flex',gap:6}}><button type="button" style={square} onClick={()=>editSegments(rows=>[...rows,{id:nextSketchId('s',rows.map(e=>e.id)),kind:'line',start:rows.at(-1)?.end??sketch.points[0]?.id??'',end:rows[0]?.start??sketch.points[1]?.id??''}])}>Добавить сегмент</button><button type="button" style={square} disabled={!segmentDraft} onClick={applySegmentDraft}>Применить сегменты</button><button type="button" style={square} disabled={!segmentDraft} onClick={()=>{setSegmentDraft(null);setPruneUnused(false);setFailure(null)}}>Отменить сегменты</button></div>
   {segmentDraft&&<div role="status" data-sketch-segment-draft>Таблица не применена. SVG показывает последнюю согласованную геометрию.</div>}
  </fieldset>}
  <table aria-label="Координаты точек" style={{fontSize:12}}><thead><tr><th>Точка</th><th>X, мм</th><th>Y, мм</th></tr></thead><tbody key={resetKey}>{sketch.points.map(p=><tr key={p.id} aria-selected={selected===p.id}><td><button type="button" style={square} disabled={disabled} onClick={()=>setSelected(p.id)}>{p.id}</button></td><td><NumericField label={`X ${p.id}`} onValidityChange={reportNumeric(`X ${p.id}`)} value={p.x} disabled={disabled} onCommit={n=>move(p.id,n,p.y)}/></td><td><NumericField label={`Y ${p.id}`} onValidityChange={reportNumeric(`Y ${p.id}`)} value={p.y} disabled={disabled} onCommit={n=>move(p.id,p.x,n)}/></td></tr>)}</tbody></table>
  <fieldset disabled={disabled} style={square}><legend><TechIcon/>Ограничения</legend><ul style={{paddingLeft:18}}>{sketch.constraints.map(c=><li key={c.id} data-sketch-constraint-id={c.id}
    data-sketch-dependent={linked?.constraints.includes(c.id)||undefined} style={{marginBottom:5}}>
    {diagnosis?.ids.includes(c.id)&&<strong>Проверить · </strong>}
    {linked?.constraints.includes(c.id)&&<strong style={{borderInlineStart:'3px solid #0a927f',paddingInlineStart:4}}>Связано · </strong>}
    {conflictingIds.has(c.id) && <strong data-sketch-conflict-row={c.id}>Конфликт · </strong>}
    {!conflictingIds.has(c.id) && redundant.has(c.id) && <strong title="Остальные ограничения уже задают это условие">Избыточное · </strong>}
    <TechIcon kind={c.kind}/>{names[c.kind]}: {c.kind==='fixed'?c.pointId:c.kind==='tangent'?`${c.center} ⟂ ${c.point} → ${c.other}`:c.kind==='equal-length'||c.kind==='angle'?`${c.a} → ${c.b} = ${c.c} → ${c.d}`:`${c.a} → ${c.b}`} {'value' in c&&<NumericField key={`${c.id}-${resetKey}`} label={`Значение ${c.id}`} onValidityChange={reportNumeric(`value ${c.id}`)} value={c.value} disabled={disabled} onCommit={value=>attempt({...sketch,constraints:sketch.constraints.map(row=>row.id===c.id?{...c,value}:row)})}/>} {c.kind==='fixed'&&<><NumericField key={`x-${c.id}-${resetKey}`} label={`X фиксации ${c.id}`} onValidityChange={reportNumeric(`fixedX ${c.id}`)} value={c.x} onCommit={x=>attempt({...sketch,constraints:sketch.constraints.map(row=>row.id===c.id?{...c,x}:row)})}/><NumericField key={`y-${c.id}-${resetKey}`} label={`Y фиксации ${c.id}`} onValidityChange={reportNumeric(`fixedY ${c.id}`)} value={c.y} onCommit={y=>attempt({...sketch,constraints:sketch.constraints.map(row=>row.id===c.id?{...c,y}:row)})}/></>} <button type="button" style={square} aria-label={`Удалить ограничение ${c.id}`} onClick={()=>attempt({...sketch,constraints:sketch.constraints.filter(row=>row.id!==c.id)})}>Удалить</button></li>)}</ul>
   <div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}><label><TechIcon/>Тип ограничения <select aria-label="Тип ограничения" style={square} value={kind} onChange={e=>setKind(e.target.value as SketchConstraint['kind'])}>{Object.entries(names).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><label><TechIcon/>{kind==='tangent'?'Центр дуги':'Первая точка'} <select aria-label={kind==='tangent'?'Центр дуги':'Первая точка'} style={square} value={a} onChange={e=>setA(e.target.value)}>{sketch.points.map(p=><option key={p.id}>{p.id}</option>)}</select></label>{kind!=='fixed'&&<label><TechIcon/>{kind==='tangent'?'Точка касания':'Вторая точка'} <select aria-label={kind==='tangent'?'Точка касания':'Вторая точка'} style={square} value={b} onChange={e=>setB(e.target.value)}>{sketch.points.map(p=><option key={p.id}>{p.id}</option>)}</select></label>}
   {(kind==='dx'||kind==='dy'||kind==='distance'||kind==='angle')&&<label><TechIcon/>{kind==='angle'?'Угол, градусы':kind==='distance'?'Длина, мм':'Знаковое расстояние, мм'} <input type="number" step="any" aria-label="Значение ограничения" min={kind==='distance'?.00001:undefined} style={{...square,width:90}} value={value} onChange={e=>setValue(e.target.value)}/></label>}
   {(kind==='equal-length'||kind==='angle'||kind==='tangent')&&<><label><TechIcon/>{kind==='tangent'?'Другая точка линии':'Третья точка'} <select aria-label={kind==='tangent'?'Другая точка линии':'Третья точка'} style={square} value={c} onChange={e=>setC(e.target.value)}>{sketch.points.map(p=><option key={p.id}>{p.id}</option>)}</select></label>{kind!=='tangent'&&<label><TechIcon/>Четвёртая точка <select aria-label="Четвёртая точка" style={square} value={d} onChange={e=>setD(e.target.value)}>{sketch.points.map(p=><option key={p.id}>{p.id}</option>)}</select></label>}</>}
   {kind==='fixed'&&<><label><TechIcon kind="horizontal"/>X фиксации <input type="number" step="any" aria-label="X фиксации" style={{...square,width:90}} value={fixedX} onChange={e=>setFixedX(e.target.value)}/></label><label><TechIcon kind="vertical"/>Y фиксации <input type="number" step="any" aria-label="Y фиксации" style={{...square,width:90}} value={fixedY} onChange={e=>setFixedY(e.target.value)}/></label></>}
   <button type="button" style={square} disabled={!a||(kind!=='fixed'&&!b)} onClick={addConstraint}><TechIcon kind={kind}/>Добавить ограничение</button></div>
  </fieldset>
 </div>;
}
