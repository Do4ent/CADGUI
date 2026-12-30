import {linkedViewCount,refreshAssemblyViews} from './refreshAssemblyViews';
import {DrawingReviewDialog,reviewTitles,type ReviewKind} from './DrawingReviewDialog';
import {ChartNoAxesColumn,Link2,ListChecks,MapPinPlus,SkipForward,TableProperties} from 'lucide-react';
import {AssemblyDrawingViewDialog} from './AssemblyDrawingViewDialog';
import {assemblyViewEdgeMode,buildAssemblyDrawingView,type AssemblyDrawingSource} from './assemblyDrawingView';
import type {AssemblyViewEdgeMode,AssemblyViewOrientation} from './assemblyViewProjection';
import {kernelClient} from '../kernel/client';
import {AssemblyBomBalloonDialog} from './AssemblyBomBalloonDialog';
import {BOM_BALLOON_RELINK_TITLE,BOM_BALLOON_SELECT_TITLE,BOM_BALLOON_TITLE,countVisibleBomPositions,createAssemblyBomBalloon,relinkAssemblyBomBalloon,type BomPositionSelectionScope} from './assemblyBomBalloon';
import {formatAssemblyBomCsv,type AssemblyBomRow} from '../documents/assemblyBom';
import {createAssemblyBomTable,refreshAssemblyBomTable} from './assemblyBomTable';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {Diagnostic,DrawingCommandInput,DrawingContext,DrawingDocument,DrawingEntity,DrawingSheetModel,Point2,TextParagraph} from './types';
import {activeDrawingSheet,cloneDrawing,createTextEntity,drawingId,geometryLineEndpoints,plainText,resolveDrawingBomRow,runText,validateDrawingDocument} from './model';
import {executeDrawingCommand} from './operations';
import {BROKEN_ASSEMBLY_EDGE_DIMENSION,diagnoseAssemblyEdgeDimension,diagnoseBomPosition,diagnoseDrawing,diagnoseDrawingAssemblyLinks,isDrawingAssemblyLinkDiagnostic} from './diagnostics';
import {drawingCommands,drawingCommandGroups,getDrawingCommand,type DrawingCommand} from './toolkitCatalog';
import {DrawingSheet} from './DrawingSheet';
import {TextEditor} from './TextEditor';
import {CommandDialog} from './CommandDialog';
import {Dialog} from '../components/dialog';
import {TechnicalIcon} from '../components/icons/TechnicalIcon';
import {exportDrawingDxf,parseDrawingDxf,serializeDrawingSvg} from './exchange/vector';
import './drawing.css';
import './workspace.css';
import {DimensionTools} from './dimensions/DimensionTools';
import {GeometryEditor} from './dimensions/GeometryEditor';
import {defaultDimensionDefinition} from './dimensions/defaults';
import {relinkAssemblyEdgeDimension,saveDimension} from './dimensions/operations';
import {evaluateDimension,pickAssemblyEdge} from './dimensions/engine';
import type {AssemblyEdgeReference} from './dimensions/types';
import {entityStyle,PAPER_PX_PER_MM} from './render/layout';
export type DrawingRibbonRequest={id:number;action:'sheet'|'draft'|'weld'};
export type DrawingWorkspaceProps={assemblyBom?:readonly AssemblyBomRow[];assemblyViewSource?:AssemblyDrawingSource;document:DrawingDocument;context:DrawingContext;selection:string[];onSelect:(ids:string[])=>void;onChange:(doc:DrawingDocument,label:string)=>void;onUndo:()=>void;onRedo:()=>void;historyCount:number;futureCount:number;ribbonRequest?:DrawingRibbonRequest|null;onRibbonHandled?:(id:number)=>void};
type Edit={command:string;entity:DrawingEntity;selection:string[]};
type BomRelink={sheet:DrawingSheetModel;balloonId:string;document:DrawingDocument;reference:NonNullable<DrawingEntity['bomPosition']>};
type BomRowSelection={table:DrawingEntity;document:DrawingDocument};
type BomPlacementRow={sourceBodyId:string;position:string;partName:string};
type BomPlacementSequence={rows:BomPlacementRow[];index:number;document:DrawingDocument;expectedDrawing?:string};
type BomPlacement={reference:NonNullable<DrawingEntity['bomPosition']>;sheetId:string;sequence?:BomPlacementSequence};
type BomSource={sheetId:string;reference:NonNullable<DrawingEntity['bomPosition']>};
type BomCoverageOrder='saved'|'ascending'|'descending';
type BomCoverageFilter='all'|'missing'|'multiple';
type BomSelectionScope=BomPositionSelectionScope|{kind:'rows';tableId:string;sourceBodyIds:ReadonlySet<string>};
type BomRefresh={tableId:string;document:DrawingDocument;rows:readonly AssemblyBomRow[]};
const BOM_COVERAGE_TITLE='Позиции по строкам спецификации';
const EMPTY_BOM:readonly AssemblyBomRow[]=[];
type EdgePlacement=
 | {mode:'create';sheetId:string;reference?:AssemblyEdgeReference;points?:[Point2,Point2]}
 | {mode:'relink';sheetId:string;dimensionId:string;document?:DrawingDocument};
