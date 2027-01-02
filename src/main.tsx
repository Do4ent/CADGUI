import {useAssemblyClearance} from './documents/useAssemblyClearance';
import {useAssemblyInterference} from './documents/useAssemblyInterference';
import {useAssemblyPattern} from './documents/useAssemblyPattern';
import {usePanelActions,workspaceReason,type DrawingAction,type WorkspaceActions} from './components/ribbon/workspaceActions';
import {MechanismDragContext} from './kernel/MechanismDrag';
import {useMechanism} from './documents/useMechanism';
import {verifyParametricBodies} from './kernel/verifyParametricBodies';
import {buildAssemblyBom} from './documents/assemblyBom';
import {verifyImportedPlanarMates} from './documents/assemblyPlanarMateImport';
import type {AssemblyFaceHighlight,AssemblyViewportFacePick} from './documents/assemblyViewportFacePick';
import {AssemblyFixedMateDialog,fixedMateCandidates} from './documents/AssemblyFixedMateDialog';
import {AssemblyModelTree, AssemblyTreeActions, ModelTreeCount} from './documents/AssemblyModelTree';
import {useAssemblyTree} from './documents/useAssemblyTree';
import {AssemblyInstancesPanel} from './documents/AssemblyInstancesPanel';
import {materializeAssemblyPlacement,type AssemblyMate} from './documents/assemblyMates';
import {resolveAssemblyHierarchy,type AssemblyGroup} from './documents/assemblyHierarchy';
import type {AssemblyInstance} from './documents/assemblyInstances';
const EMPTY_INSTANCES: readonly AssemblyInstance[] = [];
const inspectAssemblyPlanarFaces=(brep:string)=>kernelClient.inspectPlanarFaces(brep);
const EMPTY_MATES: readonly AssemblyMate[] = [];
const EMPTY_GROUPS: readonly AssemblyGroup[] = [];
import {RecoveryBanner} from './components/documents/RecoveryBanner';
import {SketchPanel} from './sketch/SketchPanel';
import {rebuildSketchBodies} from './sketch/rebuild';
import {kernelClient} from './kernel/client';
import {removeExactBodies} from './kernel/model';
import {ExactModelPanel} from './kernel/ExactModelPanel';
import {ExactModelLayer} from './kernel/ExactModelLayer';
import type {ExactModelState,ExactSelection} from './kernel/types';
import {ExactSelectionRuntime} from './kernel/selection';
import {ModelAnnotationPanel} from './modelAnnotations/ModelAnnotationPanel';
import {ModelAnnotationLayer} from './modelAnnotations/ModelAnnotationLayer';
import {removeModelAnnotations, type ModelAnnotationState} from './modelAnnotations/model';
import {drawingCommands} from './drawing/toolkitCatalog';
import {useEditorDocuments} from './editor/useEditorDocuments';
import {openWorkspacePersistence,type WorkspacePersistence} from './editor/workspacePersistence';
import {DocumentTabs} from './components/documents/DocumentTabs';
import {Dialog} from './components/dialog';
import {prototypeRotationRadians} from './documents/prototypeRotation';
import {PipeMesh} from './components/viewport/PipeMesh';
import {parseDocument,validateItems,type CadItem} from './documents/documentModel';
import {selectItem, pruneSelection, selectItems, selectionMode, type SelectionState} from './selection/selectionModel';
import {ViewportBoxHitTest,ViewportBoxSelection} from './selection/ViewportBoxSelection';
import type {BoxDrag,BoxSelectionMode} from './selection/viewportBoxHitTest';
import {PrimitiveDialog} from './components/commands/PrimitiveDialog';
import {PrimitiveEditDialog,type PrimitiveEditTarget} from './components/commands/PrimitiveEditDialog';
import {draftToDimensions, type CommandDraft, type CommandKind} from './commands/parameterValidation';
import * as THREE from 'three';
import {DockManager} from './DockManager';
import {CustomRibbon} from './CustomRibbon';
import {CadIcon, type CadIconName} from './CadIcons';
import React,{lazy,Suspense,useEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';import{createRoot}from'react-dom/client';import{Canvas,ThreeEvent,useThree}from'@react-three/fiber';import{OrbitControls,Grid,GizmoHelper,GizmoViewport,Bounds}from'@react-three/drei';import{Box,Sun,Moon,Save,FolderOpen,Undo2,Redo2,Search,Eye,EyeOff,Copy,Trash2,Focus,Plus,ChevronDown,ChevronRight,PanelLeftClose,PanelRightClose,Settings2,Download,Upload,RotateCcw,Move3D,MousePointer2,Layers,Square,Info,Menu,Maximize,Grid3X3}from'lucide-react';import {commandCatalog,commandEnabled,contextCommandIds,type ContextArea} from './CommandRegistry';import './style.css';
import {drawingIntent} from './editor/drawingIntent';
const loadDrawingWorkspace=()=>import('./drawing/DrawingWorkspace');
const DrawingWorkspace=lazy(()=>loadDrawingWorkspace().then(
 module=>({default:module.DrawingWorkspace}),
 ()=>({default:()=> <div role="alert">Не удалось загрузить чертёж. Обновите страницу для повторной попытки.</div>}),
));
type Item=CadItem;
const initial:Item[]=[{id:'body',name:'Корпус редуктора',kind:'box',pos:[0,-.7,0],size:[4,.7,2.8],color:'#2771d5',visible:true,group:'Корпус'},{id:'cover',name:'Верхняя крышка',kind:'box',pos:[0,1.05,0],size:[3.6,.22,2.5],color:'#377ddd',visible:true,group:'Корпус'},{id:'input',name:'Входной вал',kind:'shaft',pos:[-1.5,.12,0],size:[.38,4,.38],color:'#a6b7c7',visible:true,group:'Передача'},{id:'output',name:'Выходной вал',kind:'shaft',pos:[1.1,.12,0],size:[.52,4,.52],color:'#9faebc',visible:true,group:'Передача'},{id:'gear1',name:'Ведущая шестерня',kind:'gear',pos:[-1.5,.12,0],size:[.8,.42,.8],color:'#d3a44d',visible:true,group:'Передача'},{id:'gear2',name:'Ведомая шестерня',kind:'gear',pos:[1.1,.12,0],size:[1.45,.45,1.45],color:'#aeb9c4',visible:true,group:'Передача'},{id:'bearing1',name:'Подшипник 6206',kind:'cylinder',pos:[-1.5,.12,1.25],size:[.6,.25,.6],color:'#8997a5',visible:true,group:'Подшипники'},{id:'bearing2',name:'Подшипник 6208',kind:'cylinder',pos:[1.1,.12,-1.25],size:[.75,.25,.75],color:'#8997a5',visible:true,group:'Подшипники'}];

const environmentDetails:Record<string,{root:string;groups:string[];fields:string[];hint:string;actions:string[]}>={
 'Модель':{root:'Деталь',groups:['Тела','Эскизы','Операции'],fields:['Материал','Видимость','Положение'],hint:'Выберите тело или операцию для просмотра свойств.',actions:['Создать эскиз','Выдавливание','Отверстие']},
 'Сборка':{root:'Сборка',groups:['Компоненты','Сопряжения','Начало координат'],fields:['Обозначение','Положение','Степени свободы'],hint:'Выберите компонент, чтобы изменить его демонстрационные параметры.',actions:['Вставить компонент','Сопряжение','Изолировать']},
 'Эскиз':{root:'Эскиз',groups:['Геометрия эскиза','Ограничения','Размеры'],fields:['Плоскость эскиза','Степень определённости','Привязка'],hint:'Выберите линию или контур для задания размеров и ограничений.',actions:['Линия','Окружность','Размер']},
 'Чертёж':{root:'Чертёж',groups:['Листы','Виды','Аннотации'],fields:['Формат листа','Масштаб вида','Стандарт'],hint:'Выберите лист или вид для изменения оформления.',actions:['Новый лист','Базовый вид','Размер']},
 'Поверхности':{root:'Поверхности',groups:['Поверхностные тела','Кривые','Операции'],fields:['Тип поверхности','Непрозрачность','Видимость'],hint:'Выберите поверхность для просмотра параметров.',actions:['Заплатка','Сшить','Обрезать']},
 'Листовой металл':{root:'Листовой металл',groups:['Развёртки','Сгибы','Эскизы'],fields:['Толщина','Радиус сгиба','Коэффициент K'],hint:'Настройки листового металла представлены как макет.',actions:['Полка','Сгиб','Развёртка']},
 'Сварка':{root:'Сварная конструкция',groups:['Элементы','Сварные швы','Подготовка'],fields:['Тип шва','Катет','Длина'],hint:'Выберите сварной шов для просмотра его параметров.',actions:['Шов','Подготовка','Обозначение']},
 'Трубопроводы':{root:'Трубопровод',groups:['Маршруты','Фитинги','Трубы'],fields:['Диаметр','Маршрут','Спецификация'],hint:'Выберите участок маршрута или фитинг.',actions:['Маршрут','Фитинг','Спецификация']},
 'Анализ':{root:'Исследование',groups:['Нагрузки','Закрепления','Результаты'],fields:['Тип исследования','Нагрузки','Единицы'],hint:'Расчёт не выполняется: показан только интерфейс.',actions:['Нагрузка','Закрепление','Отчёт']},
 'Вид':{root:'Представление',groups:['Камеры','Сечения','Стили'],fields:['Проекция','Масштаб','Видимость'],hint:'Настройте отображение и расположение окон.',actions:['Вписать','Сечение','Рёбра']}
};
function EnvironmentPanel({tab,selectedName,onDemo}:{tab:string;selectedName?:string;onDemo:(name:string)=>void}){
 const d=environmentDetails[tab]||environmentDetails['Модель'];
 return <section className="environment-panel" aria-label={'Параметры среды '+tab}>
 <div className="environment-panel-head"><strong>{tab}</strong><span>Контекстные параметры</span></div>
 <div className="environment-panel-summary">{selectedName?'Выбран: '+selectedName:d.hint}</div>
 <div className="environment-fields">{d.fields.map(f=><div className="environment-field" key={f}><span>{f}</span><span className="environment-placeholder">{selectedName?'—':'Не выбрано'}</span></div>)}</div>
 <div className="environment-panel-head"><strong>Команды среды</strong><span>Демо</span></div>
 <div className="environment-actions">{d.actions.map(a=><button type="button" key={a} onClick={()=>onDemo(a)}>{a}</button>)}</div>
 </section>
}
const tabs=['Модель','Сборка','Эскиз','Чертёж','Поверхности','Листовой металл','Сварка','Трубопроводы','Анализ','Вид'];
const commands:{name:string;icon:React.ReactNode;action:string}[]=[{name:'Выбрать',icon:<CadIcon name="select"/>,action:'select'},{name:'Добавить блок',icon:<CadIcon name="box"/>,action:'box'},{name:'Добавить цилиндр',icon:<CadIcon name="cylinder"/>,action:'cylinder'},{name:'Добавить трубу',icon:<CadIcon name="pipe"/>,action:'pipe'},{name:'Дублировать',icon:<CadIcon name="duplicate"/>,action:'duplicate'},{name:'Скрыть',icon:<CadIcon name="hide"/>,action:'hide'},{name:'Изолировать',icon:<CadIcon name="isolate"/>,action:'isolate'},{name:'Показать всё',icon:<CadIcon name="showall"/>,action:'showall'},{name:'Удалить',icon:<CadIcon name="delete"/>,action:'delete'}];
function readStored(){const raw=localStorage.getItem('bendcore-items');if(!raw)return initial;try{return parseDocument(raw,{id:crypto.randomUUID(),name:'Редуктор.asm'}).items}catch{try{localStorage.setItem('bendcore-items-invalid-backup',raw)}catch{}return initial}}
const directions = (()=>{const a:{name:string;v:[number,number,number]}[]=[];for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){if(!x&&!y&&!z)continue;const names=[x===1?'Справа':x===-1?'Слева':'',y===1?'Сверху':y===-1?'Снизу':'',z===1?'Спереди':z===-1?'Сзади':''].filter(Boolean);a.push({name:names.join(' · '),v:[x,y,z]})}return a})();
function Part({item,selected,onSelect,wire,section,sectionOffset,edges}:{item:Item;selected:boolean;onSelect:(e:ThreeEvent<MouseEvent>)=>void;wire:boolean;section:string;sectionOffset:number;edges:boolean}){if(!item.visible)return null;const normal=section==='XY'?new THREE.Vector3(0,0,-1):section==='XZ'?new THREE.Vector3(0,-1,0):new THREE.Vector3(-1,0,0);const planes=section==='off'?[]:[new THREE.Plane(normal,sectionOffset)];const common={color:selected?'#ffb347':item.color,metalness:.42,roughness:.35,wireframe:wire,clippingPlanes:planes,side:THREE.DoubleSide};const mesh=(geometry:React.ReactNode)=><mesh castShadow receiveShadow onClick={onSelect}>{geometry}<meshStandardMaterial {...common}/>{edges&&!wire&&<lineSegments><edgesGeometry args={[item.kind==='box'?new THREE.BoxGeometry(...item.size):new THREE.CylinderGeometry(item.size[0]/2,item.size[0]/2,item.size[1],32)]}/><lineBasicMaterial color={selected?'#ffdd82':'#243e55'} clippingPlanes={planes}/></lineSegments>}</mesh>;return <group position={item.pos} rotation={prototypeRotationRadians(item.rotation)} onClick={onSelect} userData={{modelGeometry:true,viewportSelectionId:item.id}}>{item.kind==='box'?mesh(<boxGeometry args={item.size}/>):item.kind==='gear'?<group><mesh rotation={[Math.PI/2,0,0]}><cylinderGeometry args={[item.size[0],item.size[0],item.size[1],32]}/><meshStandardMaterial {...common}/></mesh>{Array.from({length:16},(_,i)=><mesh key={i} position={[Math.cos(i*Math.PI/8)*item.size[0],Math.sin(i*Math.PI/8)*item.size[0],0]} rotation={[0,0,i*Math.PI/8]}><boxGeometry args={[.16,.16,item.size[1]]}/><meshStandardMaterial {...common}/></mesh>)}</group>:<group rotation={[Math.PI/2,0,0]}>{item.kind==='pipe'&&item.innerRadius!==undefined?<PipeMesh outerRadius={item.size[0]/2} innerRadius={item.innerRadius} length={item.size[1]} material={common} edgeColor={edges&&!wire?(selected?'#ffdd82':'#243e55'):undefined} onSelect={onSelect}/>:mesh(<cylinderGeometry args={[item.size[0]/2,item.size[0]/2,item.size[1],32]}/>)}</group>}</group>}
function CameraZoom({zoom,enabled}:{zoom:number;enabled:boolean}){const {camera}=useThree();useEffect(()=>{if(enabled&&camera instanceof THREE.OrthographicCamera){camera.zoom=zoom;camera.updateProjectionMatrix()}},[camera,zoom,enabled]);return null}
const viewDefs=[{name:'Спереди',position:[0,0,12] as [number,number,number],up:[0,1,0] as [number,number,number]},{name:'Сверху',position:[0,12,0] as [number,number,number],up:[0,0,-1] as [number,number,number]},{name:'Справа',position:[12,0,0] as [number,number,number],up:[0,1,0] as [number,number,number]},{name:'Изометрия',position:[9,7,10] as [number,number,number],up:[0,1,0] as [number,number,number]}];

// Interactive Three.js navigation cube: six faces, twelve edges and eight corners.
function NavigationCube({onDirection,theme}:{onDirection:(v:[number,number,number])=>void;theme:string}){
 const [rotation,setRotation]=useState<[number,number,number]>([-0.48,0.68,0]);
 const drag=useRef<{x:number;y:number;rot:[number,number,number];moved:boolean}|null>(null);
 const faceLabels=[{v:[1,0,0],label:'R'},{v:[-1,0,0],label:'L'},{v:[0,1,0],label:'T'},{v:[0,-1,0],label:'B'},{v:[0,0,1],label:'F'},{v:[0,0,-1],label:'K'}] as const;
 const points=directions.filter(d=>d.v.filter(Boolean).length>1);
 return <div className={'navcube '+theme} title="Перетащите для вращения куба. Нажмите грань, ребро или угол для выбора вида."
 onPointerDown={e=>{drag.current={x:e.clientX,y:e.clientY,rot:rotation,moved:false};e.currentTarget.setPointerCapture(e.pointerId)}}
 onPointerMove={e=>{const d=drag.current;if(!d)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.abs(dx)+Math.abs(dy)>4)d.moved=true;if(d.moved)setRotation([d.rot[0]+dy*.012,d.rot[1]+dx*.012,0])}}
 onPointerUp={e=>{drag.current=null;e.currentTarget.releasePointerCapture(e.pointerId)}}>
 <Canvas orthographic camera={{position:[0,0,6],zoom:46,near:.1,far:30}} gl={{alpha:true,antialias:true}}>
 <ambientLight intensity={1.8}/><directionalLight position={[3,5,8]} intensity={2}/>
 <group rotation={rotation}>
 <mesh><boxGeometry args={[1.95,1.95,1.95]}/><meshStandardMaterial color={theme==='dark'?'#28425f':'#b8d1e6'} roughness={.65}/></mesh>
 <lineSegments><edgesGeometry args={[new THREE.BoxGeometry(1.96,1.96,1.96)]}/><lineBasicMaterial color="#7da7d2"/></lineSegments>
 {faceLabels.map(f=><group key={f.label} position={f.v.map(x=>x*1.015) as [number,number,number]}>
 <mesh onClick={e=>{e.stopPropagation();if(!drag?.current)onDirection([...f.v] as [number,number,number])}} rotation={f.v[0]!==0?[0,Math.PI/2,0]:f.v[1]!==0?[Math.PI/2,0,0]:[0,0,0]}>
 <planeGeometry args={[1.35,1.35]}/><meshBasicMaterial color="#87b9e5" transparent opacity={.12} side={THREE.DoubleSide}/></mesh>
 </group>)}
 {points.map(d=><mesh key={d.v.join(',')} position={d.v.map(x=>x*.98) as [number,number,number]} onClick={e=>{e.stopPropagation();onDirection(d.v)}}>
 <sphereGeometry args={[d.v.filter(Boolean).length===3?.19:.15,10,10]}/><meshStandardMaterial color={d.v.filter(Boolean).length===3?'#f5b95e':'#9ad6f2'} emissive="#152c46"/></mesh>)}
 </group></Canvas>
 <div className="navcube-face-controls">{faceLabels.map(f=><button key={f.label} title={directions.find(d=>d.v.every((n,i)=>n===f.v[i]))?.name} onClick={()=>onDirection([...f.v] as [number,number,number])}>{f.label}</button>)}</div>
 </div>
}
function SectionPlaneGuide({section,offset}:{section:string;offset:number}){
 if(section==='off')return null;
 const rot: [number,number,number]=section==='XY'?[0,0,0]:section==='XZ'?[Math.PI/2,0,0]:[0,Math.PI/2,0];
 const pos: [number,number,number]=section==='XY'?[0,0,offset]:section==='XZ'?[0,offset,0]:[offset,0,0];
 return <mesh rotation={rot} position={pos} renderOrder={3}><planeGeometry args={[7,7]}/><meshBasicMaterial color="#ffad45" transparent opacity={.085} depthWrite={false} side={THREE.DoubleSide}/><lineSegments><edgesGeometry args={[new THREE.PlaneGeometry(7,7)]}/><lineBasicMaterial color="#ffad45"/></lineSegments></mesh>
}