function hasVisibleAssemblyEdge(doc:DrawingDocument,sheet:DrawingSheetModel){
 return sheet.entities.some(entity=>entity.assemblyView?.paths.length&&entityStyle(entity,doc).visible);
}
function getRelinkBlockReason(doc:DrawingDocument,sheet:DrawingSheetModel,entity?:DrawingEntity){
 if(!entity?.dimension?.assemblyEdge)return 'Выберите один размер ребра сборки';
 if(entity.locked)return 'Разблокируйте размер';
 if(entity.dimension.frozen)return 'Снимите фиксацию размера';
 if(!hasVisibleAssemblyEdge(doc,sheet))return 'На листе нет видимых рёбер сборки';
}
function getBomRelinkBlockReason(sheet:DrawingSheetModel,entity?:DrawingEntity){
 if(!entity?.bomPosition)return 'Выберите одну позицию спецификации';
 if(entity.locked)return 'Разблокируйте позицию спецификации';
 if(!sheet.entities.some(candidate=>candidate.bom?.rows.length))return 'На листе позиции нет строк спецификации';
}
type Files='text'|'dxf'|'json'|'ocr'|'outlines'|'table';
function download(blob:Blob,name:string){const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const unavailable:Record<string,string>={'TXT-050':'Нет топологических данных отверстий, резьбы и сгибов. Ручные инженерные обозначения доступны в соседних командах.','TXT-091':'Не подключён движок распознавания SHX-геометрии PDF. Доступны импорт текстового DXF и OCR растровых изображений.'};
const nativeIds=new Set(['TXT-017','TXT-102']);
const fontIds=new Set(['TXT-041','TXT-078','TXT-096']);
const readOnly=new Set(['TXT-073','TXT-082','TXT-094','TXT-095']);

/** All mutations cross the validated document hook once; editors operate on detached drafts. */
export function DrawingWorkspace(props:DrawingWorkspaceProps){
 const {document:doc,context,selection,onSelect,onChange,onUndo,onRedo,historyCount,futureCount,assemblyBom=EMPTY_BOM,assemblyViewSource,ribbonRequest,onRibbonHandled}=props;
 const lastRibbonRequest=useRef<number>();
 const root=useRef<HTMLDivElement>(null),file=useRef<HTMLInputElement>(null),fileMode=useRef<Files>('text');
 const [toolMode,setToolMode]=useState<'text'|'dimensions'>('text'),[dimensionRequest,setDimensionRequest]=useState(0),[dimensionEdit,setDimensionEdit]=useState<string|undefined>(),[geometryEdit,setGeometryEdit]=useState<DrawingEntity|null>(null);
 const [edgePlacement,setEdgePlacement]=useState<EdgePlacement>();
 const [assemblyViewDialog,setAssemblyViewDialog]=useState<{existing?:DrawingEntity}|null>(null);
 const latestAssemblyViewSource=useRef(assemblyViewSource);latestAssemblyViewSource.current=assemblyViewSource;
 const generatingAssemblyView=useRef(false);
 const [bomCoverage,setBomCoverage]=useState<{tableId:string;filter:BomCoverageFilter;order:BomCoverageOrder;query:string}>();
 const [bomSource,setBomSource]=useState<BomSource>();
 const [bomRowSelection,setBomRowSelection]=useState<BomRowSelection>();
 const [bomRelink,setBomRelink]=useState<BomRelink>();
 const [bomRefresh,setBomRefresh]=useState<BomRefresh>();
 const [bomBalloonDialog,setBomBalloonDialog]=useState(false);
 const [bomBalloonPlacement,setBomBalloonPlacement]=useState<BomPlacement>();
 const [query,setQuery]=useState(''),[command,setCommand]=useState<{definition:DrawingCommand;weldOnly:boolean}|null>(null),[edit,setEdit]=useState<Edit|null>(null);
 const [error,setError]=useState(''),[status,setStatus]=useState('Готово'),[report,setReport]=useState<Diagnostic[]>([]),[reportText,setReportText]=useState('');
 const [watchAssemblyLinkDiagnostics,setWatchAssemblyLinkDiagnostics]=useState(false);
 const [busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[zoom,setZoom]=useState(.8),[preview,setPreview]=useState<string|null>(null);
 const [special,setSpecial]=useState<'font'|'spelling'|'native'|'outlines'|'ocr'|'review'|null>(null),[specialId,setSpecialId]=useState('');
 const [choice,setChoice]=useState(''),[value,setValue]=useState(''),[image,setImage]=useState<string|null>(null),[ocrFile,setOcrFile]=useState<File|null>(null);
 const [recognized,setRecognized]=useState(''),[confidence,setConfidence]=useState<number|null>(null);
 const alive=useRef(true),latest=useRef(doc),epoch=useRef(0);latest.current=doc;
 const controller=useRef<AbortController|null>(null);
 const sheet=activeDrawingSheet(doc);
 const previousSheetId=useRef(sheet.id);
 const selected=sheet.entities.filter(e=>selection.includes(e.id));
 const bomTables=sheet.entities.filter(entity=>entity.bom?.rows.length);
 const selectedBomBalloon=selected.length===1&&selected[0].bomPosition?selected[0]:undefined;
 const bomRelinkDisabledReason=getBomRelinkBlockReason(sheet,selectedBomBalloon);
 const selectedBomSource=selectedBomBalloon?.bomPosition&&resolveDrawingBomRow(sheet,selectedBomBalloon.bomPosition);
 const bomSourceReason=!selectedBomBalloon?'Выберите одну позицию спецификации':!selectedBomSource?'Строка спецификации недоступна':undefined;
 const bomSourceRow=bomSource?.sheetId===sheet.id?resolveDrawingBomRow(sheet,bomSource.reference):undefined;
 const selectedBom=selected.length===1&&selected[0].bom?selected[0]:undefined;
 const bomCoverageTable=bomCoverage?sheet.entities.find(entity=>entity.id===bomCoverage.tableId&&entity.bom):undefined;
 const bomVisiblePositions=bomCoverageTable?countVisibleBomPositions(doc,sheet,bomCoverageTable.id):undefined;
 const bomRowSelectionReason=!selectedBom?'Выберите одну таблицу спецификации':!selectedBom.bom?.rows.length?'В спецификации нет строк':undefined;
 const selectedAssemblyView=selected.length===1&&selected[0].assemblyView?selected[0]:undefined;
 const [review,setReview]=useState<ReviewKind|null>(null);
 const linkedCount=useMemo(()=>linkedViewCount(doc,context.documentId),[doc,context.documentId]);
 const canProject=assemblyViewSource?.instances.some(instance=>assemblyViewSource.bodies.some(body=>body.id===instance.sourceBodyId));
 const refreshStale=!!bomRefresh&&(bomRefresh.document!==doc||bomRefresh.rows!==assemblyBom);
 const activeEdgePlacement=edgePlacement?.sheetId===sheet.id&&(edgePlacement.mode==='create'||edgePlacement.document)?edgePlacement:undefined;
 const canDimensionEdge=hasVisibleAssemblyEdge(doc,sheet);
 const selectedEdgeDimension=selected.length===1&&selected[0].dimension?.assemblyEdge?selected[0]:undefined;
 const relinkDisabledReason=getRelinkBlockReason(doc,sheet,selectedEdgeDimension);
 const activeBomPlacement=bomBalloonPlacement?.sheetId===sheet.id?bomBalloonPlacement:undefined;
 const activeBomSequence=activeBomPlacement?.sequence;
 const activeBomSequenceRow=activeBomSequence?.rows[activeBomSequence.index];
 const liveAssemblyLinkDiagnostics=useMemo(()=>watchAssemblyLinkDiagnostics?diagnoseDrawingAssemblyLinks(doc):[],[doc,watchAssemblyLinkDiagnostics]);
 const reportItems=[
  ...liveAssemblyLinkDiagnostics.map(item=>({item,key:`assembly-link:${JSON.stringify([item.code,item.sheetId,item.entityId])}`})),
  ...report.flatMap((item,index)=>watchAssemblyLinkDiagnostics&&isDrawingAssemblyLinkDiagnostic(item)
   ?[]:[{item,key:`report:${index}`}]),
 ];
 const checkDrawing=()=>{
  setReport(diagnoseDrawing(doc,context));
  setWatchAssemblyLinkDiagnostics(true);
 };
 useEffect(()=>{
  if(previousSheetId.current===sheet.id)return;
  previousSheetId.current=sheet.id;
  setEdgePlacement(previous=>previous?.mode==='relink'&&!previous.document&&previous.sheetId===sheet.id?{...previous,document:doc}:undefined);
  setBomCoverage(undefined);setBomSource(undefined);setBomBalloonPlacement(undefined);setBomBalloonDialog(false);setBomRefresh(undefined);setAssemblyViewDialog(null);
 },[sheet.id]);
 useEffect(()=>{
  if(!activeBomPlacement)return;
  const sequence=activeBomPlacement.sequence;
  if(!sequence||sequence.document===doc)return;
  if(sequence.expectedDrawing===JSON.stringify(doc)){
   setBomBalloonPlacement({...activeBomPlacement,sequence:{...sequence,document:doc,expectedDrawing:undefined}});
  }else{
   setBomBalloonPlacement(undefined);
   setError('Чертёж изменился. Оставшиеся позиции не размещены.');
  }
 },[doc,activeBomPlacement]);
 const svg=()=>{const element=root.current?.querySelector<SVGSVGElement>('svg[data-drawing-sheet]');if(!element)throw new Error('Лист ещё не отрисован');return element;};
 const commit=(next:DrawingDocument,label:string,ids=selection)=>{if(!alive.current||latest.current!==doc)return;const validated=validateDrawingDocument(next);onChange(validated,label);onSelect(ids);setStatus(label);setError('');};
 const fail=(reason:unknown)=>setError(reason instanceof Error?reason.message:String(reason));
 const reportBomOverflow=(entityId:string,exceedsSheet:boolean)=>setReport(previous=>[
  ...previous.filter(item=>item.entityId!==entityId||item.code!=='assembly-bom-overflow'),
  ...(exceedsSheet?[{severity:'warning' as const,code:'assembly-bom-overflow',entityId,
   message:'Спецификация содержит текст или строки за пределами таблицы или листа. Скорректируйте размер и размещение перед печатью.'}]:[]),
 ]);
 const insertAssemblyBom=()=>{
  try {
   const {entity,exceedsSheet}=createAssemblyBomTable(doc,assemblyBom);
   const next=cloneDrawing(doc);
   activeDrawingSheet(next).entities.push(entity);
   commit(next,'Добавлена спецификация сборки',[entity.id]);
   reportBomOverflow(entity.id,exceedsSheet);
  } catch(e) {fail(e);}
 };
 const refreshBom=()=>{
  if(!bomRefresh||refreshStale)return;
  try {
   const {entity,exceedsSheet}=refreshAssemblyBomTable(doc,bomRefresh.tableId,bomRefresh.rows);
   const next=cloneDrawing(doc);
   activeDrawingSheet(next).entities=sheet.entities.map(item=>item.id===entity.id?entity:item);
   commit(next,'Обновлена спецификация сборки',[entity.id]);
   reportBomOverflow(entity.id,exceedsSheet);
   setBomRefresh(undefined);
  }catch(error){fail(error);setBomRefresh(undefined);}
 };
 const focusDrawingSheet=()=>requestAnimationFrame(()=>
  root.current?.querySelector<SVGSVGElement>('svg[data-drawing-sheet]')?.focus({preventScroll:true}));
 const advanceBomSequence=(placement:BomPlacement,expectedDrawing?:string)=>{
  const sequence=placement.sequence;
  const nextRow=sequence?.rows[sequence.index+1];
  setBomBalloonPlacement(sequence&&nextRow?{
   ...placement,reference:{...placement.reference,sourceBodyId:nextRow.sourceBodyId},
   sequence:{...sequence,index:sequence.index+1,expectedDrawing},
  }:undefined);
 };
 const skipBomSequenceRow=()=>{
  if(!activeBomPlacement||!activeBomSequence||busy||activeBomSequence.expectedDrawing||activeBomSequence.document!==doc)return;
  advanceBomSequence(activeBomPlacement);
  focusDrawingSheet();
 };
 const beginBomBalloonPlacement=(reference:NonNullable<DrawingEntity['bomPosition']>,sequence?:BomPlacementSequence)=>{
  if(busy||activeBomPlacement||activeEdgePlacement)return false;
  if(!resolveDrawingBomRow(sheet,reference)){fail('Строка спецификации недоступна на текущем листе');return false;}
  setError('');
  setBomBalloonPlacement({reference,sheetId:sheet.id,sequence});
  focusDrawingSheet();
  return true;
 };
 const placeBomBalloon=(point:Point2)=>{
  if(!activeBomPlacement)return;
  const {reference,sequence}=activeBomPlacement;
  if(sequence&&(sequence.expectedDrawing||sequence.document!==doc))return;
  try{
   if(sequence&&(busy||countVisibleBomPositions(doc,sheet,reference.tableId).get(reference.sourceBodyId)!==0)){
    throw Error('Строка недоступна или уже имеет видимую позицию. Оставшиеся позиции не размещены.');
   }
   const entity=createAssemblyBomBalloon(doc,reference,point);
   const next=cloneDrawing(doc);
   activeDrawingSheet(next).entities.push(entity);
   commit(next,'Добавлена позиция спецификации',[entity.id]);
   advanceBomSequence(activeBomPlacement,sequence?JSON.stringify(next):undefined);
  }catch(error){fail(error);setBomBalloonPlacement(undefined);}
 };
 const beginEdgeRelink=(dimensionId:string,targetSheet:DrawingSheetModel)=>{
  const placement={mode:'relink' as const,sheetId:targetSheet.id,dimensionId};
  if(targetSheet.id===sheet.id){
   onSelect([dimensionId]);setError('');
   setEdgePlacement({...placement,document:doc});
  }else{
   commit({...doc,activeSheetId:targetSheet.id},'Выбран лист',[dimensionId]);
   setEdgePlacement(placement);
  }
 };
 const beginBomRelink=(target:DrawingEntity,targetSheet:DrawingSheetModel)=>{
  const reason=getBomRelinkBlockReason(targetSheet,target);
  if(reason){fail(reason);return;}
  if(!target.bomPosition)return;
  setError('');
  setBomRelink({sheet:targetSheet,balloonId:target.id,reference:target.bomPosition,document:doc});
 };
 const showDrawingDiagnostic=(item:Diagnostic,relink=false)=>{
  if(!isDrawingAssemblyLinkDiagnostic(item)){if(item.entityId)onSelect([item.entityId]);return;}
  const targetSheet=doc.sheets.find(candidate=>candidate.id===item.sheetId);
  const target=targetSheet?.entities.find(entity=>entity.id===item.entityId);
  if(!target||!targetSheet)return;
  const edgeIssue=item.code===BROKEN_ASSEMBLY_EDGE_DIMENSION;
  if(!(edgeIssue?diagnoseAssemblyEdgeDimension(doc,target,targetSheet.id):diagnoseBomPosition(doc,target,targetSheet)))return;
  if(relink){
   if(!edgeIssue){beginBomRelink(target,targetSheet);return;}
   const reason=getRelinkBlockReason(doc,targetSheet,target);
   if(reason){fail(reason);return;}
   beginEdgeRelink(target.id,targetSheet);
  }else if(targetSheet.id===sheet.id)onSelect([target.id]);
  else commit({...doc,activeSheetId:targetSheet.id},'Выбран лист',[target.id]);
 };
 const viewBomSource=()=>{
  const reference=selectedBomBalloon?.bomPosition;
  if(!reference||!selectedBomSource||activeBomPlacement||activeEdgePlacement)return;
  onSelect([selectedBomSource.table.id]);setError('');
  setBomSource({sheetId:sheet.id,reference});
 };
 const closeBomSource=()=>{
  const tableId=bomSourceRow?.table.id;
  setBomSource(undefined);
  if(tableId)requestAnimationFrame(()=>root.current?.querySelector<SVGElement>(
   `svg[data-drawing-sheet] [data-drawing-id="${CSS.escape(tableId)}"]`,
  )?.focus());
 };
 const bomCellText=(cell:TextParagraph[])=>cell.map(paragraph=>paragraph.runs
  .map(run=>runText(run,doc,{...context,sheetId:sheet.id})).join('')).join('\n');
 const bomCoverageHeaders=[...(bomCoverageTable?.rows?.[0]?.map(bomCellText)??[]),'Видимые позиции'];
 const bomCoverageRows=bomCoverageTable?.bom?.rows.map((row,index)=>{
  const count=bomVisiblePositions?.get(row.sourceBodyId)??0;
  return {id:row.sourceBodyId,position:row.position,count,
   values:[...(bomCoverageTable.rows?.[index+1]?.map(bomCellText)??[]),String(count)]};
 })??[];
 const uncoveredBomRows=bomCoverageRows.filter(row=>row.count===0);
 const coverageQuery=bomCoverage?.query.trim().toLowerCase()??'';
 const coverageFilter=bomCoverage?.filter??'all';
 const coverageScope=coverageFilter==='missing'?uncoveredBomRows:coverageFilter==='multiple'
  ?bomCoverageRows.filter(row=>row.count>=2):bomCoverageRows;
 const setCoverageFilter=(filter:BomCoverageFilter,checked:boolean)=>setBomCoverage(previous=>
  previous&&{...previous,filter:checked?filter:'all'});
 const filteredBomRows=coverageQuery?coverageScope.filter(row=>
  row.position.includes(coverageQuery)||row.values[1]?.toLowerCase().includes(coverageQuery)):coverageScope;
 const coverageOrder=bomCoverage?.order??'saved';
 const displayedBomRows=coverageOrder==='saved'?filteredBomRows:[...filteredBomRows].sort((a,b)=>
  coverageOrder==='ascending'?a.count-b.count:b.count-a.count);
 const displayedUncoveredRows=displayedBomRows.filter(row=>row.count===0);
 const placeDisplayedUncoveredRows=()=>{
  if(!bomCoverageTable||!displayedUncoveredRows.length)return;
  const rows=displayedUncoveredRows.map(row=>({sourceBodyId:row.id,position:row.position,partName:row.values[1]??''}));
  if(beginBomBalloonPlacement({tableId:bomCoverageTable.id,sourceBodyId:rows[0].sourceBodyId},{rows,index:0,document:doc})){
   setBomCoverage(undefined);
  }
 };
 const downloadBomCoverageCsv=()=>{
  const text=formatAssemblyBomCsv([bomCoverageHeaders,...displayedBomRows.map(row=>row.values)]);
  download(new Blob([text],{type:'text/csv;charset=utf-8'}),'позиции-спецификации.csv');
 };
 const selectBomPositions=(table:DrawingEntity,scope:BomSelectionScope)=>{
  if(busy||activeBomPlacement||activeEdgePlacement||scope.tableId!==table.id)return;
  const rows=table.bom?.rows;
  if(!rows?.length)return;
  const rowIds=new Set(rows.filter(row=>scope.kind==='all'||(scope.kind==='row'
   ?row.sourceBodyId===scope.sourceBodyId:scope.sourceBodyIds.has(row.sourceBodyId))).map(row=>row.sourceBodyId));
  if(!rowIds.size)return;
  const ids=sheet.entities.filter(entity=>entity.bomPosition?.tableId===scope.tableId&&
   rowIds.has(entity.bomPosition.sourceBodyId)&&entityStyle(entity,doc).visible).map(entity=>entity.id);
  onSelect(ids);
  setStatus(ids.length?`Выбрано позиций спецификации: ${ids.length}`:scope.kind==='all'
   ?'На листе нет видимых позиций выбранной спецификации':scope.kind==='row'
    ?'На листе нет видимых позиций выбранной строки':'На листе нет видимых позиций показанных строк');
  return ids;
 };
 const chooseBomRowPositions=(scope:BomPositionSelectionScope)=>{
  if(!bomRowSelection||bomRowSelection.document!==doc)return;
  if(selectBomPositions(bomRowSelection.table,scope))setBomRowSelection(undefined);
 };
 const selectBomCoveragePositions=(sourceBodyIds:ReadonlySet<string>)=>{
  if(!bomCoverageTable)return;
  const first=selectBomPositions(bomCoverageTable,{kind:'rows',tableId:bomCoverageTable.id,sourceBodyIds})?.[0];
  if(!first)return;
  setBomCoverage(undefined);
  requestAnimationFrame(()=>root.current?.querySelector<SVGElement>(
   `svg[data-drawing-sheet] [data-drawing-id="${CSS.escape(first)}"]`,
  )?.focus());
 };
 const applyBomRelink=(reference:NonNullable<DrawingEntity['bomPosition']>)=>{
  if(!bomRelink||bomRelink.document!==doc)return;
  try{
   const next=relinkAssemblyBomBalloon(doc,bomRelink.balloonId,reference,bomRelink.sheet.id);
   if(next!==doc)commit(next,'Перепривязана позиция спецификации',[bomRelink.balloonId]);
   else setStatus('Связь позиции не изменилась');
   setBomRelink(undefined);
  }catch(error){fail(error);setBomRelink(undefined);}
 };
 const placeEdgeDimension=(at:Point2)=>{
  if(!activeEdgePlacement)return;
  try{
   if(activeEdgePlacement.mode==='relink'){
    if(activeEdgePlacement.document!==doc){
     setEdgePlacement(undefined);
     throw Error('Лист изменился. Повторите перепривязку размера.');
    }
    const picked=pickAssemblyEdge(doc,at,6/(zoom*PAPER_PX_PER_MM));
    const result=relinkAssemblyEdgeDimension(doc,activeEdgePlacement.dimensionId,picked);
    if(result.document===doc){setStatus('Размер уже связан с этим ребром');setError('');}
    else commit(result.document,'Перепривязан размер ребра сборки',result.ids);
    setEdgePlacement(undefined);
    return;
   }
   const reference=activeEdgePlacement.reference;
   if(!reference){
    const picked=pickAssemblyEdge(doc,at,6/(zoom*PAPER_PX_PER_MM));
    const definition=defaultDimensionDefinition('aligned');
    definition.assemblyEdge=picked;
    const {points:[a,b]}=evaluateDimension(definition,doc);
    setEdgePlacement({...activeEdgePlacement,reference:picked,points:[a,b]});
    onSelect([picked.viewId]);setError('');
    return;
   }
   const definition=defaultDimensionDefinition('aligned');
   definition.assemblyEdge=reference;
   const {points:[a,b]}=evaluateDimension(definition,doc);
   const dx=b[0]-a[0],dy=b[1]-a[1];
   definition.offset=((at[1]-a[1])*dx-(at[0]-a[0])*dy)/Math.hypot(dx,dy);
   definition.origin=at;
   const result=saveDimension(doc,definition);
   commit(result.document,'Добавлен размер ребра сборки',result.ids);
   setEdgePlacement(undefined);
  }catch(error){fail(error);}
 };
 const busyTask=async(task:()=>Promise<void>)=>{const request=++epoch.current;setBusy(true);setError('');try{await task();}catch(e){if(alive.current&&epoch.current===request)fail(e);}finally{if(alive.current&&epoch.current===request)setBusy(false);}};
 const updateLinkedViews=()=>{
  if(!assemblyViewSource||generatingAssemblyView.current||!linkedCount)return;
  generatingAssemblyView.current=true;
  const verify=()=>{
   if(!alive.current||latest.current!==doc||latestAssemblyViewSource.current!==assemblyViewSource){
    throw Error('Сборка или чертёж изменились. Повторите обновление.');
   }
  };
  void busyTask(async()=>{
   try{
    const batch=await refreshAssemblyViews(doc,assemblyViewSource,
     brep=>kernelClient.execute({op:'inspect',brep}),verify);
    verify();
    commit(batch.document,`Обновлено видов: ${batch.count}. Пропущено заблокированных или внешних: ${batch.skipped}.`);
    setReport(batch.warnings);
    setWatchAssemblyLinkDiagnostics(true);
   }finally{generatingAssemblyView.current=false;}
  });
 };
 const generateAssemblyView=(orientation:AssemblyViewOrientation,scale:number,existing?:DrawingEntity,edgeMode:AssemblyViewEdgeMode=assemblyViewEdgeMode(existing?.assemblyView))=>{
  if(!assemblyViewSource||generatingAssemblyView.current)return;
  const source=assemblyViewSource;
  setAssemblyViewDialog(null);
  generatingAssemblyView.current=true;
  void busyTask(async()=>{
   try{
    const verifySource=()=>{
     if(!alive.current||latest.current!==doc||latestAssemblyViewSource.current!==source){
      throw Error('Сборка или лист изменились. Повторите построение вида.');
     }
    };
    const {entity,skipped,exceedsSheet}=await buildAssemblyDrawingView(doc,source,orientation,scale,
     brep=>{verifySource();return kernelClient.execute({op:'inspect',brep});},existing,edgeMode);
    verifySource();
    const next=cloneDrawing(doc),target=activeDrawingSheet(next);
    if(existing)target.entities=target.entities.map(item=>item.id===existing.id?entity:item);
    else target.entities.push(entity);
    commit(next,existing?'Обновлён вид сборки':'Добавлен вид сборки',[entity.id]);
    const warnings:Diagnostic[]=[];
    if(skipped)warnings.push({severity:'warning',code:'assembly-view-missing-bodies',entityId:entity.id,
     message:`Пропущено вхождений без точного тела: ${skipped}`});
    if(exceedsSheet)warnings.push({severity:'warning',code:'assembly-view-overflow',entityId:entity.id,
     message:'Вид сборки выходит за границы листа.'});
    setReport(previous=>[...previous.filter(item=>item.entityId!==entity.id||
     !['assembly-view-missing-bodies','assembly-view-overflow'].includes(item.code)),...warnings]);
   }finally{generatingAssemblyView.current=false;}
  });
 };
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;epoch.current++;controller.current?.abort();}},[]);
 useEffect(()=>()=>{if(image)URL.revokeObjectURL(image)},[image]);
 useEffect(()=>{const handler=(event:KeyboardEvent)=>{
  if(globalThis.document.querySelector('dialog[open]')||event.defaultPrevented)return;
  const target=event.target as HTMLElement;if(target.closest('input,textarea,select,[contenteditable=true]'))return;
  if((event.ctrlKey||event.metaKey)&&['z','y'].includes(event.key.toLowerCase())){event.preventDefault();event.stopImmediatePropagation();event.key.toLowerCase()==='z'?onUndo():onRedo();return;}
  if(event.key==='Delete'&&selection.length){event.preventDefault();event.stopImmediatePropagation();remove();}
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='d'&&selection.length){event.preventDefault();event.stopImmediatePropagation();duplicate();}
  if(event.key==='Escape'&&activeEdgePlacement){event.preventDefault();event.stopImmediatePropagation();setEdgePlacement(undefined);setError('');return;}
  if(event.key==='Escape'&&activeBomPlacement){event.preventDefault();event.stopImmediatePropagation();setBomBalloonPlacement(undefined);return;}
  if(event.key==='Escape'){onSelect([]);setCommand(null);setEdit(null);}
 };window.addEventListener('keydown',handler,true);return()=>window.removeEventListener('keydown',handler,true);});
 const remove=()=>{const next=cloneDrawing(doc);activeDrawingSheet(next).entities=sheet.entities.filter(e=>!selection.includes(e.id));commit(next,'Удалены объекты чертежа',[]);};
 const duplicate=()=>{const next=cloneDrawing(doc);const copies=selected.map(entity=>({...cloneDrawing(entity),id:drawingId(),name:entity.name+' (копия)',x:entity.x+5,y:entity.y+5,leaders:entity.leaders?.map(branch=>({...cloneDrawing(branch),id:drawingId('branch'),points:branch.points.map(([x,y])=>[x+5,y+5] as [number,number])}))}));activeDrawingSheet(next).entities.push(...copies);commit(next,'Созданы копии объектов',copies.map(e=>e.id));};
 const execute=(id:string,input:DrawingCommandInput)=>{
  try{
   let candidate=doc,ids=selection;
   if(['TXT-059','TXT-060','TXT-061','TXT-064','TXT-074'].includes(id)&&!ids.length){candidate=cloneDrawing(doc);const entity=createTextEntity('text','');activeDrawingSheet(candidate).entities.push(entity);ids=[entity.id];}
   const result=executeDrawingCommand(candidate,ids,id,input,context);
   if(JSON.stringify(result.document)!==JSON.stringify(doc))commit(result.document,getDrawingCommand(id)?.label??id,result.selection);else{onSelect(result.selection);setStatus(result.message);setError('');}
   if(result.diagnostics)setReport(result.diagnostics);
   if(id==='TXT-082')setWatchAssemblyLinkDiagnostics(true);
   if(readOnly.has(id)||['TXT-035','TXT-081','TXT-097','TXT-100'].includes(id))setReportText(result.message);
   setCommand(null);
  }catch(e){fail(e);}
 };
 const exportSvg=()=>{try{const text=serializeDrawingSvg(svg());download(new Blob([text],{type:'image/svg+xml'}),sheet.name+'.svg');setStatus('SVG экспортирован: текст остаётся редактируемым');}catch(e){fail(e)}};
 const exportDxf=(mode:'editable'|'compatible'='editable')=>{try{const result=exportDrawingDxf(doc,context,mode);download(new Blob([result.text],{type:'application/dxf'}),sheet.name+'.dxf');setStatus(mode==='editable'?'DXF экспортирован (редактируемые объекты, мм)':'DXF экспортирован (совместимый, мм)');setReport(result.warnings.map(message=>({severity:'warning',code:'dxf-loss',message})));}catch(e){fail(e)}};
 const exportPdf=()=>busyTask(async()=>{const {exportDrawingPdf}=await import('./exchange/pdf');const result=await exportDrawingPdf(svg());download(result.blob,sheet.name+'.pdf');setReport(result.warnings.map(message=>({severity:'warning',code:'pdf-font',message})));setStatus('Векторный PDF с текстом экспортирован');});
 const chooseFile=(mode:Files)=>{fileMode.current=mode;if(file.current){file.current.value='';file.current.accept=mode==='ocr'?'image/png,image/jpeg,image/webp':mode==='outlines'?'.ttf,.otf':mode==='dxf'?'.dxf':mode==='json'?'.json':mode==='table'?'.csv,.tsv,.txt':'.txt,.md';file.current.click();}};
 const handleFile=async(event:React.ChangeEvent<HTMLInputElement>)=>{const uploaded=event.currentTarget.files?.[0];if(!uploaded)return;const mode=fileMode.current;await busyTask(async()=>{
  if(uploaded.size>25*1024*1024)throw new Error('Файл превышает 25 МБ');
  if(mode==='ocr'){setOcrFile(uploaded);setImage(URL.createObjectURL(uploaded));setRecognized('');setConfidence(null);setChoice('eng+rus');setSpecial('ocr');return;}
  if(mode==='outlines'){const {drawingSvgToOutlines}=await import('./exchange/outlines');const result=await drawingSvgToOutlines(svg(),await uploaded.arrayBuffer());download(new Blob([result.text],{type:'image/svg+xml'}),sheet.name+'-контуры.svg');setReport(result.warnings.map(message=>({severity:'warning',code:'font-outline',message})));setSpecial(null);return;}
  const text=await uploaded.text();if(!alive.current||latest.current!==doc)return;
  if(mode==='json'){commit(validateDrawingDocument(JSON.parse(text)),'Импортирован чертёж JSON',[]);return;}
  if(mode==='dxf'){const result=parseDrawingDxf(text,doc);commit(result.document,'Импортированы сущности DXF',[]);setReport(result.warnings.map(message=>({severity:'warning',code:'dxf-import',message})));return;}
  if(mode==='table'){const next=cloneDrawing(doc);const lines=text.replace(/\r\n?/g,'\n').trimEnd().split('\n');const delimiter=text.includes('\t')?'\t':';';const rows=lines.map(line=>line.split(delimiter));const entity=createTextEntity('table','');entity.rows=rows.map(row=>row.map(cell=>[{runs:[{text:cell}]}]));entity.width=150;entity.height=Math.max(12,rows.length*8);activeDrawingSheet(next).entities.push(entity);commit(next,'Импортирована таблица (TSV/CSV с ;)',[entity.id]);return;}
  execute('TXT-083',{text});
 });};
 const openEditor=(id:string,existing?:DrawingEntity)=>{if(existing){setEdit({command:'TXT-003',entity:cloneDrawing(existing),selection:[existing.id]});return;}
  const kind=id==='TXT-005'?'leader':'text';const entity=createTextEntity(kind,'');entity.name=kind==='leader'?'Выноска':'Текст';entity.x=20+sheet.entities.length%8*5;entity.y=20+sheet.entities.length%8*10;
  if(kind==='leader')entity.leaders=[{id:drawingId('branch'),points:[[entity.x-12,entity.y+12],[entity.x,entity.y]],shape:'polyline',arrow:'closed',arrowSize:2,landing:5}];
  setEdit({command:id,entity,selection:[]});
 };
 const open=(id:string,weldOnly=false)=>{
  const definition=getDrawingCommand(id);if(!definition)return;
  setError('');setReportText('');
  if(unavailable[id]){setError(unavailable[id]);return;}
  if(['TXT-001','TXT-002','TXT-005'].includes(id)){openEditor(id);return;}
  if(id==='TXT-003'){if(selected[0])openEditor(id,selected[0]);return;}
  if(id==='TXT-083'){chooseFile('text');return;}
  if(id==='TXT-065'){chooseFile('table');return;}
  if(id==='TXT-087'){exportSvg();return;}if(id==='TXT-088'){void exportPdf();return;}
  if(id==='TXT-089'){setSpecialId(id);setChoice('dxf');setSpecial('outlines');return;}
  if(id==='TXT-090'){setSpecialId(id);setSpecial('outlines');return;}
  if(id==='TXT-092'){chooseFile('ocr');return;}
  if(id==='TXT-093'){setSpecial('review');return;}
  if(fontIds.has(id)){setSpecialId(id);setChoice(id==='TXT-078'?'ru':'Arial');setValue('DejaVu Sans');setSpecial(id==='TXT-078'?'spelling':'font');return;}
  if(nativeIds.has(id)){setSpecialId(id);setChoice(id==='TXT-017'?'vertical':'rtl');setSpecial('native');return;}
  if(id==='TXT-098'){try{setPreview(URL.createObjectURL(new Blob([serializeDrawingSvg(svg())],{type:'image/svg+xml'})));checkDrawing();}catch(e){fail(e)}return;}
  if(['TXT-099','TXT-101'].includes(id)){setReportText('Enter — новая строка; Ctrl+Enter — подтвердить; Escape — отменить черновик. Ctrl+Z / Ctrl+Y — история чертежа; Ctrl+D — копия; Delete — удалить. Модальный редактор удерживает фокус, лист поддерживает выделение рамкой и перенос набора.');return;}
  if(readOnly.has(id)){execute(id,{});return;}
  setCommand({definition,weldOnly});
 };
 const confirmSpecial=()=>{
  if(special==='native'){const next=cloneDrawing(doc);for(const entity of activeDrawingSheet(next).entities.filter(e=>selection.includes(e.id)))entity.overrides=specialId==='TXT-017'?{...entity.overrides,writingMode:choice as 'vertical'|'horizontal'}:{...entity.overrides,direction:choice as 'rtl'|'ltr'};commit(next,'Изменён режим нативной SVG-вёрстки');setSpecial(null);return;}
  if(special==='font'||special==='spelling'){void busyTask(async()=>{const request=epoch.current;const services=await import('./browserServices');if(!alive.current||request!==epoch.current)return;if(special==='spelling'){setReport(await services.checkSpelling(doc,context,choice as 'ru'|'en'));setStatus('Проверка орфографии завершена');}else{setReport(await services.diagnoseFonts(doc));if(specialId==='TXT-041'){if(!alive.current||request!==epoch.current)return;commit(services.applyFontFallback(doc,choice,value),'Сохранена явная подстановка шрифта');}}setSpecial(null);});return;}
  if(special==='ocr'){if(!ocrFile)return;void busyTask(async()=>{const request=epoch.current;const {recognizeDrawingImage}=await import('./exchange/recognition');if(!alive.current||request!==epoch.current)return;controller.current=new AbortController();setProgress(0);const result=await recognizeDrawingImage(ocrFile,choice as 'eng'|'rus'|'eng+rus',setProgress,controller.current.signal);if(!alive.current||request!==epoch.current)return;setRecognized(result.text);setConfidence(result.confidence);setReport(result.warnings.map(message=>({severity:'warning',code:'ocr-review',message})));setSpecial('review');});return;}
  if(special==='review'){execute('TXT-083',{text:recognized});setSpecial(null);return;}
  if(special==='outlines'){if(specialId==='TXT-089'){choice==='import'?chooseFile('dxf'):exportDxf(choice==='compatible'?'compatible':'editable');setSpecial(null);}else{chooseFile('outlines');}return;}
 };
 const addSheet=()=>{const next=cloneDrawing(doc);const id=drawingId('sheet');next.sheets.push({id,name:`Лист ${next.sheets.length+1}`,width:297,height:210,scale:1,entities:[]});next.activeSheetId=id;commit(next,'Добавлен лист',[]);};
 const assemblyViewDisabled=busy||!canProject||!!activeBomPlacement||!!activeEdgePlacement;
 const openAssemblyView=()=>{if(!assemblyViewDisabled)setAssemblyViewDialog({});};
 useEffect(()=>{
  if(!ribbonRequest||lastRibbonRequest.current===ribbonRequest.id)return;
  lastRibbonRequest.current=ribbonRequest.id;
  try{
   // Consume blocked requests as well, so they cannot run after another tool closes.
   if(busy||activeBomPlacement||activeEdgePlacement||globalThis.document.querySelector('dialog[open]')){
    setError('Сначала завершите текущую команду чертежа.');
    return;
   }
   switch(ribbonRequest.action){
    case 'sheet':addSheet();break;
    case 'draft':
     if(canProject)openAssemblyView();
     else setError('Для построения вида нужна сборка с доступной геометрией.');
     break;
    case 'weld':open('TXT-049',true);break;
   }
  }catch(e){fail(e);}
  finally{onRibbonHandled?.(ribbonRequest.id);}
 },[ribbonRequest,onRibbonHandled,busy,activeBomPlacement,activeEdgePlacement,canProject,addSheet,openAssemblyView,open]);
 const addReferenceLine=()=>{const next=cloneDrawing(doc);const entity=createTextEntity('geometry','');entity.name='Опорная линия';entity.x=20;entity.y=80;entity.width=100;entity.height=1;entity.geometry={type:'line',points:[[0,0],[100,0]]};activeDrawingSheet(next).entities.push(entity);commit(next,'Создана опорная линия',[entity.id]);};
 const addDimension=()=>{try{const source=selected.find(e=>e.kind==='geometry'&&e.geometry?.type==='line');if(!source||!geometryLineEndpoints(source))throw new Error('Для размера нужна линия, содержащая ровно две точки');const points=source.geometry!.points!;if(Math.hypot(points[1][0]-points[0][0],points[1][1]-points[0][1])<=0)throw new Error('Для размера нужна линия ненулевой длины');const def=defaultDimensionDefinition('aligned');def.refs=[{entityId:source.id}];const result=saveDimension(doc,def);commit(result.document,'Создан размер опорной линии',result.ids);}catch(e){fail(e)}};
 const addRound=(arc=false)=>{try{const next=cloneDrawing(doc),entity=createTextEntity('geometry','');Object.assign(entity,{name:arc?'Дуга':'Окружность',x:120,y:90,width:40,height:40,paragraphs:[],geometry:arc?{type:'arc',points:[[0,0]],radius:20,startAngle:0,endAngle:90,clockwise:true}:{type:'ellipse'}});activeDrawingSheet(next).entities.push(entity);commit(next,arc?'Создана дуга':'Создана окружность',[entity.id]);}catch(e){fail(e)}};
 const openDimension=(id?:string)=>{setToolMode('dimensions');setDimensionEdit(id);setDimensionRequest(n=>n+1)};

 const filtered=(definition:DrawingCommand)=>!query||`${definition.id} ${definition.label} ${definition.description}`.toLocaleLowerCase().includes(query.toLocaleLowerCase());
 const blockReason=(definition:DrawingCommand)=>unavailable[definition.id]??((definition.requiresSelection||['TXT-009','TXT-084','TXT-097','TXT-102'].includes(definition.id))&&!selection.length&&!['TXT-063','TXT-070','TXT-071'].includes(definition.id)?'Выберите объект на листе':undefined);
 return <div className="drawing-workspace" ref={root} role="region" aria-label="Инструменты текста чертежа">
  <aside className="drawing-toolbox"><nav aria-label="Категория аннотаций"><button onClick={()=>setToolMode('text')} aria-pressed={toolMode==='text'}>Текст</button><button onClick={()=>setToolMode('dimensions')} aria-pressed={toolMode==='dimensions'}>Размеры</button></nav>
   <section aria-label="Спецификация">
    <button type="button" disabled={busy||!selectedBom||!!activeBomPlacement||!!activeEdgePlacement}
     title={selectedBom?BOM_COVERAGE_TITLE:'Выберите одну таблицу спецификации'}
     onClick={()=>{if(selectedBom)setBomCoverage({tableId:selectedBom.id,filter:'all',order:'saved',query:''});}}>
     <ChartNoAxesColumn size={16} aria-hidden="true"/><span>{BOM_COVERAGE_TITLE}</span>
    </button>
   </section>
   <section aria-label="Связи и экспорт">
    <h3>Связи и экспорт</h3>
   <button type="button" disabled={busy||!canProject||!linkedCount||!!activeBomPlacement||!!activeEdgePlacement}
    title="Перестроить все незаблокированные виды текущей сборки на всех листах" onClick={updateLinkedViews}>Обновить связанные виды</button>
   <button type="button" disabled={busy||!!activeBomPlacement||!!activeEdgePlacement}
    onClick={()=>setReview('links')}>{reviewTitles.links}</button>
   <button type="button" disabled={busy||!!activeBomPlacement||!!activeEdgePlacement}
    onClick={()=>setReview('dxf')}>{reviewTitles.dxf}</button>
   </section><div hidden={toolMode!=='text'}><h2>Текст и аннотации</h2><label>Поиск инструмента<input aria-label="Поиск текстовых команд" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Название или TXT-001"/></label><small>{drawingCommands.length} команды · 12 групп</small>
   {drawingCommandGroups.map(group=><section key={group.id} data-drawing-group={group.id}><h3>{group.label}</h3>{group.commands.filter(filtered).map(definition=>{const reason=blockReason(definition);return <button key={definition.id} type="button" data-drawing-command={definition.id} aria-label={`${definition.id} ${definition.label}`} disabled={busy||Boolean(reason)} title={reason??definition.description} onClick={()=>open(definition.id)}><TechnicalIcon kind={definition.icon} size={18}/><span>{definition.label}<small>{definition.id}</small></span>{unavailable[definition.id]&&<span aria-label="Недоступно">⊘</span>}</button>})}</section>)}
  </div><div hidden={toolMode!=='dimensions'}><DimensionTools document={doc} selection={selection} onSelect={onSelect} onChange={(next,label,ids)=>commit(next,label,ids)} onError={fail} onExport={type=>{if(type==='svg')exportSvg();else if(type==='dxf')exportDxf();else void exportPdf()}} onImport={()=>chooseFile('json')} onUndo={onUndo} onRedo={onRedo} openRequest={dimensionRequest} editEntityId={dimensionEdit} onEditorClose={()=>setDimensionEdit(undefined)}/></div></aside>
  <section className="drawing-studio"><div className="drawing-toolbar" aria-label="Команды листа">
   <button onClick={()=>open('TXT-002')}>Текст</button><button onClick={()=>open('TXT-005')}>Выноска</button><button onClick={()=>open('TXT-007')}>Таблица</button><button onClick={insertAssemblyBom} disabled={busy||!assemblyBom.length} title={assemblyBom.length?'Вставить текущий снимок спецификации':'В сборке пока нет вхождений'}>Спецификация сборки</button>
   <button type="button" disabled={busy||!selectedBom||selectedBom.locked||!!activeBomPlacement||!!activeEdgePlacement}
    onClick={()=>{if(selectedBom)setBomRefresh({tableId:selectedBom.id,document:doc,rows:assemblyBom});}}
    title={selectedBom?.locked?'Разблокируйте выбранную спецификацию':selectedBom?'Обновить выбранный снимок из текущей сборки':'Выберите одну таблицу спецификации на текущем листе'}
   >Обновить спецификацию</button><button disabled={busy||!bomTables.length||!!activeBomPlacement||!!activeEdgePlacement}
    title={bomTables.length?'Связать позицию со строкой на листе':'Вставьте спецификацию сборки на этот лист'}
    onClick={()=>setBomBalloonDialog(true)}>{BOM_BALLOON_TITLE}</button>
   <button type="button" disabled={busy||!!bomRowSelectionReason||!!activeBomPlacement||!!activeEdgePlacement}
    aria-label={BOM_BALLOON_SELECT_TITLE} title={bomRowSelectionReason??BOM_BALLOON_SELECT_TITLE}
    style={{padding:'5px 3px'}} onClick={()=>{if(selectedBom){setError('');setBomRowSelection({table:selectedBom,document:doc});}}}
    ><ListChecks size={16} aria-hidden="true" style={{display:'block'}}/></button>

   <button type="button" disabled={busy||!!bomRelinkDisabledReason||!!activeBomPlacement||!!activeEdgePlacement}
    aria-label={BOM_BALLOON_RELINK_TITLE} title={bomRelinkDisabledReason??BOM_BALLOON_RELINK_TITLE}
    onClick={()=>{if(selectedBomBalloon)beginBomRelink(selectedBomBalloon,sheet);}}
    ><Link2 size={16} aria-hidden="true" style={{display:'block'}}/></button>
   <button type="button" disabled={busy||!!bomSourceReason||!!activeBomPlacement||!!activeEdgePlacement}
    aria-label="Перейти к строке спецификации" title={bomSourceReason??'Перейти к строке спецификации'}
    style={{padding:'5px 3px'}} onClick={viewBomSource}><TableProperties size={16} aria-hidden="true" style={{display:'block'}}/></button><button type="button" onClick={openAssemblyView} disabled={assemblyViewDisabled}>Вид сборки</button>
   <button type="button" disabled={busy||!canProject||!selectedAssemblyView||selectedAssemblyView.locked||!!activeBomPlacement||!!activeEdgePlacement}
    onClick={()=>{const view=selectedAssemblyView?.assemblyView;if(view)generateAssemblyView(view.orientation,view.scale,selectedAssemblyView);}}>Обновить вид сборки</button><button type="button" disabled={busy||!canProject||!selectedAssemblyView||selectedAssemblyView.locked||!!activeBomPlacement||!!activeEdgePlacement}
    onClick={()=>{if(selectedAssemblyView&&!selectedAssemblyView.locked)setAssemblyViewDialog({existing:selectedAssemblyView});}}>Настроить вид сборки</button><button type="button" disabled={busy||!canDimensionEdge||!!activeBomPlacement||!!activeEdgePlacement}
    onClick={()=>{setEdgePlacement({mode:'create',sheetId:sheet.id});setError('');}}>Размер ребра сборки</button>
   <button type="button" disabled={busy||!!relinkDisabledReason||!!activeBomPlacement||!!activeEdgePlacement}
    title={relinkDisabledReason}
    onClick={()=>{if(selectedEdgeDimension)beginEdgeRelink(selectedEdgeDimension.id,sheet);}}
    >Перепривязать размер ребра</button><button onClick={addReferenceLine}>Опорная линия</button><button onClick={()=>addRound()}>Окружность</button><button onClick={()=>addRound(true)}>Дуга</button><button onClick={()=>openDimension()}>Размеры</button><button onClick={addDimension} disabled={!selected.some(e=>e.geometry?.type==='line')}>Размер линии</button>
   <button onClick={onUndo} disabled={!historyCount}>Отменить чертёж</button><button onClick={onRedo} disabled={!futureCount}>Повторить чертёж</button><button onClick={duplicate} disabled={!selection.length}>Копия</button><button onClick={remove} disabled={!selection.length}>Удалить текст</button>
   <button onClick={exportSvg}>Экспорт SVG</button><button onClick={()=>exportDxf()}>Экспорт DXF</button><button onClick={()=>void exportPdf()} disabled={busy}>Экспорт PDF</button><button onClick={()=>chooseFile('dxf')}>Импорт DXF</button>
   <button onClick={()=>download(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}),'чертёж.json')}>JSON чертежа</button><button onClick={()=>chooseFile('json')}>Импорт чертежа JSON</button>
  </div>
  <div className="drawing-sheet-tools"><label>Лист<select aria-label="Лист чертежа" value={doc.activeSheetId} onChange={e=>{commit({...doc,activeSheetId:e.target.value},'Выбран лист',[])}}>{doc.sheets.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><button onClick={addSheet}>Добавить лист</button><label>Масштаб вида<input aria-label="Масштаб вида листа" type="number" min="0.01" step="0.1" value={sheet.scale} onChange={e=>{const n=Number(e.target.value);if(n>0&&Number.isFinite(n)){const next=cloneDrawing(doc);activeDrawingSheet(next).scale=n;commit(next,'Изменён масштаб вида')}}}/></label><label>Экран<select aria-label="Масштаб экрана" value={zoom} onChange={e=>setZoom(Number(e.target.value))}>{[.5,.8,1,1.5,2].map(n=><option key={n} value={n}>{Math.round(n*100)}%</option>)}</select></label><span>мм · SVG-лист · {selection.length} выбрано</span></div>
  {error&&<div role="alert" className="drawing-error">{error}<button aria-label="Закрыть ошибку чертежа" onClick={()=>setError('')}>×</button></div>}
  {busy&&<div role="status">{generatingAssemblyView.current?'Построение вида сборки…':
   <>Обработка… {Math.round(progress*100)}% <button onClick={()=>controller.current?.abort()}>Отменить распознавание</button></>}</div>}
  {activeBomPlacement&&<div role="status">Укажите точку выноски на листе
   {activeBomSequence&&activeBomSequenceRow&&<span> · Позиция {activeBomSequenceRow.position} · {activeBomSequence.index+1} из {activeBomSequence.rows.length}
    {activeBomSequenceRow.partName&&` · ${activeBomSequenceRow.partName}`}</span>} {activeBomSequence&&<button type="button" className="drawing-bom-sequence-skip"
    aria-label="Пропустить текущую строку" title="Пропустить текущую строку"
    disabled={busy||!!activeBomSequence.expectedDrawing||activeBomSequence.document!==doc}
    onClick={skipBomSequenceRow}><SkipForward size={14} aria-hidden="true"/></button>} <button type="button" onClick={()=>setBomBalloonPlacement(undefined)}>Отменить размещение</button></div>}
  {activeEdgePlacement&&<div role="status">{activeEdgePlacement.mode==='relink'?'Укажите новое видимое ребро':activeEdgePlacement.reference?'Укажите положение размерной линии':'Укажите видимое ребро вида сборки'} <button type="button" onClick={()=>{setEdgePlacement(undefined);setError('');}}>{activeEdgePlacement.mode==='relink'?'Отменить перепривязку':'Отменить размещение'}</button></div>}
  <DrawingSheet placementEdge={activeEdgePlacement?.mode==='create'?activeEdgePlacement.points:undefined} onPlace={activeEdgePlacement?placeEdgeDimension:activeBomPlacement?placeBomBalloon:undefined} document={doc} context={context} selection={selection} onSelect={onSelect} onChange={(next,label)=>{try{commit(next,label)}catch(e){fail(e)}}} onEdit={id=>{const entity=sheet.entities.find(e=>e.id===id);if(entity){if(entity.assemblyView){if(canProject&&!busy&&!entity.locked)setAssemblyViewDialog({existing:entity});return;}if(entity.bomPosition){setStatus('Позиция связана со строкой спецификации');return;}if(entity.dimension||entity.annotation?.type==='dimension')openDimension(entity.id);else if(entity.kind==='geometry')setGeometryEdit(cloneDrawing(entity));else openEditor('TXT-003',entity)}}} zoom={zoom}/>
  <div role="status" className="drawing-status">{status} · Компоновка и метрики шрифтов приближённые; точное CAD-ядро не подключено.</div>
  <section role="region" aria-label="Проверка чертежа" className="drawing-reports">
   <button onClick={checkDrawing}>Проверить чертёж</button>
   {reportText&&<pre>{reportText}</pre>}
   {reportItems.length?<ul>{reportItems.map(({item,key})=>{
    const targetSheet=isDrawingAssemblyLinkDiagnostic(item)?doc.sheets.find(candidate=>candidate.id===item.sheetId):undefined;
    const edgeIssue=item.code===BROKEN_ASSEMBLY_EDGE_DIMENSION;
    const target=targetSheet?.entities.find(entity=>entity.id===item.entityId);
    const reason=targetSheet&&(edgeIssue?getRelinkBlockReason(doc,targetSheet,target):getBomRelinkBlockReason(targetSheet,target));
    return <li key={key} data-severity={item.severity} data-diagnostic-code={item.code}>
     <button type="button" onClick={()=>showDrawingDiagnostic(item)}>{item.message}{targetSheet&&` · ${targetSheet.name}`}</button>
     {targetSheet&&<button type="button" disabled={busy||!!reason||!!activeEdgePlacement||!!activeBomPlacement} title={reason}
      onClick={()=>showDrawingDiagnostic(item,true)}>{edgeIssue?'Перепривязать размер ребра':BOM_BALLOON_RELINK_TITLE}</button>}
    </li>;
   })}</ul>:<span>Замечаний в текущем отчёте нет</span>}
  </section>
  </section>
  <input ref={file} type="file" hidden aria-label="Файл инструментария чертежа" onChange={e=>void handleFile(e)}/>
  {geometryEdit&&<GeometryEditor entity={geometryEdit} onCancel={()=>setGeometryEdit(null)} onConfirm={entity=>{try{const next=cloneDrawing(doc);activeDrawingSheet(next).entities=sheet.entities.map(e=>e.id===entity.id?entity:e);commit(next,'Изменена геометрия опоры',[entity.id]);setGeometryEdit(null)}catch(e){fail(e);throw e}}}/>}
  {assemblyViewDialog&&<AssemblyDrawingViewDialog existing={assemblyViewDialog.existing?.assemblyView}
    onCancel={()=>setAssemblyViewDialog(null)} onConfirm={(orientation,scale,edgeMode)=>{
     const existing=assemblyViewDialog.existing;
     if(existing&&sheet.entities.find(entity=>entity.id===existing.id)!==existing){
      fail(Error('Вид изменился. Повторите настройку.'));setAssemblyViewDialog(null);return;
     }
     generateAssemblyView(orientation,scale,existing,edgeMode);
    }}/>}
  {bomRefresh&&<Dialog open title="Обновить спецификацию" confirmLabel="Обновить" confirmDisabled={refreshStale||busy}
    onCancel={()=>setBomRefresh(undefined)} onConfirm={refreshBom}>
    <p>Данные текущей сборки заменят содержимое ячеек, включая ручные правки. Отмена сохранит текущую таблицу.</p>
    <p>{bomRefresh.rows.length?'Существующие детали сохранят порядок, а новые добавятся в конец.':'Сборка пуста. После обновления в таблице останется заголовок.'}</p>
    <p>Позиции пересчитываются. Выноска удалённой строки отобразит «?».</p>
    {refreshStale&&<p role="alert">Сборка или чертёж изменились. Закройте диалог и повторите обновление.</p>}
  </Dialog>}
  {bomCoverageTable?.bom&&<Dialog open title={BOM_COVERAGE_TITLE} cancelLabel="Закрыть" onCancel={()=>setBomCoverage(undefined)}
   confirmLabel="Скачать CSV" onConfirm={downloadBomCoverageCsv}>
   <p>{bomCoverageTable.name} · {sheet.name}</p>
   <label>Поиск по позиции или детали <input type="text" aria-label="Поиск по позиции или детали"
    value={bomCoverage?.query??''} disabled={!bomCoverageRows.length}
    onKeyDown={event=>{if(event.key==='Enter')event.preventDefault();}}
    onChange={event=>{const query=event.target.value;setBomCoverage(previous=>previous&&{...previous,query});}}/>
   </label>
   <label><input type="checkbox" checked={coverageFilter==='missing'} disabled={!bomCoverageRows.length}
    onChange={event=>setCoverageFilter('missing',event.target.checked)}/>
    Только строки без видимых позиций
   </label>
   <label><input type="checkbox" checked={coverageFilter==='multiple'} disabled={!bomCoverageRows.length}
    onChange={event=>setCoverageFilter('multiple',event.target.checked)}/>
    Только строки с двумя и более видимыми позициями
   </label>
   <label>Порядок строк <select aria-label="Порядок строк" value={coverageOrder} disabled={!bomCoverageRows.length}
    onChange={event=>{const order=event.target.value as BomCoverageOrder;setBomCoverage(previous=>previous&&{...previous,order});}}>
    <option value="saved">Как в спецификации</option>
    <option value="ascending">Сначала меньше видимых позиций</option>
    <option value="descending">Сначала больше видимых позиций</option>
   </select></label>
   <p role="status">Показано строк: {displayedBomRows.length} из {bomCoverageRows.length} · Без видимых позиций: {uncoveredBomRows.length}</p>
   <button type="button" disabled={busy||!!activeBomPlacement||!!activeEdgePlacement||!displayedBomRows.some(row=>row.count>0)}
    onClick={()=>selectBomCoveragePositions(new Set(displayedBomRows.map(row=>row.id)))}>
    Выбрать позиции показанных строк
   </button>
   <button type="button" disabled={busy||!!activeBomPlacement||!!activeEdgePlacement||!displayedUncoveredRows.length}
    onClick={placeDisplayedUncoveredRows}>Разместить позиции показанных строк без выносок</button>
   {displayedBomRows.length?<div className="drawing-bom-coverage-scroll" role="region" aria-label="Строки и видимые позиции" tabIndex={0}>
    <table className="drawing-bom-coverage">
    <thead><tr>{bomCoverageHeaders.map((name,index)=><th scope="col" key={index}>{name}</th>)}</tr></thead>
    <tbody>{displayedBomRows.map(row=><tr key={row.id}>
     {row.values.map((value,column)=><td key={column}>{value}{column===0&&<><button
      type="button" className="drawing-bom-coverage-action" disabled={busy||!!activeBomPlacement||!!activeEdgePlacement}
      aria-label={`Разместить позицию ${row.position}`} title={`Разместить позицию ${row.position}`}
      onClick={()=>{if(beginBomBalloonPlacement({tableId:bomCoverageTable.id,sourceBodyId:row.id}))setBomCoverage(undefined);}}>
      <MapPinPlus size={14} aria-hidden="true"/>
     </button><button type="button" className="drawing-bom-coverage-action" disabled={!row.count||busy||!!activeBomPlacement||!!activeEdgePlacement}
      aria-label={`Выбрать позиции строки ${row.position}`} title={`Выбрать позиции строки ${row.position}`}
      onClick={()=>selectBomCoveragePositions(new Set([row.id]))}>
      <ListChecks size={14} aria-hidden="true"/>
     </button></>}</td>)}
    </tr>)}</tbody>
    </table>
   </div>:<p>{!bomCoverageRows.length?'В спецификации нет строк'
    :coverageQuery?'Нет строк, соответствующих поиску'
    :coverageFilter==='multiple'?'Нет строк с двумя и более видимыми позициями':'Все строки имеют видимые позиции'}</p>}
  </Dialog>}
  {bomSourceRow&&<Dialog open title="Строка спецификации" cancelLabel="Закрыть" onCancel={closeBomSource}>
   <dl>
    <div><dt>Лист</dt><dd>{sheet.name}</dd></div>
    <div><dt>Таблица</dt><dd>{bomSourceRow.table.name}</dd></div>
    {bomSourceRow.table.rows?.[bomSourceRow.rowIndex]?.map((cell,index)=><div key={index}>
     <dt>{bomCellText(bomSourceRow.table.rows?.[0]?.[index]??[])}</dt>
     <dd style={{whiteSpace:'pre-wrap'}}>{bomCellText(cell)}</dd>
    </div>)}
   </dl>
  </Dialog>}
  {bomRowSelection&&<AssemblyBomBalloonDialog tables={[bomRowSelection.table]}
   mode={{kind:'select',stale:bomRowSelection.document!==doc||!!activeBomPlacement||!!activeEdgePlacement,onChoose:chooseBomRowPositions}}
   onCancel={()=>setBomRowSelection(undefined)}/>}
  {bomRelink&&<AssemblyBomBalloonDialog tables={bomRelink.sheet.entities.filter(entity=>entity.bom?.rows.length)}
   mode={{kind:'relink',sheetName:bomRelink.sheet.name,stale:bomRelink.document!==doc,reference:bomRelink.reference}} onCancel={()=>setBomRelink(undefined)} onChoose={applyBomRelink}/>}
  {bomBalloonDialog&&<AssemblyBomBalloonDialog tables={bomTables} selectedTableId={selected.find(entity=>entity.bom?.rows.length)?.id}
    onCancel={()=>setBomBalloonDialog(false)} onChoose={reference=>{
     if(beginBomBalloonPlacement(reference))setBomBalloonDialog(false);
    }}/>}
  {edit&&<TextEditor entity={edit.entity} styles={doc.styles} onCancel={()=>setEdit(null)} onConfirm={entity=>{try{const result=executeDrawingCommand(doc,edit.selection,edit.command,{entity},context);commit(result.document,edit.command==='TXT-003'?'Изменён текст':'Добавлен текст',result.selection);setEdit(null)}catch(e){fail(e)}}}/>}
  {command&&<CommandDialog key={command.definition.id} command={command.definition} weldOnly={command.weldOnly} document={doc} selection={selection} context={context} onCancel={()=>setCommand(null)} onConfirm={input=>execute(command.definition.id,input)}/>}
  {review&&<DrawingReviewDialog kind={review} doc={doc} context={context} available={canProject}
   close={()=>setReview(null)} locate={(sheetId,id)=>{
    setReview(null);
    if(sheetId===sheet.id)onSelect([id]);
    else commit({...doc,activeSheetId:sheetId},'Выбран лист',[id]);
   }}/>}
  {special&&<Dialog open title={special==='font'?'Шрифты чертежа':special==='spelling'?'Проверка орфографии':special==='native'?'Направление текста':special==='outlines'?(specialId==='TXT-089'?'Обмен DXF / DWG':'Текст в контуры'):'Распознавание и проверка текста'} onCancel={()=>{controller.current?.abort();epoch.current++;setBusy(false);setSpecial(null)}} onConfirm={confirmSpecial} confirmDisabled={busy||(special==='review'&&!recognized.trim())} confirmLabel={special==='ocr'?'Распознать':special==='review'?'Вставить проверенный текст':'ОК'}>
   {error&&<p role="alert">{error}</p>}{busy&&<label>Распознавание <progress aria-label="Прогресс OCR" value={progress} max={1}/></label>}
   {special==='native'&&<><p>Нативная SVG-вёрстка браузера. Метрики/переносы приближённые; экспорт зависит от выбранного движка.</p><label>Направление<select aria-label="Направление текста" value={choice} onChange={e=>setChoice(e.target.value)}>{(specialId==='TXT-017'?[['horizontal','Горизонтально'],['vertical','Вертикально']]:[['ltr','Слева направо'],['rtl','Справа налево']]).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label></>}
   {special==='font'&&<><p>Исходное имя шрифта сохраняется. Проверка системного наличия и выбранная подстановка выводятся в отчёте.</p><label>Исходный шрифт<input aria-label="Исходный шрифт" value={choice} onChange={e=>setChoice(e.target.value)}/></label>{specialId==='TXT-041'&&<label>Подстановка<input aria-label="Шрифт подстановки" value={value} onChange={e=>setValue(e.target.value)}/></label>}</>}
   {special==='spelling'&&<label>Словарь<select aria-label="Язык орфографии" value={choice} onChange={e=>setChoice(e.target.value)}><option value="ru">Русский</option><option value="en">English</option></select></label>}
   {special==='outlines'&&(specialId==='TXT-089'?<><p>DXF в миллиметрах. Редактируемый режим сохраняет окружности, дуги, простые размеры и текстовые таблицы. Для старых программ выберите совместимый режим с линиями и текстом. DWG недоступен без отдельного SDK. Связи и сложное оформление могут быть потеряны — экспорт выдаёт предупреждения.</p><label>Действие<select aria-label="Действие DXF" value={choice} onChange={e=>setChoice(e.target.value)}><option value="dxf">Экспорт DXF</option><option value="compatible">Совместимый DXF R2000</option><option value="import">Импорт DXF</option></select></label></>:<p>Выберите лицензированный TTF/OTF-шрифт для преобразования в SVG-контуры. Оригинальный документ остаётся редактируемым. Поиск и живые поля в копии будут потеряны.</p>)}
   {(special==='ocr'||special==='review')&&<>{image&&<img src={image} alt="Исходник для проверки распознавания" style={{maxWidth:'100%',maxHeight:240}}/>}{special==='ocr'?<label>Язык<select aria-label="Язык OCR" value={choice} onChange={e=>setChoice(e.target.value)}><option value="eng+rus">Русский + English</option><option value="rus">Русский</option><option value="eng">English</option></select></label>:<><p>{confidence!==null?`Уверенность OCR: ${confidence.toFixed(1)}%. `:''}Проверьте символы перед вставкой. Исходник доступен в текущей сессии. При перезагрузке останется только подтверждённый текст.</p><label>Проверенный текст<textarea aria-label="Проверенный текст OCR" rows={8} value={recognized} onChange={e=>setRecognized(e.target.value)}/></label></>}</>}
  </Dialog>}
  {preview&&<Dialog open title="Печатный предпросмотр" onCancel={()=>{URL.revokeObjectURL(preview);setPreview(null)}} onConfirm={()=>{const page=window.open('','_blank');if(page){page.document.write(`<html><title>Чертёж</title><body style="margin:0"><img style="width:100%" src="${preview}"></body></html>`);page.document.close();page.onload=()=>page.print();}}} confirmLabel="Печать"><img src={preview} alt="Предпросмотр листа в физических единицах" style={{width:'100%',maxHeight:'70vh'}}/></Dialog>}
 </div>;
}