function CadViewport({cameraKey,occurrenceView,mechanismDrag,instances,facePick,faceHighlights,interference,clearance,items,documentId,documentName,selectedIds,onSelect,onBoxSelect,theme,wire,grid,tab,viewIndex,section,sectionOffset,edges,syncZoom,zoom,setZoom,modelAnnotations,selectedAnnotationId,onSelectAnnotation,exactModel,exactRuntime,exactSelection,onExactSelect}:{cameraKey:number;occurrenceView:Pick<ReturnType<typeof useAssemblyTree>,"hidden"|"selected">;mechanismDrag:React.ContextType<typeof MechanismDragContext>;instances:readonly AssemblyInstance[];facePick:AssemblyViewportFacePick|null;faceHighlights?:readonly AssemblyFaceHighlight[];interference:ReturnType<typeof useAssemblyInterference>['view'];clearance:ReturnType<typeof useAssemblyClearance>['selected'];items:Item[];documentId:string;exactModel:ExactModelState;exactRuntime:ExactSelectionRuntime;exactSelection:ExactSelection|null;onExactSelect:(selection:ExactSelection)=>void;modelAnnotations:ModelAnnotationState;selectedAnnotationId:string|null;onSelectAnnotation:(id:string)=>void;documentName:string;selectedIds:string[];onBoxSelect:(ids:string[],mode:BoxSelectionMode)=>void;onSelect:(id:string,event:{ctrlKey:boolean;metaKey:boolean;shiftKey:boolean})=>void;theme:string;wire:boolean;grid:boolean;tab:string;viewIndex:number;section:string;sectionOffset:number;edges:boolean;syncZoom:boolean;zoom:number;setZoom:(v:number)=>void}){const [reset,setReset]=useState(0);const [preset,setPreset]=useState(viewIndex);const [direction,setDirection]=useState<[number,number,number]|null>(null);const [perspective,setPerspective]=useState(false);
 const [boxSelecting,setBoxSelecting]=useState(false);
 const boxButton=useRef<HTMLButtonElement>(null);
 const hitTest=useRef<((width:number,height:number,drag:BoxDrag)=>string[])|null>(null);
 const closeBoxSelection=()=>{setBoxSelecting(false);boxButton.current?.focus()};
 const [localSection,setLocalSection]=useState<string>(()=>{try{return JSON.parse(localStorage.getItem('bendcore-v12-sections')||'{}')[viewIndex]?.plane ?? 'inherit'}catch{return 'inherit'}});
 const [localOffset,setLocalOffset]=useState<number>(()=>{try{return JSON.parse(localStorage.getItem('bendcore-v12-sections')||'{}')[viewIndex]?.offset ?? 0}catch{return 0}});
 useEffect(()=>{try{const stored=JSON.parse(localStorage.getItem('bendcore-v12-sections')||'{}');stored[viewIndex]={plane:localSection,offset:localOffset};localStorage.setItem('bendcore-v12-sections',JSON.stringify(stored))}catch{}},[viewIndex,localSection,localOffset]);
 const autoFit=!mechanismDrag&&!instances.length;
 const activeSection=localSection==='inherit'?section:localSection;
 const activeOffset=localSection==='inherit'?sectionOffset:localOffset;
 const view=viewDefs[preset];const pos=direction?direction.map(v=>v*12) as [number,number,number]:view.position;const up: [number,number,number]=direction?.[1]!==0?[0,0,-1]:[0,1,0];const cameraUp=direction?up:view.up;return <section className="center cad-view-section"><div className="viewport-header"><span className="filetab">{direction?directions.find(d=>d.v.every((v,i)=>v===direction[i]))?.name:view.name} · {documentName}</span><div className="viewbuttons"><label className="viewport-section-control" title="Независимое сечение этого окна">Сечение <select aria-label={'Сечение окна '+viewIndex} value={localSection} onChange={e=>setLocalSection(e.target.value)}><option value="inherit">Общее</option><option value="off">Выкл.</option><option value="XY">XY</option><option value="XZ">XZ</option><option value="YZ">YZ</option></select></label>{localSection!=='inherit'&&localSection!=='off'&&<label className="viewport-section-control" title="Смещение плоскости"><input aria-label={'Смещение окна '+viewIndex} type="range" min="-3" max="3" step=".1" value={localOffset} onChange={e=>setLocalOffset(Number(e.target.value))}/><span>{localOffset.toFixed(1)}</span></label>}<button ref={boxButton} aria-label="Рамочное выделение" aria-pressed={boxSelecting} title="Рамочное выделение: слева направо — целиком, справа налево — с пересечением. Shift добавляет, Ctrl переключает." disabled={!!facePick} onClick={()=>setBoxSelecting(value=>!value)}><Square size={16}/></button><button title="Вписать модель" onClick={()=>setReset(x=>x+1)}><Focus size={16}/></button><button title="Перспективная / ортографическая камера" onClick={()=>setPerspective(v=>!v)}>{perspective?'P':'O'}</button></div></div><div className="viewport" data-mechanism-active={mechanismDrag?true:undefined} style={mechanismDrag?{touchAction:"none"}:undefined}><Canvas key={preset+'-'+reset+'-'+cameraKey+'-'+perspective+'-'+pos.join()} gl={{localClippingEnabled:true}} orthographic={!perspective} camera={{position:pos,up:cameraUp,zoom:65,near:.1,far:1000,fov:45}}><color attach="background" args={[theme==='dark'?'#172334':'#dce8f3']}/><ambientLight intensity={1.4}/><directionalLight position={[5,9,6]} intensity={2.2}/>{grid&&<Grid position={[0,-1.15,0]} infiniteGrid cellSize={.5} sectionSize={2} fadeDistance={25} sectionColor="#54718b" cellColor="#35475d"/>}<SectionPlaneGuide section={activeSection} offset={activeOffset}/><Bounds fit={autoFit} clip={autoFit} observe={autoFit} margin={1.5}><group visible={!interference.interferenceIsolated}>{items.map(x=><Part key={x.id} item={x} selected={selectedIds.includes(x.id)} wire={wire} section={activeSection} sectionOffset={activeOffset} edges={edges} onSelect={e=>{e.stopPropagation();onSelect(x.id,e)}}/>)}</group><ViewportBoxHitTest hitTest={hitTest} section={activeSection} offset={activeOffset}/><MechanismDragContext.Provider value={mechanismDrag}><ExactModelLayer occurrenceView={occurrenceView} {...interference} clearance={clearance} instances={instances} facePick={facePick} faceHighlights={faceHighlights} runtime={exactRuntime} renderScope={String(viewIndex)} state={exactModel} selected={exactSelection} onSelect={onExactSelect} section={activeSection} sectionOffset={activeOffset} wire={wire} edges={edges}/></MechanismDragContext.Provider></Bounds>{!interference.interferenceIsolated&&<ModelAnnotationLayer state={modelAnnotations} items={items} selectedId={selectedAnnotationId} onSelect={onSelectAnnotation} section={activeSection} sectionOffset={activeOffset}/>}<OrbitControls enabled={!mechanismDrag} makeDefault enableDamping screenSpacePanning onEnd={e=>{if(syncZoom&&!perspective&&!interference.interferenceZoom){const c=(e?.target as {object?: THREE.Camera} | undefined)?.object;if(c instanceof THREE.OrthographicCamera)setZoom(c.zoom)}}}/><CameraZoom zoom={zoom} enabled={syncZoom&&!perspective}/><GizmoHelper alignment="bottom-right" margin={[50,45]}><GizmoViewport axisColors={['#e65c5c','#4bbd74','#5598f7']} labelColor="white"/></GizmoHelper></Canvas>{boxSelecting&&!facePick&&<ViewportBoxSelection hitTest={hitTest} onSelect={onBoxSelect} onClose={closeBoxSelection}/>}<div className="viewcube" aria-label="Трёхмерный ViewCube"><NavigationCube theme={theme} onDirection={v=>setDirection(v)}/><button className="cube-home" onClick={()=>{setDirection(null);setPreset(3);setReset(x=>x+1)}}>⌂ Изометрия</button></div><div className="view-chip">{perspective?'Перспектива':'Ортографическая'} · {tab}{activeSection!=='off'?' · Сечение '+activeSection:''}{edges?' · Рёбра':''}</div></div></section>}
type UiSettings={viewLayout:'one'|'two'|'four';section:'off'|'XY'|'XZ'|'YZ';sectionOffset:number;edges:boolean;syncZoom:boolean;sharedZoom:number;tab:string;left:boolean;right:boolean;bottom:boolean};
const UI_KEY='bendcore-ui-v25';
const UI_DEFAULTS:UiSettings={viewLayout:'four',section:'off',sectionOffset:0,edges:true,syncZoom:false,sharedZoom:65,tab:'Сборка',left:true,right:true,bottom:false};
function loadUiSettings():UiSettings{
 try{const raw=JSON.parse(localStorage.getItem(UI_KEY)||'null');if(!raw||typeof raw!=='object'||Array.isArray(raw))return {...UI_DEFAULTS};
 const d={...UI_DEFAULTS};
 if(['one','two','four'].includes(raw.viewLayout))d.viewLayout=raw.viewLayout;
 if(['off','XY','XZ','YZ'].includes(raw.section))d.section=raw.section;
 if(typeof raw.sectionOffset==='number'&&Number.isFinite(raw.sectionOffset))d.sectionOffset=Math.max(-3,Math.min(3,raw.sectionOffset));
 if(typeof raw.sharedZoom==='number'&&Number.isFinite(raw.sharedZoom))d.sharedZoom=Math.max(10,Math.min(250,raw.sharedZoom));
 for(const k of ['edges','syncZoom','left','right','bottom'] as const)if(typeof raw[k]==='boolean')d[k]=raw[k];
 if(typeof raw.tab==='string'&&['Модель','Сборка','Эскиз','Чертёж','Поверхности','Листовой металл','Сварка','Трубопроводы','Анализ','Вид'].includes(raw.tab))d.tab=raw.tab;
 return d;
 }catch{return {...UI_DEFAULTS}}
}
function App(){
 const [persistence,setPersistence]=useState<WorkspacePersistence|null>(null);
 useEffect(()=>{
  let mounted=true;
  void openWorkspacePersistence().then(store=>{if(mounted)setPersistence(store);});
  return ()=>{mounted=false;};
 },[]);
 return persistence?<WorkspaceEditor persistence={persistence}/>:<div className="app">
  <p className="recovery-banner" role="status">Восстановление вкладок…</p>
 </div>;
}
function WorkspaceEditor({persistence}:{persistence:WorkspacePersistence}){
 const documents=useEditorDocuments(readStored,persistence);
 if(documents.recoveryPending)return <div className="app">
   <p className="recovery-banner" role="status">Проверка геометрии восстановленных документов…</p>
 </div>;
 return <Editor documents={documents}/>;
}
function Editor({documents}:{documents:ReturnType<typeof useEditorDocuments>}){const [savedUi]=useState(loadUiSettings);const [tab,setTab]=useState(savedUi.tab);
 const [drawingTab]=useState(()=>drawingIntent(loadDrawingWorkspace));
 useEffect(()=>drawingTab.cancel,[drawingTab,tab,documents.activeId]);
 const [viewLayout,setViewLayout]=useState<'one'|'two'|'four'>(savedUi.viewLayout);const [maxView,setMaxView]=useState<number|null>(null);const [section,setSection]=useState(savedUi.section);const [sectionOffset,setSectionOffset]=useState(savedUi.sectionOffset);const [edges,setEdges]=useState(savedUi.edges);const [syncZoom,setSyncZoom]=useState(savedUi.syncZoom);const [sharedZoom,setSharedZoom]=useState(savedUi.sharedZoom);const [dockPanelRequest,setDockPanelRequest]=useState(0);
 const assemblyInstances=documents.assemblyInstances??EMPTY_INSTANCES;
 const assemblyMates=documents.assemblyFixedMates??EMPTY_MATES;
 const assemblyGroups=documents.assemblyGroups??EMPTY_GROUPS;
 const assemblyBom=useMemo(()=>buildAssemblyBom(assemblyInstances,assemblyGroups,documents.exactModel.bodies),[assemblyInstances,assemblyGroups,documents.exactModel.bodies]);
 const [mateDialogDocument,setMateDialogDocument]=useState<string|null>(null);
 const [facePick,setFacePick]=useState<AssemblyViewportFacePick|null>(null);
 const [faceHighlights,setFaceHighlights]=useState<readonly AssemblyFaceHighlight[]>([]);
 const mateCandidates=useMemo(()=>fixedMateCandidates(assemblyInstances,new Set(documents.exactModel.bodies.map(body=>body.id)),assemblyMates),[assemblyInstances,documents.exactModel.bodies,assemblyMates]);
 // Editing can still use the viewport when no free pair remains for creation.
 const [editFacePick,setEditFacePick]=useState<AssemblyViewportFacePick|null>(null);
 const [editFaceHighlights,setEditFaceHighlights]=useState<readonly AssemblyFaceHighlight[]>([]);
 const hasFixedMatePair=mateCandidates.size>0&&!editFacePick;
 const creatingMate=mateDialogDocument===documents.activeId&&hasFixedMatePair;
 const viewportPick=creatingMate?facePick:editFacePick;
 const viewportHighlights=creatingMate?faceHighlights:editFaceHighlights;
 useLayoutEffect(()=>{setEditFacePick(null);setEditFaceHighlights([]);},[documents.activeId]);
 useEffect(()=>{setMateDialogDocument(null);setFacePick(null);},[documents.activeId]);
 useEffect(()=>{if(tab!=='Сборка'&&facePick)setMateDialogDocument(null);},[tab,facePick]);
 const assemblyHierarchy=useMemo(()=>resolveAssemblyHierarchy(assemblyInstances,assemblyGroups,assemblyMates),[assemblyInstances,assemblyGroups,assemblyMates]);
 const assemblyViewSource=useMemo(()=>({
  documentId:documents.activeId,instances:assemblyInstances,bodies:documents.exactModel.bodies,world:assemblyHierarchy.world,
 }),[documents.activeId,assemblyInstances,documents.exactModel.bodies,assemblyHierarchy.world]);
 const panelActions=usePanelActions();
 const [surfacePicker,setSurfacePicker]=useState(false);
 const drawingSerial=useRef(0);
 const [drawingRequests,setDrawingRequests]=useState<{documentId:string;action:DrawingAction;id:number}[]>([]);
 const drawingRequest=drawingRequests[0];
 useEffect(()=>{setDrawingRequests(current=>current.length&&current[0].documentId!==documents.activeId?[]:current);},[documents.activeId]);
 const canProject=useMemo(()=>{
  const bodies=new Set(assemblyViewSource.bodies.map(body=>body.id));
  return assemblyInstances.some(instance=>bodies.has(instance.sourceBodyId));
 },[assemblyViewSource,assemblyInstances]);
 const exactRuntime=useMemo(()=>new ExactSelectionRuntime(documents.activeId,request=>kernelClient.execute(request)),[documents.activeId]);
 const motion=useMechanism(documents.document,tab==='Сборка'&&!creatingMate&&!viewportPick,documents.applyMechanism,exactRuntime);
 const exactVersion=useSyncExternalStore(exactRuntime.subscribe,exactRuntime.getSnapshot,exactRuntime.getSnapshot);
 const pattern=useAssemblyPattern(documents.document,tab==='Сборка',
  !!motion.drag||creatingMate||!!viewportPick,documents.setAssemblyInstances,exactRuntime,exactVersion);
 const interference=useAssemblyInterference(documents.document,tab==='Сборка',
  !!motion.drag||creatingMate||!!viewportPick||!!pattern.dialog,exactRuntime);
 const clearance=useAssemblyClearance(documents.document,tab==='Сборка',
  !!motion.drag||creatingMate||!!viewportPick||!!pattern.dialog||!!interference.dialog,assemblyHierarchy.world,exactRuntime);
 const workspaceActions:WorkspaceActions={
  sectionActive:section!=='off',
  reason:id=>workspaceReason(id,panelActions.enabled,canProject,pattern.reason),
  execute(id){
   if(workspaceReason(id,panelActions.enabled,canProject,pattern.reason))return;
   if(id==='pattern'){setTab('Сборка');pattern.open();return;}
   if(id==='section'){setSection(current=>current==='off'?'XY':'off');return;}
   if(id==='surface'){setSurfacePicker(true);return;}
   if(id==='draft'||id==='sheet'||id==='weld'){
    const request={id:++drawingSerial.current,documentId:documents.activeId,action:id as DrawingAction};
    setDrawingRequests(current=>current[0]?.documentId===request.documentId?[...current,request]:[request]);
    setTab('Чертёж');
    return;
   }
   panelActions.invoke(id);
  }
 };

 // Drawing sources and document operations continue to use the committed hierarchy.
 const displayedHierarchy=useMemo(()=>motion.mates?
  resolveAssemblyHierarchy(assemblyInstances,assemblyGroups,motion.mates):assemblyHierarchy,
  [assemblyInstances,assemblyGroups,assemblyHierarchy,motion.mates]);
 const solvedAssemblyInstances=useMemo(()=>{
  const followers=new Set(assemblyMates.map(mate=>mate.followerId));
  return assemblyInstances.map(instance=>instance.parentId!==undefined||followers.has(instance.id)?
   {...instance,...materializeAssemblyPlacement(instance.id,displayedHierarchy.world.get(instance.id)!)}:instance);
 },[assemblyInstances,displayedHierarchy,assemblyMates]);
 const viewportInstances=useMemo(()=>pattern.copies?[...solvedAssemblyInstances,...pattern.copies]:solvedAssemblyInstances,
  [solvedAssemblyInstances,pattern.copies]);
 const {items,selection,setSelection,history,future}=documents;const [storedExactSelection,setExactSelection]=useState<ExactSelection|null>(null);
 useLayoutEffect(()=>{exactRuntime.commit(documents.exactModel)},[exactRuntime,documents.exactModel]);
 useEffect(()=>()=>exactRuntime.dispose(),[exactRuntime]);
 useEffect(()=>kernelClient.subscribeReset(message=>exactRuntime.invalidateInspections(message)),[exactRuntime]);
 const exactSelection=exactRuntime.reconcile(storedExactSelection,documents.exactModel);
 const [selectedAnnotationId,setSelectedAnnotationId]=useState<string|null>(null);const [annotationCreateRequest,setAnnotationCreateRequest]=useState(0);const [revolutionRequest,setRevolutionRequest]=useState<{documentId:string;id:number}|null>(null);const [fusionRequest,setFusionRequest]=useState<{documentId:string;id:number}|null>(null);const [bodyBooleanRequest,setBodyBooleanRequest]=useState<{documentId:string;id:number;operation:'common'|'cut'}|null>(null);const revolutionRequestSerial=useRef(0),fusionRequestSerial=useRef(0),bodyBooleanRequestSerial=useRef(0);useEffect(()=>{setExactSelection(null);setSelectedAnnotationId(null);setAnnotationCreateRequest(0);setRevolutionRequest(null);setFusionRequest(null);setBodyBooleanRequest(null)},[documents.activeId]);const exactContext=useRef(exactRuntime),pendingExactBodyId=useRef<{documentId:string;sessionId:string;bodyId:string}|null>(null);
 useLayoutEffect(()=>{exactContext.current=exactRuntime},[exactRuntime]);
 const acceptExactSelection=(candidate:ExactSelection|null)=>{pendingExactBodyId.current=null;const runtime=exactContext.current;if(!candidate){setExactSelection(null);return}const valid=runtime.validate(candidate);if(valid)setExactSelection(valid)};
 const selectExactBody=(documentId:string,bodyId:string)=>{const runtime=exactContext.current;if(runtime.documentId!==documentId)return;const selection=runtime.captureBody(bodyId);if(selection){pendingExactBodyId.current=null;setExactSelection(selection)}else pendingExactBodyId.current={documentId,sessionId:runtime.session.sessionId,bodyId}};
 useEffect(()=>{const pending=pendingExactBodyId.current;pendingExactBodyId.current=null;
  if(pending?.documentId===exactRuntime.documentId&&pending.sessionId===exactRuntime.session.sessionId){const selected=exactRuntime.captureBody(pending.bodyId);if(selected){setExactSelection(selected);return}}
  setExactSelection(current=>exactRuntime.reconcile(current,documents.exactModel));
 },[exactRuntime,documents.exactModel]);
 // Mesh publications may arrive before React commits a queued model update.
 // They reconcile faces, but must not consume a pending new-body request.
 useEffect(()=>{setExactSelection(current=>exactRuntime.reconcile(current,documents.exactModel))},[exactRuntime,documents.exactModel,exactVersion]);
 const [filter,setFilter]=useState('');
 const occurrenceTree=useAssemblyTree(documents.activeId,documents.tabs,tab==='Сборка',assemblyInstances,assemblyGroups,filter,documents.exactModel.bodies);
 const componentCount=items.length+occurrenceTree.total;
 const visibleCount=items.filter(item=>item.visible).length+occurrenceTree.visible;
 function selectOccurrence(id:string){
  acceptExactSelection(null);
  setSelectedAnnotationId(null);
  setSelection({selectedIds:[],anchorId:null});
  occurrenceTree.select(id);
 }
 const selected=selection.selectedIds.at(-1)||null;
 const setSelected=(id:string|null)=>{occurrenceTree.select(undefined);setSelection(id?{selectedIds:[id],anchorId:id}:{selectedIds:[],anchorId:null})};
 const selectWithModifiers=(id:string,event:{ctrlKey:boolean;metaKey:boolean;shiftKey:boolean},orderedIds=[...new Set(items.map(i=>i.group))].flatMap(group=>items.filter(i=>i.group===group).map(i=>i.id)))=>{occurrenceTree.select(undefined);setExactSelection(null);setSelectedAnnotationId(null);setSelection(state=>selectItem(state,id,orderedIds,selectionMode(event)))};
 useEffect(()=>{setSelection(state=>pruneSelection(state,items.map(x=>x.id)))},[items]);const [theme,setTheme]=useState(localStorage.getItem('bendcore-theme')||'dark');const [left,setLeft]=useState(savedUi.left),[right,setRight]=useState(savedUi.right),[bottom,setBottom]=useState(savedUi.bottom);const [dock,setDock]=useState<Record<string,'left'|'right'|'float'>>(()=>{try{return {...{tree:'left',properties:'right'},...JSON.parse(localStorage.getItem('bendcore-dock-v1')||'{}')}}catch{return {tree:'left',properties:'right'}}});const [floatPos,setFloatPos]=useState<Record<string,{x:number;y:number}>>({tree:{x:90,y:240},properties:{x:480,y:240}});const [paneWidth,setPaneWidth]=useState<Record<string,number>>({tree:265,properties:300});const dragDock=useRef<{id:string;startX:number;startY:number;x:number;y:number}|null>(null);useEffect(()=>{localStorage.setItem('bendcore-dock-v1',JSON.stringify(dock))},[dock]);const dockTo=(id:string,side:'left'|'right'|'float')=>{setDock(d=>({...d,[id]:side}));log('Панель '+id+': '+side)};const dragStart=(e:React.PointerEvent,id:string)=>{if((e.target as HTMLElement).closest('button'))return;const el=e.currentTarget as HTMLElement;el.setPointerCapture(e.pointerId);const old=floatPos[id]||{x:90,y:240};dragDock.current={id,startX:e.clientX,startY:e.clientY,x:old.x,y:old.y}};const dragMove=(e:React.PointerEvent)=>{const d=dragDock.current;if(!d)return;const dx=e.clientX-d.startX,dy=e.clientY-d.startY;if(dock[d.id]!=='float'&&Math.abs(dx)+Math.abs(dy)>18){setDock(v=>({...v,[d.id]:'float'}));d.x=e.clientX-120;d.y=e.clientY-18;d.startX=e.clientX;d.startY=e.clientY;}else if(dock[d.id]==='float'){setFloatPos(v=>({...v,[d.id]:{x:Math.max(0,d.x+dx),y:Math.max(0,d.y+dy)}}))}};const dragEnd=(e:React.PointerEvent)=>{const d=dragDock.current;if(!d)return;dragDock.current=null;if(e.clientX<90)dockTo(d.id,'left');else if(e.clientX>window.innerWidth-90)dockTo(d.id,'right');};const panelStyle=(id:string):React.CSSProperties=>dock[id]==='float'?{position:'fixed',left:floatPos[id]?.x,top:floatPos[id]?.y,width:paneWidth[id],height:Math.min(510,window.innerHeight-100),zIndex:150,boxShadow:'0 14px 42px #0007'}:{width:paneWidth[id],flex:'0 0 auto'};const panelHead=(id:string,title:string,Icon:typeof Layers,close:()=>void)=><div className="pane-title dock-handle" onPointerDown={e=>dragStart(e,id)} onPointerMove={dragMove} onPointerUp={dragEnd}><Icon size={16}/><span className="dock-caption">{title}</span><div className="dock-actions"><button title="Закрепить слева" onClick={()=>dockTo(id,'left')}>◧</button><button title="Открепить" onClick={()=>dockTo(id,'float')}>▣</button><button title="Закрепить справа" onClick={()=>dockTo(id,'right')}>◨</button><button title="Скрыть" onClick={close}>×</button></div></div>;const [shortcutHelp,setShortcutHelp]=useState(false);
 const [shortcutEditor,setShortcutEditor]=useState(false);
 const [primitive,setPrimitive]=useState<CommandKind|null>(null);
 const [primitiveEdit,setPrimitiveEdit]=useState<{documentId:string;item:PrimitiveEditTarget}>();
 useEffect(()=>setPrimitiveEdit(undefined),[documents.activeId]);
 const primitiveEditIsStale=!!primitiveEdit&&(primitiveEdit.documentId!==documents.activeId||
  items.find(item=>item.id===primitiveEdit.item.id)!==primitiveEdit.item);
 const [componentSetDraft,setComponentSetDraft]=useState<{
  action:'delete'|'duplicate';
  documentId:string;
  snapshot:readonly Item[];
  targetIds:readonly string[];
 }|null>(null);
 const componentSetDraftValid=componentSetDraft?.documentId===documents.activeId&&componentSetDraft.snapshot===items;
 useEffect(()=>{setComponentSetDraft(null)},[documents.activeId]);

 const [closingDocument,setClosingDocument]=useState<string|null>(null);
 const [documentError,setDocumentError]=useState<string|null>(null);
 const requestCloseDocument=(id:string)=>{if(documents.tabs.find(t=>t.id===id)?.dirty)setClosingDocument(id);else documents.close(id)};
 const confirmPrimitive=(draft:CommandDraft)=>{const n=items.length+1;const it:Item={id:crypto.randomUUID(),name:(draft.kind==='box'?'Блок':draft.kind==='pipe'?'Труба':'Цилиндр')+' '+n,kind:draft.kind,...draftToDimensions(draft),pos:[(n%5)-2,1.8,1.8],color:draft.kind==='pipe'?'#c47a46':'#4b98c8',visible:true,group:'Новые компоненты'};change([...items,it],'Добавлен '+it.name);setSelected(it.id);setPrimitive(null)};
 useEffect(()=>{try{localStorage.setItem(UI_KEY,JSON.stringify({viewLayout,section,sectionOffset,edges,syncZoom,sharedZoom,tab,left,right,bottom} satisfies UiSettings))}catch{}},[viewLayout,section,sectionOffset,edges,syncZoom,sharedZoom,tab,left,right,bottom]);

 const [shortcuts,setShortcuts]=useState<Record<string,string>>(()=>{try{const raw=JSON.parse(localStorage.getItem('bendcore-shortcuts-v21')||'{}');return raw&&typeof raw==='object'&&!Array.isArray(raw)?Object.fromEntries(Object.entries(raw).filter(([,v])=>typeof v==='string'&&v.length<=64)) as Record<string,string>:{} }catch{return {}}});
 useEffect(()=>{try{localStorage.setItem('bendcore-shortcuts-v21',JSON.stringify(shortcuts))}catch{}},[shortcuts]);
 const defaultShortcut=(id:string)=>commandCatalog[id as keyof typeof commandCatalog]?.shortcut||'';
 const shortcutFor=(id:string)=>shortcuts[id]??defaultShortcut(id);
 const normalizeKey=(e:KeyboardEvent|React.KeyboardEvent)=>[e.ctrlKey||e.metaKey?'Ctrl':'',e.altKey?'Alt':'',e.shiftKey?'Shift':'',e.key.length===1?e.key.toUpperCase():e.key].filter(Boolean).join('+');
const propertiesRef=useRef<HTMLDivElement>(null);const propertiesReturnFocus=useRef<HTMLElement|null>(null);const commandSearchRef=useRef<HTMLInputElement>(null);const treeRef=useRef<HTMLDivElement>(null);const menuRef=useRef<HTMLDivElement>(null);const menuReturnFocus=useRef<HTMLElement|null>(null);const [commandQuery,setCommandQuery]=useState(''),[menu,setMenu]=useState<{x:number;y:number;id:string;kind?:'component'|'viewport'|'tree'|'panel'}|null>(null);const [snap,setSnap]=useState(false),[statusUnits,setStatusUnits]=useState<'мм'|'дюйм'>('мм'),[wire,setWire]=useState(false),[grid,setGrid]=useState(true),[cameraKey,setCameraKey]=useState(0);const [logs,setLogs]=useState<string[]>(['Документ '+documents.document.name+' открыт','Демонстрационная геометрия загружена']);const file=useRef<HTMLInputElement>(null);const current=items.find(x=>x.id===selected);useEffect(()=>{if(menu){menuReturnFocus.current=document.activeElement as HTMLElement;requestAnimationFrame(()=>menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus())}},[menu]);useEffect(()=>{try{localStorage.setItem('bendcore-items',JSON.stringify(items))}catch{}},[items]);useEffect(()=>{localStorage.setItem('bendcore-theme',theme)},[theme]);const log=(s:string)=>setLogs(a=>[s,...a].slice(0,80));const change=(next:Item[],label:string)=>{try{next=validateItems(next);documents.changeScene(next,label)}catch{const message='Изменение не применено: проверьте имя, конечные координаты, положительные размеры компонента и опоры заметок.';setDocumentError(message);log(message);return false}setDocumentError(null);log(label);return true};const patch=(id:string,fields:Partial<Item>)=>change(items.map(x=>x.id===id?{...x,...fields}:x),'Изменён компонент '+(items.find(x=>x.id===id)?.name||id));const action=(a:string,id=selected)=>{setMenu(null);if(a==='showall'){if(tab==='Сборка')occurrenceTree.showAll();if(items.some(x=>!x.visible))change(items.map(x=>({...x,visible:true})),'Показаны все компоненты');return}if(a==='box'||a==='cylinder'||a==='pipe'){setPrimitive(a);return}if(!id){log('Сначала выберите компонент');return}const targets=new Set(selection.selectedIds.includes(id)?selection.selectedIds:[id]);if(a==='hide')change(items.map(x=>targets.has(x.id)?{...x,visible:false}:x),'Скрыты выбранные компоненты');if(a==='isolate')change(items.map(x=>({...x,visible:targets.has(x.id)})),'Изолированы выбранные компоненты');if(a==='delete'||a==='duplicate'){
 const targetIds=items.filter(item=>targets.has(item.id)).map(item=>item.id);
 if(targetIds.length)setComponentSetDraft({action:a,documentId:documents.activeId,snapshot:items,targetIds});
}};
const confirmComponentSet=()=>{
 if(!componentSetDraft||!componentSetDraftValid)return;
 const targets=new Set(componentSetDraft.targetIds);
 setComponentSetDraft(null);
 if(componentSetDraft.action==='delete'){
  if(change(items.filter(item=>!targets.has(item.id)),'Удалены выбранные компоненты')){
   setSelection(current=>current===selection?{selectedIds:[],anchorId:null}:current);
  }
  return;
 }
 const copies=items.filter(item=>targets.has(item.id)).map((source):Item=>({
  ...source,
  id:crypto.randomUUID(),
  name:source.name+' (копия)',
  size:[...source.size],
  pos:[source.pos[0]+.5,source.pos[1]+.5,source.pos[2]+.5],
 }));
 if(change([...items,...copies],'Дублированы выбранные компоненты')){
  setSelection(current=>current===selection?{selectedIds:copies.map(item=>item.id),anchorId:copies[0].id}:current);
 }
};
const runCommand=(id:string,target:string|null=selected)=>{if(!commandEnabled(id,{selected:!!target,itemCount:componentCount,historyCount:history.length,futureCount:future.length,hasClosedSketch:documents.sketchModel.sketches.some(s=>s.closed),eligibleExactBodyCount:documents.exactModel.bodies.length,hasFixedMatePair}))return;
 if(id==='mate'){setTab('Сборка');setMateDialogDocument(documents.activeId);return}
 if(id==='sketch-common'||id==='sketch-subtract'){if(tab==='Чертёж')setTab('Модель');setBodyBooleanRequest({documentId:documents.activeId,id:++bodyBooleanRequestSerial.current,operation:id==='sketch-common'?'common':'cut'});requestAnimationFrame(()=>document.querySelector<HTMLElement>('[aria-label="Эскизы и выдавливания"]')?.scrollIntoView({block:'nearest'}));return}if(id==='sketch-fuse'){if(tab==='Чертёж')setTab('Модель');setFusionRequest({documentId:documents.activeId,id:++fusionRequestSerial.current});requestAnimationFrame(()=>document.querySelector<HTMLElement>('[aria-label="Эскизы и выдавливания"]')?.scrollIntoView({block:'nearest'}));return}if(id==='sketch-revolve'){if(tab==='Чертёж')setTab('Модель');setRevolutionRequest({documentId:documents.activeId,id:++revolutionRequestSerial.current});requestAnimationFrame(()=>document.querySelector<HTMLElement>('[aria-label="Эскизы и выдавливания"]')?.scrollIntoView({block:'nearest'}));return}if(id==='sketch-model'){if(tab==='Чертёж')setTab('Эскиз');requestAnimationFrame(()=>{const panel=document.querySelector<HTMLElement>('[aria-label="Эскизы и выдавливания"]');panel?.scrollIntoView({block:'nearest'});panel?.querySelector<HTMLButtonElement>('button')?.focus()});return}if(id==='exact-model'){if(tab==='Чертёж')setTab('Модель');requestAnimationFrame(()=>{const panel=document.querySelector<HTMLElement>('[aria-label="Точная геометрия"]');panel?.scrollIntoView({block:'nearest'});panel?.querySelector<HTMLButtonElement>('button')?.focus()});return}if(id==='model-note'){if(tab==='Чертёж')setTab('Модель');setAnnotationCreateRequest(v=>v+1);return}if(id==='fit'){setCameraKey(v=>v+1);return}if(id==='grid'){setGrid(v=>!v);return}if(id==='wire'){setWire(v=>!v);return}if(id==='clear'){setSelected(null);return}
 if(id==='undo'){undo();return}if(id==='redo'){redo();return}action(id,target)};const undo=()=>{if(tab==='Чертёж'){documents.drawingUndo();return}if(!history.length)return;documents.modelUndo();setExactSelection(null);setSelectedAnnotationId(null);log('Отмена')};const redo=()=>{if(tab==='Чертёж'){documents.drawingRedo();return}if(!future.length)return;documents.modelRedo();setExactSelection(null);setSelectedAnnotationId(null);log('Повтор')};const exportFile=()=>{try{const snapshot=documents.exportDocument();const blob=new Blob([snapshot.json],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=documents.document.name.replace(/\.asm$/i,'')+'.bendcore.json';
 // Keep the link and its Blob URL alive while the browser starts the download.
 a.hidden=true;document.body.append(a);
 try{a.click();}finally{setTimeout(()=>{a.remove();URL.revokeObjectURL(url);},1000);}
 documents.markSaved(snapshot);log('Сохранён JSON')}catch{log('Ошибка сохранения документа')}};
 const importFile=async(e:React.ChangeEvent<HTMLInputElement>)=>{const input=e.currentTarget;const f=input.files?.[0];if(!f)return;setDocumentError(null);try{const document=parseDocument(await f.text(),{id:crypto.randomUUID(),name:f.name});await verifyParametricBodies(document.exactModel,request=>kernelClient.execute(request));document.exactModel=await rebuildSketchBodies(document.sketchModel,document.exactModel);await verifyImportedPlanarMates(document,inspectAssemblyPlanarFaces);for(const body of document.exactModel.bodies)await kernelClient.execute({op:body.surface?'inspect-surface':'inspect',brep:body.brep});documents.open(document);log('Открыт '+f.name)}catch(error){const message='Ошибка открытия JSON: '+(error instanceof Error?error.message:'неизвестный формат');setDocumentError(message);log(message)}input.value=''};useEffect(()=>{const handler=(e:KeyboardEvent)=>{if(document.querySelector('dialog[open]'))return;if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='p'){e.preventDefault();commandSearchRef.current?.focus();commandSearchRef.current?.select();return}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();commandSearchRef.current?.focus();commandSearchRef.current?.select();return}if(e.altKey&&!e.ctrlKey&&!e.metaKey&&e.key.toLowerCase()==='r'){e.preventDefault();const first=document.querySelector<HTMLElement>('.context-ribbon-strip button:not(:disabled),.cad-quick-access button:not(:disabled)');first?.focus();return}
if((e.key==='F4'||(e.altKey&&e.key.toLowerCase()==='p'))&&!e.ctrlKey&&!e.metaKey){
 e.preventDefault();propertiesReturnFocus.current=document.activeElement as HTMLElement;
 propertiesRef.current?.querySelector<HTMLElement>('input:not(:disabled),select:not(:disabled),button:not(:disabled)')?.focus();return;
}
const propertyHost=(e.target as HTMLElement)?.closest?.('[data-property-editor]');
if(propertyHost&&e.altKey&&['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
 const controls=Array.from(propertyHost.querySelectorAll<HTMLElement>('input:not(:disabled),select:not(:disabled),button:not(:disabled)')).filter(el=>el.getClientRects().length>0);
 if(controls.length){e.preventDefault();const idx=controls.indexOf(document.activeElement as HTMLElement);const next=e.key==='Home'?0:e.key==='End'?controls.length-1:e.key==='ArrowDown'?(idx+1)%controls.length:(idx-1+controls.length)%controls.length;controls[next]?.focus();return}
}
const ribbonHost=(e.target as HTMLElement)?.closest?.('.context-ribbon-strip,.cad-quick-access,.ribbon');
if(ribbonHost&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
 const controls=Array.from(ribbonHost.querySelectorAll<HTMLElement>('button:not(:disabled),[role="tab"]:not([aria-disabled="true"])')).filter(el=>el.getClientRects().length>0);
 if(controls.length){e.preventDefault();const current=controls.indexOf(document.activeElement as HTMLElement);const next=e.key==='Home'?0:e.key==='End'?controls.length-1:e.key==='ArrowRight'?(current+1)%controls.length:(current-1+controls.length)%controls.length;controls[next]?.focus();return}
}
if(e.key==='Escape'&&propertyHost){propertiesReturnFocus.current?.focus();propertiesReturnFocus.current=null;return}
if(e.key==='Escape'){occurrenceTree.select(undefined);setMenu(null);setShortcutHelp(false);setShortcutEditor(false);setCommandQuery('');commandSearchRef.current?.blur();return}if(e.key==='?'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!(e.target instanceof HTMLInputElement)&&!(e.target instanceof HTMLTextAreaElement)){e.preventDefault();setShortcutHelp(v=>!v);return}if(e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement||e.target instanceof HTMLSelectElement)return;if(e.altKey&&!e.ctrlKey&&!e.metaKey&&['1','2','3','4'].includes(e.key)){e.preventDefault();setTab(['Модель','Сборка','Эскиз','Чертёж'][Number(e.key)-1]);return}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo();return}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo();return}if(e.key==='Delete'&&exactSelection&&tab!=='Чертёж'){e.preventDefault();documents.setExactModel(removeExactBodies(documents.exactModel,[exactSelection.reference.bodyId]));setExactSelection(null);return}if(e.key==='Delete'&&selectedAnnotationId&&tab!=='Чертёж'){e.preventDefault();documents.setModelAnnotations(removeModelAnnotations(documents.modelAnnotations,[selectedAnnotationId]));setSelectedAnnotationId(null);return}const pressed=normalizeKey(e);const custom=Object.keys(commandCatalog).find(id=>shortcutFor(id).toUpperCase()===pressed.toUpperCase());if(custom){e.preventDefault();runCommand(custom)}if(e.key==='Escape')setMenu(null)};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler)});
 return <div className={'app '+theme} onClick={()=>menu&&setMenu(null)} onContextMenu={e=>{const el=e.target as HTMLElement;if(el.closest('.context,.tree-item,input,select,textarea'))return;const viewport=el.closest('.multi-view-root,.viewport,.view-wrap');const tree=el.closest('.tree,.tree-root,.tree-group');if(viewport||tree){e.preventDefault();setMenu({x:e.clientX,y:e.clientY,id:selected||'',kind:viewport?'viewport':'tree'})}}}>{closingDocument&&<Dialog open title="Несохранённые изменения" onCancel={()=>setClosingDocument(null)} onConfirm={()=>{documents.close(closingDocument);setClosingDocument(null)}} confirmLabel="Закрыть без сохранения"><p>Изменения документа будут потеряны. Отмените закрытие, чтобы сохранить документ.</p></Dialog>}{primitive&&<PrimitiveDialog kind={primitive} onConfirm={confirmPrimitive} onCancel={()=>setPrimitive(null)}/>}{componentSetDraft?.documentId===documents.activeId&&<Dialog open
 title={componentSetDraft.action==='delete'?'Удаление компонентов':'Дублирование компонентов'}
 confirmLabel={componentSetDraft.action==='delete'?'Удалить':'Дублировать'}
 confirmDisabled={!componentSetDraftValid}
 onCancel={()=>setComponentSetDraft(null)}
 onConfirm={confirmComponentSet}>
 {componentSetDraftValid?<ul>{componentSetDraft.snapshot.filter(item=>componentSetDraft.targetIds.includes(item.id))
  .map(item=><li key={item.id}>{item.name}</li>)}</ul>:<p role="alert">Компоненты изменились. Запустите команду снова.</p>}
</Dialog>}{primitiveEdit&&<PrimitiveEditDialog item={primitiveEdit.item} stale={primitiveEditIsStale}
   onCancel={()=>setPrimitiveEdit(undefined)} onConfirm={edit=>{
    if(primitiveEditIsStale)throw Error('Документ изменился. Откройте редактирование заново.');
    const source=primitiveEdit.item;
    if(edit.innerRadius!==source.innerRadius||edit.pos.some((value,index)=>value!==source.pos[index])||edit.size.some((value,index)=>value!==source.size[index])||edit.rotation?.some((value,index)=>value!==(source.rotation?.[index]??0))){
     const label='Изменён компонент '+source.name;
     documents.changeScene(items.map(item=>item===source?{...item,...edit}:item),label);
     setDocumentError(null);
     log(label);
    }
    setPrimitiveEdit(undefined);
   }}/>} {shortcutEditor&&<div className="shortcut-backdrop" role="presentation" onMouseDown={()=>setShortcutEditor(false)}><section className="shortcut-editor" role="dialog" aria-modal="true" aria-label="Настройка горячих клавиш" onMouseDown={e=>e.stopPropagation()}><div className="shortcut-editor-heading"><h2>Горячие клавиши</h2><button onClick={()=>setShortcutEditor(false)}>✕</button></div><p>Нажмите поле и введите сочетание. Конфликтующие сочетания не сохраняются. Команды доступны только вне текстовых полей.</p><div className="shortcut-editor-list">{Object.values(commandCatalog).map(cmd=><label key={cmd.id}><span>{cmd.label}</span><input aria-label={'Сочетание: '+cmd.label} value={shortcutFor(cmd.id)} placeholder="Не назначено" onKeyDown={e=>{e.preventDefault();e.stopPropagation();if(e.key==='Tab')return;if(e.key==='Backspace'||e.key==='Delete'){setShortcuts(v=>({...v,[cmd.id]:''}));return}if(['Control','Shift','Alt','Meta'].includes(e.key))return;const key=normalizeKey(e);const conflict=Object.keys(commandCatalog).some(id=>id!==cmd.id&&shortcutFor(id).toUpperCase()===key.toUpperCase());if(conflict){log('Сочетание '+key+' уже назначено');return}if(['Ctrl+K','Ctrl+Shift+P','Escape','?'].includes(key)){log('Сочетание '+key+' зарезервировано');return}setShortcuts(v=>({...v,[cmd.id]:key}))}} readOnly/></label>)}</div><div className="shortcut-editor-actions"><button onClick={()=>setShortcuts({})}>Сбросить настройки</button><button onClick={()=>setShortcutEditor(false)}>Готово</button></div></section></div>}{shortcutHelp&&<div className="shortcut-backdrop" role="presentation" onMouseDown={()=>setShortcutHelp(false)}><section className="shortcut-dialog" role="dialog" aria-modal="true" aria-label="Горячие клавиши" onMouseDown={e=>e.stopPropagation()}><div className="shortcut-head"><strong>Горячие клавиши</strong><button autoFocus aria-label="Закрыть" onClick={()=>setShortcutHelp(false)}>×</button></div><p>Команды интерфейса BendCore CAD Pro. При вводе текста горячие клавиши модели не срабатывают.</p><div className="shortcut-list">{[['Ctrl + K / Ctrl + Shift + P','Поиск команд'],['Alt + 1','Модель'],['Alt + 2','Сборка'],['Alt + 3','Эскиз'],['Alt + 4','Чертёж'],['Alt + R','Перейти к командам Ribbon'],['← / → / Home / End','Навигация по командам Ribbon'],['Delete','Удалить выделенное'],['F','Вписать модель'],['G','Сетка'],['Ctrl + Z','Отменить'],['Ctrl + Y','Повторить'],['Esc','Закрыть меню или окно'],['?','Эта справка']].map(([key,label])=><div key={key}><kbd>{key}</kbd><span>{label}</span></div>)}</div><small>CAD-операции демонстрационные. Справка и клавиши работают без геометрического ядра.</small></section></div>}<header className="top"><div className="brand"><span className="logo">B</span><strong>BendCore <span>CAD Pro</span></strong><small>PROTOTYPE</small></div><div className="quick"><button title="Новый документ" onClick={documents.newDocument}><Plus/></button><button title="Открыть JSON" onClick={()=>file.current?.click()}><FolderOpen/></button><button title="Сохранить JSON" onClick={exportFile}><Save/></button><i/><button title="Отменить Ctrl+Z" onClick={undo} disabled={tab==='Чертёж'?!documents.drawingHistoryCount:!history.length}><Undo2/></button><button title="Повторить Ctrl+Y" onClick={redo} disabled={tab==='Чертёж'?!documents.drawingFutureCount:!future.length}><Redo2/></button></div><div className="document">{documents.document.name} <span>{documents.tabs.find(t=>t.id===documents.activeId)?.dirty?'• Есть несохранённые изменения':'Сохранён'}</span></div><div className="topright"><div className="command-search"><Search size={15}/><input value={commandQuery} onChange={e=>setCommandQuery(e.target.value)} onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();e.currentTarget.parentElement?.querySelector<HTMLButtonElement>('.search-results button:not(:disabled)')?.focus()}else if(e.key==='Enter'){const match=Object.values(commandCatalog).find(c=>(c.label.toLowerCase().includes(commandQuery.toLowerCase())||c.id.includes(commandQuery.toLowerCase())||c.hint.toLowerCase().includes(commandQuery.toLowerCase()))&&commandEnabled(c.id,{selected:!!selected,itemCount:componentCount,historyCount:history.length,futureCount:future.length,hasClosedSketch:documents.sketchModel.sketches.some(s=>s.closed),eligibleExactBodyCount:documents.exactModel.bodies.length,hasFixedMatePair}));if(match){e.preventDefault();runCommand(match.id);setCommandQuery('');if(!['box','cylinder','pipe'].includes(match.id))e.currentTarget.blur()}}}} ref={commandSearchRef} aria-label="Поиск команд" placeholder="Поиск команды... · Ctrl+K"/>{commandQuery&&<div className="search-results" role="listbox" aria-label="Найденные команды">{Object.values(commandCatalog).filter(c=>c.label.toLowerCase().includes(commandQuery.toLowerCase())||c.id.includes(commandQuery.toLowerCase())||c.hint.toLowerCase().includes(commandQuery.toLowerCase())).map(c=><button key={c.id} role="option" aria-selected={false} disabled={!commandEnabled(c.id,{selected:!!selected,itemCount:componentCount,historyCount:history.length,futureCount:future.length,hasClosedSketch:documents.sketchModel.sketches.some(s=>s.closed),eligibleExactBodyCount:documents.exactModel.bodies.length,hasFixedMatePair})} title={c.hint} onClick={()=>{runCommand(c.id);setCommandQuery('');if(['box','cylinder','pipe'].includes(c.id))commandSearchRef.current?.focus();else commandSearchRef.current?.blur()}}><span>{c.label}<small className="command-hint">{c.hint}</small></span><kbd>{c.shortcut||'↵'}</kbd></button>)}{!Object.values(commandCatalog).some(c=>c.label.toLowerCase().includes(commandQuery.toLowerCase())||c.id.includes(commandQuery.toLowerCase())||c.hint.toLowerCase().includes(commandQuery.toLowerCase()))&&<div className="command-empty">Команды не найдены</div>}</div>}</div><button title="Переключить тему" onClick={()=>setTheme(t=>t==='dark'?'light':'dark')}>{theme==='dark'?<Sun/>:<Moon/>}</button><button title="Справка по горячим клавишам (?)" aria-label="Горячие клавиши" onClick={()=>setShortcutHelp(true)}>⌨</button><button title="Настроить горячие клавиши" onClick={()=>setShortcutEditor(true)}>⌨⚙</button><button title="Настройки (демо)" onClick={()=>log('Настройки: демонстрационный интерфейс')}><Settings2/></button></div></header><DocumentTabs tabs={documents.tabs} activeId={documents.activeId} onActivate={documents.activate} onClose={requestCloseDocument}/><RecoveryBanner message={documents.recoveryError} canResume={documents.recoveryCanResume} onResume={documents.resumeRecovery}/>{documentError&&<div role="alert">{documentError}<button aria-label="Закрыть сообщение об ошибке" onClick={()=>setDocumentError(null)}>×</button></div>}<nav className="tabs" aria-label="Рабочие среды">{tabs.map(t=><button className={tab===t?'active':''} key={t} {...(t==='Чертёж'&&tab!==t?drawingTab.events:{})} onClick={()=>{setTab(t);log('Рабочая среда: '+t)}}>{t}</button>)}</nav>{creatingMate&&<AssemblyFixedMateDialog key={documents.activeId} candidates={mateCandidates} world={assemblyHierarchy.world} groups={assemblyGroups} paths={assemblyHierarchy.paths} bodies={documents.exactModel.bodies} inspectPlanarFaces={inspectAssemblyPlanarFaces} onAttachFaceMate={documents.attachAssemblyFaceMate} onAttach={documents.attachAssemblyMate} onViewportPick={setFacePick} onFaceHighlights={setFaceHighlights} onClose={()=>setMateDialogDocument(null)}/>}{tab!=='Чертёж'&&<CustomRibbon workspace={workspaceActions} tab={tab} action={action} log={log} commandContext={{selected:!!selected,itemCount:componentCount,historyCount:history.length,futureCount:future.length,hasClosedSketch:documents.sketchModel.sketches.some(s=>s.closed),eligibleExactBodyCount:documents.exactModel.bodies.length,hasFixedMatePair}} runCommand={runCommand} wire={wire} setWire={setWire} grid={grid} setGrid={setGrid} fit={()=>setCameraKey(v=>v+1)}/>}{pattern.dialog}{interference.dialog}{clearance.dialog}{surfacePicker&&<Dialog open title="Поверхность" onCancel={()=>setSurfacePicker(false)}>
  {(['loft','sweep'] as const).map(id=><button type="button" key={id} disabled={!!workspaceActions.reason(id)}
   onClick={()=>{setSurfacePicker(false);panelActions.invoke(id);}}>
   {id==='loft'?'Поверхность по сечениям':'Поверхность по траектории'}
  </button>)}
 </Dialog>}<main ref={panelActions.root} className="workspace"><DockManager resetRequest={dockPanelRequest} panels={{tree:<> <div className="tree-search"><Search size={14}/><input placeholder="Фильтр компонентов" title={tab==='Сборка'?'Поиск по имени, обозначению, положению и свойствам исходного тела':undefined} value={filter} onChange={e=>setFilter(e.target.value)}/>
 {(occurrenceTree.canCollapse||occurrenceTree.canExpand)&&<AssemblyTreeActions
   canCollapse={occurrenceTree.canCollapse} canExpand={occurrenceTree.canExpand} filtering={occurrenceTree.filtering}
   onCollapse={()=>occurrenceTree.setAllCollapsed(true)} onExpand={()=>occurrenceTree.setAllCollapsed(false)}/>}
 </div><div className="tree" ref={treeRef} tabIndex={0} onKeyDown={event=>{
  if(!['ArrowDown','ArrowUp','Home','End','ArrowLeft','ArrowRight'].includes(event.key))return;
  const nodes=Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role=treeitem]'));
  const index=nodes.indexOf(event.target as HTMLElement);
  if(index<0&&event.target!==event.currentTarget)return;
  event.preventDefault();
  if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
    const current=nodes[index];
    if(!current?.dataset.groupId&&!current?.dataset.occurrenceId)return;
    const level=Number(current.getAttribute('aria-level'));
    const expanded=current.getAttribute('aria-expanded');
    const right=event.key==='ArrowRight';
    if(current.dataset.groupId&&expanded===(right?'false':'true')&&!filter.trim()){
      occurrenceTree.toggleGroup(current.dataset.groupId);
    }else if(right&&expanded==='true'){
      const child=nodes[index+1];
      if(Number(child?.getAttribute('aria-level'))===level+1){
        child.focus();
        if(child.dataset.occurrenceId)selectOccurrence(child.dataset.occurrenceId);
      }
    }else if(!right&&level>1){
      nodes.slice(0,index).reverse().find(node=>node.dataset.groupId&&Number(node.getAttribute('aria-level'))===level-1)?.focus();
    }
    return;
  }
  const currentNode=nodes.find(node=>node.dataset.treeId===selected||
    (occurrenceTree.selected&&node.dataset.occurrenceId===occurrenceTree.selected.id));
  const next=event.key==='End'?nodes.at(-1):event.key==='Home'?nodes[0]:index<0?currentNode??nodes[0]:
    nodes[Math.max(0,Math.min(nodes.length-1,index+(event.key==='ArrowDown'?1:-1)))];
  next?.focus();
  if((event.ctrlKey||event.metaKey)&&!event.shiftKey)return;
  if(next?.dataset.occurrenceId)selectOccurrence(next.dataset.occurrenceId);
  else if(next?.dataset.treeId)selectWithModifiers(next.dataset.treeId,event,nodes.flatMap(n=>n.dataset.treeId?[n.dataset.treeId]:[]));
 }} role="tree" aria-multiselectable="true" aria-label="Компоненты модели"><div className="environment-tree-label">{(environmentDetails[tab]?.groups||[]).join(" · ")}</div><div className="tree-root"><ChevronDown size={14}/> 📁 {environmentDetails[tab]?.root||"Документ"} · {documents.document.name} <small>{componentCount}</small></div>{[...new Set(items.map(x=>x.group))].map(g=><div key={g}><div className="tree-group"><ChevronDown size={13}/> 📂 {g}</div>{items.filter(x=>x.group===g&&x.name.toLowerCase().includes(filter.toLowerCase())).map(x=><div key={x.id} className={'tree-item '+(selection.selectedIds.includes(x.id)?'selected':'')} role="treeitem" aria-selected={selection.selectedIds.includes(x.id)} tabIndex={selected===x.id||(!selected&&items[0]?.id===x.id)?0:-1} data-tree-id={x.id} onClick={event=>selectWithModifiers(x.id,event)} onKeyDown={e=>{if(e.target!==e.currentTarget)return;const nodes=Array.from(treeRef.current?.querySelectorAll<HTMLElement>('[data-tree-id]')||[]);if(e.key==='Enter'||e.key===' '){e.preventDefault();selectWithModifiers(x.id,e,nodes.map(node=>node.dataset.treeId!))}else if(e.key==='F10'&&e.shiftKey||e.key==='ContextMenu'){e.preventDefault();const r=e.currentTarget.getBoundingClientRect();if(!selection.selectedIds.includes(x.id))setSelected(x.id);setMenu({x:r.left+24,y:r.top+20,id:x.id,kind:'component'})}}} onContextMenu={e=>{e.preventDefault();if(!selection.selectedIds.includes(x.id))setSelected(x.id);setMenu({x:e.clientX,y:e.clientY,id:x.id,kind:'component'})}}><button title={x.visible?'Скрыть':'Показать'} onClick={e=>{e.stopPropagation();patch(x.id,{visible:!x.visible})}}>{x.visible?<Eye size={14}/>:<EyeOff size={14}/>}</button><Box size={14} className="part-icon"/><span>{x.name}</span></div>)}</div>)}
 <AssemblyModelTree rows={occurrenceTree.rows} selectedId={occurrenceTree.selected?.id}
   onSelect={selectOccurrence} onToggle={occurrenceTree.toggle} onToggleGroup={occurrenceTree.toggleGroup}/>
 </div><div className="pane-footer"><ModelTreeCount total={componentCount} visible={visibleCount}/></div> </>,properties:<><div ref={propertiesRef} data-property-editor="true" aria-label="Редактор свойств"> {tab==='Сборка'&&<AssemblyInstancesPanel onClearance={clearance.open} clearanceReason={clearance.reason} onInterference={interference.open} interferenceReason={interference.reason} onPattern={pattern.open} patternReason={pattern.reason} renderDrive={motion.open} key={'assembly-'+documents.activeId} instances={assemblyInstances} displayInstances={solvedAssemblyInstances} groups={assemblyGroups} paths={assemblyHierarchy.paths} world={assemblyHierarchy.world} onGroupsChange={documents.setAssemblyGroups} mates={assemblyMates} bodies={documents.exactModel.bodies} onChange={documents.setAssemblyInstances} creationPickActive={creatingMate&&!!facePick} canCreateMate={hasFixedMatePair} onCreateMate={()=>runCommand('mate')} onDetach={documents.detachAssemblyMate} onEditParameter={documents.setAssemblyMateParameter} inspectPlanarFaces={inspectAssemblyPlanarFaces} onViewportPick={setEditFacePick} onFaceHighlights={setEditFaceHighlights}/>} {tab!=='Чертёж'&&<SketchPanel bodyBooleanCreateRequest={bodyBooleanRequest?.documentId===documents.activeId?bodyBooleanRequest:null} onBodyBooleanRequestHandled={id=>setBodyBooleanRequest(current=>current?.id===id?null:current)} fusionCreateRequest={fusionRequest?.documentId===documents.activeId?fusionRequest.id:0} onFusionRequestHandled={()=>setFusionRequest(null)} revolutionCreateRequest={revolutionRequest?.documentId===documents.activeId?revolutionRequest.id:0} onRevolutionRequestHandled={()=>setRevolutionRequest(null)} key={'sketch-'+documents.activeId} state={documents.sketchModel} exactModel={documents.exactModel} documentId={documents.activeId} revision={documents.document} onChange={(source,exact,current,choose)=>documents.setSketchModel(source,exact,undefined,current,choose)} onSelectBody={bodyId=>{selectExactBody(documents.activeId,bodyId);setSelected(null);setSelectedAnnotationId(null)}}/>}{tab!=='Чертёж'&&<ExactModelPanel runtime={exactRuntime} onSelectBody={bodyId=>selectExactBody(documents.activeId,bodyId)} key={'exact-'+documents.activeId} state={documents.exactModel} onChange={documents.setExactModel} selected={exactSelection} onSelect={value=>{acceptExactSelection(value);if(value){setSelected(null);setSelectedAnnotationId(null)}}} documentId={documents.activeId} revision={documents.document}/>}{tab!=='Чертёж'&&<ModelAnnotationPanel key={documents.activeId} state={documents.modelAnnotations} items={items} selectedId={selectedAnnotationId} onSelect={id=>{setSelectedAnnotationId(id);if(id){setExactSelection(null);setSelected(null)}}} onChange={documents.setModelAnnotations} selectedComponentId={selected} createRequest={annotationCreateRequest}/>}<EnvironmentPanel tab={tab} selectedName={current?.name} onDemo={name=>{const aliases:Record<string,string>={"Изолировать":"isolate","Вписать":"fit","Рёбра":"wire"};const id=aliases[name];if(id){runCommand(id)}else{log("Команда среды «"+tab+"»: "+name+" (демонстрация)")}}}/> {current?<div className="properties"><div className="selected-name"><Box size={26}/><div><strong>{current.name}</strong><small>{current.kind} · {current.id}</small></div></div><label>Имя компонента<input value={current.name} onChange={e=>patch(current.id,{name:e.target.value})}/></label><label>Группа<input value={current.group} onChange={e=>patch(current.id,{group:e.target.value})}/></label>{current.kind==='box'||current.kind==='cylinder'||current.kind==='pipe'?<>
 <div className="section-heading">Положение (мм)</div><p>{current.pos.join(' · ')}</p>
 <div className="section-heading">Размеры (мм)</div><p>{(current.kind==='box'?current.size:current.size.slice(0,2)).join(' × ')}</p>
 <button type="button" onClick={()=>setPrimitiveEdit({documentId:documents.activeId,item:current as PrimitiveEditTarget})}>Изменить параметры компонента</button>
 </>:<><div className="section-heading">Положение (мм)</div><div className="vector">{(['X','Y','Z'] as const).map((a,i)=><label key={a}>{a}<input type="number" step="0.1" value={current.pos[i]} onChange={e=>patch(current.id,{pos:current.pos.map((v,j)=>j===i?Number(e.target.value):v) as [number,number,number]})}/></label>)}</div><div className="section-heading">Размеры (условные единицы)</div><div className="vector">{(['X','Y','Z'] as const).map((a,i)=><label key={a}>{a}<input type="number" min="0.05" step="0.1" value={current.size[i]} onChange={e=>patch(current.id,{size:current.size.map((v,j)=>j===i?Math.max(.05,Number(e.target.value)):v) as [number,number,number]})}/></label>)}</div></>}<label>Цвет <input className="color-input" type="color" value={current.color} onChange={e=>patch(current.id,{color:e.target.value})}/></label><label className="check"><input type="checkbox" checked={current.visible} onChange={e=>patch(current.id,{visible:e.target.checked})}/> Видимость</label><div className="section-heading">Операции</div><div className="property-actions"><button disabled={!commandEnabled('duplicate',{selected:!!selected,itemCount:componentCount,historyCount:history.length,futureCount:future.length,hasClosedSketch:documents.sketchModel.sketches.some(s=>s.closed),eligibleExactBodyCount:documents.exactModel.bodies.length,hasFixedMatePair})} onClick={()=>runCommand('duplicate')}><Copy size={14}/> Копировать</button><button disabled={!commandEnabled('isolate',{selected:!!selected,itemCount:componentCount,historyCount:history.length,futureCount:future.length,hasClosedSketch:documents.sketchModel.sketches.some(s=>s.closed),eligibleExactBodyCount:documents.exactModel.bodies.length,hasFixedMatePair})} onClick={()=>runCommand('isolate')}><Focus size={14}/> Изолировать</button><button disabled={!commandEnabled('delete',{selected:!!selected,itemCount:componentCount,historyCount:history.length,futureCount:future.length,hasClosedSketch:documents.sketchModel.sketches.some(s=>s.closed),eligibleExactBodyCount:documents.exactModel.bodies.length,hasFixedMatePair})} onClick={()=>runCommand('delete')}><Trash2 size={14}/> Удалить</button></div></div>:<div className="empty-properties">Выберите компонент в дереве или 3D-пространстве для редактирования.</div>}<div className="pane-footer">Редактирование параметров демонстрационной модели</div></div> </>,journal:<div className="console dock-console">{logs.map((x,i)=><div key={i}><span>{i===0?'●':'·'}</span> {x}</div>)}</div>}} center={tab==='Чертёж'?<Suspense fallback={<div role="status">Загрузка чертежа…</div>}><DrawingWorkspace ribbonRequest={drawingRequest?.documentId===documents.activeId?drawingRequest:null}
  onRibbonHandled={id=>setDrawingRequests(current=>current[0]?.id===id?current.slice(1):current)} assemblyViewSource={assemblyViewSource} assemblyBom={assemblyBom} key={documents.activeId} document={documents.drawing} context={{documentId:documents.activeId,documentName:documents.document.name,modelItems:items}} selection={documents.drawingSelection} onSelect={documents.setDrawingSelection} onChange={documents.setDrawing} onUndo={documents.drawingUndo} onRedo={documents.drawingRedo} historyCount={documents.drawingHistoryCount} futureCount={documents.drawingFutureCount}/></Suspense>:<div className="multi-view-root"><div className="multi-view-tools"><strong>Виды</strong><button onClick={()=>{setViewLayout('one');setMaxView(null)}}>1</button><button onClick={()=>{setViewLayout('two');setMaxView(null)}}>2</button><button onClick={()=>{setViewLayout('four');setMaxView(null)}}>4</button><label className="section-selector">Сечение <select value={section} onChange={e=>setSection(e.target.value as 'XY'|'XZ'|'YZ'|'off')}><option value="off">Выкл.</option><option value="XY">XY</option><option value="XZ">XZ</option><option value="YZ">YZ</option></select></label>{section!=='off'&&<label className="section-selector">Смещение <input type="range" min="-3" max="3" step="0.1" value={sectionOffset} onChange={e=>setSectionOffset(Number(e.target.value))}/><span>{sectionOffset.toFixed(1)}</span></label>}<button className={edges?'chosen':''} onClick={()=>setEdges(v=>!v)}>Рёбра</button><button className={syncZoom?'chosen':''} onClick={()=>setSyncZoom(v=>!v)}>Синхр. масштаба</button>{maxView!==null&&<button onClick={()=>setMaxView(null)}>Все виды</button>}</div><div className={'multi-view-grid '+(maxView!==null||viewLayout==='one'?'single':viewLayout==='two'?'double':'quad')}>{(maxView!==null?[maxView]:viewLayout==='one'?[3]:viewLayout==='two'?[0,3]:[0,1,2,3]).map(i=><div className="view-wrap" key={i}><button className="view-max" title="Развернуть / восстановить" onClick={()=>setMaxView(v=>v===i?null:i)}>{maxView===i?'▣':'⛶'}</button><CadViewport cameraKey={cameraKey} occurrenceView={occurrenceTree} clearance={clearance.selected} interference={motion.collisionPair?{...interference.view,interferencePair:motion.collisionPair}:interference.view} mechanismDrag={motion.drag} faceHighlights={tab==='Сборка'?viewportHighlights:undefined} instances={tab==='Сборка'?viewportInstances:EMPTY_INSTANCES} facePick={tab==='Сборка'?viewportPick:null} key={documents.activeId} documentId={documents.activeId} modelAnnotations={documents.modelAnnotations} selectedAnnotationId={selectedAnnotationId} onSelectAnnotation={id=>{setSelectedAnnotationId(id);setExactSelection(null);setSelected(null)}} exactModel={documents.exactModel} exactRuntime={exactRuntime} exactSelection={exactSelection} onExactSelect={value=>{acceptExactSelection(value);setSelectedAnnotationId(null);setSelected(null)}} documentName={documents.document.name} items={items} selectedIds={selection.selectedIds} onSelect={selectWithModifiers} onBoxSelect={(ids,mode)=>{occurrenceTree.select(undefined);setExactSelection(null);setSelectedAnnotationId(null);setSelection(state=>selectItems(state,ids,items.map(item=>item.id),mode))}} theme={theme} wire={wire} grid={grid} tab={tab} viewIndex={i} section={section} sectionOffset={sectionOffset} edges={edges} syncZoom={syncZoom} zoom={sharedZoom} setZoom={setSharedZoom}/></div>)}</div></div>} /></main><div className="sr-only" role="status" aria-live="polite" aria-atomic="true">Рабочая среда: {tab}. {environmentDetails[tab]?.hint}</div><footer className="status status-v13" aria-label="Строка состояния"><span className="status-ready">● {menu?"Контекст: "+(menu.kind==="viewport"?"3D-вид":menu.kind==="tree"?"Дерево":"Компонент"):selected?"Выбран компонент":"Готово"}</span><span title={environmentDetails[tab]?.hint||"Текущая среда"}>Среда: {tab} <small title="Быстрое переключение: Alt+1…4 · Alt+R">· Alt+1…4 · Alt+R</small></span><span title={environmentDetails[tab]?.hint||"Выбранный компонент"}>{occurrenceTree.selected?'Выбрано: '+occurrenceTree.selected.name:selection.selectedIds.length>1?'Выбрано компонентов: '+selection.selectedIds.length:current?'Выбрано: '+current.name:'Объекты не выбраны'}</span><span title="Число компонентов"><ModelTreeCount total={componentCount} visible={visibleCount} totalOnly/></span><span className="push" title="Координаты демонстрационной сцены">X: — · Y: — · Z: —</span><button className={grid?'status-active':''} aria-pressed={grid} title="Показать или скрыть сетку" onClick={()=>setGrid(v=>!v)}><Grid3X3 size={13}/> Сетка</button><button className={snap?'status-active':''} aria-pressed={snap} title="Демонстрационный режим привязки (не изменяет геометрию)" onClick={()=>setSnap(v=>!v)}>⌁ Привязка</button><button title="Переключить единицы отображения (демо)" onClick={()=>setStatusUnits(v=>v==='мм'?'дюйм':'мм')}>{statusUnits} ▾</button><span title="Визуализатор">WebGL</span></footer><input ref={file} aria-label="Импорт документа JSON" type="file" accept=".json" hidden onChange={importFile}/>{menu&&<div ref={menuRef} className="context context-v13" role="menu" onKeyDown={e=>{const buttons=Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')||[]);const index=buttons.indexOf(document.activeElement as HTMLButtonElement);if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();e.stopPropagation();const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:e.key==='ArrowDown'?(index+1)%buttons.length:(index-1+buttons.length)%buttons.length;buttons[next]?.focus()}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setMenu(null);requestAnimationFrame(()=>menuReturnFocus.current?.focus())}}} aria-label="Контекстное меню" style={{left:Math.max(4,Math.min(menu.x,window.innerWidth-230)),top:Math.max(4,Math.min(menu.y,window.innerHeight-340))}} onClick={e=>e.stopPropagation()}><div className="context-mini" aria-label="Быстрые команды">{(menu.kind==='component'?['duplicate','hide','isolate','delete']:['fit','grid','wire','showall']).map(id=><button key={id} title={commandCatalog[id as keyof typeof commandCatalog].label} disabled={!commandEnabled(id,{selected:!!(menu.id||selected),itemCount:componentCount,historyCount:history.length,futureCount:future.length,hasClosedSketch:documents.sketchModel.sketches.some(s=>s.closed),eligibleExactBodyCount:documents.exactModel.bodies.length,hasFixedMatePair})} onClick={()=>{runCommand(id,menu.id||selected);setMenu(null)}}>{id==='duplicate'?'⧉':id==='hide'?'◌':id==='isolate'?'◎':id==='delete'?'×':id==='fit'?'⛶':id==='grid'?'▦':id==='wire'?'◇':'◉'}</button>)}</div><div className="context-title">{menu.kind==='viewport'?'3D-пространство':menu.kind==='tree'?'Дерево модели':'Компонент'}</div>{contextCommandIds(menu.kind as ContextArea).map(id=>({id,name:commandCatalog[id].label,enabled:commandEnabled(id,{selected:!!(menu.id||selected),itemCount:componentCount,historyCount:history.length,futureCount:future.length,hasClosedSketch:documents.sketchModel.sketches.some(s=>s.closed),eligibleExactBodyCount:documents.exactModel.bodies.length,hasFixedMatePair}),run:()=>runCommand(id,menu.id||selected)})).map((entry,i)=><button role="menuitem" key={i} disabled={!entry.enabled} title={!entry.enabled?"Команда недоступна в текущем контексте":entry.name} onClick={()=>{entry.run();setMenu(null)}}>{entry.name}</button>)}<div className="context-separator"/><button role="menuitem" onClick={()=>setMenu(null)}>Закрыть · Esc</button></div>}</div>}
createRoot(document.getElementById('root')!).render(<App/>);
