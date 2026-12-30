import {readCurve,writeCurve} from './dxfCurves';
import {readDimension,writeDimension} from './dxfDimensions';
import {readTable} from './dxfTables';
import {dimensionExportGeometry,flattenCircularArc} from '../dimensions/exchange';
import {defaultDimensionDefinition} from '../dimensions/defaults';
import {evaluateDimension} from '../dimensions/engine';
import {anchorOffset} from '../render/layout';
import type {DrawingDocument,DrawingContext,DrawingEntity,Point2,TextParagraph,TextStyle} from '../types';
import {cloneDrawing,createDrawingDocument,createTextEntity,defaultTextStyle,drawingId,plainText,resolveStyle,runText,validateDrawingDocument} from '../model';

export function serializeDrawingSvg(svg:SVGSVGElement):string {
 const clone=svg.cloneNode(true) as SVGSVGElement;
 clone.querySelectorAll('[data-drawing-ui], [data-drawing-printable="false"], script, foreignObject').forEach(node=>node.remove());
 for(const node of [clone,...Array.from(clone.querySelectorAll('*'))])for(const attr of Array.from(node.attributes)){
  if(/^on/i.test(attr.name)||((attr.name==='href'||attr.name==='xlink:href')&&!attr.value.startsWith('#')))node.removeAttribute(attr.name);
 }
 const box=svg.viewBox.baseVal;
 if(!(box.width>0&&box.height>0))throw new Error('SVG paper viewBox must have positive dimensions');
 clone.setAttribute('xmlns','http://www.w3.org/2000/svg');clone.setAttribute('width',`${box.width}mm`);clone.setAttribute('height',`${box.height}mm`);
 clone.removeAttribute('tabindex');clone.style.removeProperty('box-shadow');clone.style.removeProperty('user-select');
 return '<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(clone);
}

/** DXF strings are encoded as ASCII UTF-16 escapes, never raw group-code newlines. */
export function encodeDxfText(value:string,multiline=false):string {
 let out='';for(let i=0;i<value.length;i++){const code=value.charCodeAt(i),c=value[i];if(c==='\n'&&multiline){out+='\\P';continue;}if(code>=32&&code<=126&&c!=='\\'&&c!=='{'&&c!=='}')out+=c;else out+='\\U+'+code.toString(16).toUpperCase().padStart(4,'0');}return out;
}
export function decodeDxfText(value:string,multiline=false):string {
 let out='';for(let i=0;i<value.length;){if(value.slice(i,i+3)==='\\U+'&&/^[\da-f]{4}$/i.test(value.slice(i+3,i+7))){out+=String.fromCharCode(parseInt(value.slice(i+3,i+7),16));i+=7;}else if(multiline&&value.slice(i,i+2)==='\\P'){out+='\n';i+=2;}else if(multiline&&value[i]==='\\'&&['\\','{','}'].includes(value[i+1])){out+=value[i+1];i+=2;}else out+=value[i++];}return out;
}
type DxfMode = 'compatible' | 'editable';
export type DxfExport={text:string;warnings:string[]};
export type DxfPreflightIssue={entityId:string;sheetId:string;reasons:string[]};
export type DxfPreflight={omitted:DxfPreflightIssue[];degraded:DxfPreflightIssue[]};

export function exportDrawingDxf(doc:DrawingDocument,context:DrawingContext,mode:DxfMode='compatible'):DxfExport {
 return writeDrawingDxf(doc,context,mode);
}

/** Run the same writers as export without retaining DXF group pairs. */
export function preflightDrawingDxf(doc:DrawingDocument,context:DrawingContext,mode:DxfMode='compatible'):DxfPreflight {
 const preflight: DxfPreflight={omitted:[],degraded:[]};
 writeDrawingDxf(doc,context,mode,preflight);
 return preflight;
}

const defaultStyle=defaultTextStyle();
const runStyleKeys=['fontFamily','height','bold','italic','underline','overline','strike','color','tracking','direction'] as const;

function reportTextLoss(style:TextStyle,paragraphs:TextParagraph[],multiline:boolean,report:(reason:string)=>void){
 if(paragraphs.some(p=>p.runs.some(run=>run.field)))report('Связанные поля заменяются вычисленным текстом.');
 if(paragraphs.some(p=>
  (p.align??'left')!=='left'||p.indent||p.firstIndent||p.tabs?.length||(p.list??'none')!=='none'||
  p.runs.some(run=>runStyleKeys.some(key=>run.format?.[key]!==undefined&&run.format[key]!==style[key])
   ||run.script==='super'||run.script==='sub'||run.stack)
 )||style.bold||style.italic||style.underline||style.overline||style.strike||style.tracking||
   style.lineSpacing!==defaultStyle.lineSpacing||style.spaceBefore||style.spaceAfter||style.paragraphAlign!=='left'||
   style.direction!=='ltr'||style.writingMode!=='horizontal'||(multiline&&(style.widthFactor!==1||style.oblique!==0))){
  report('Часть форматирования текста теряется.');
 }
 if(style.fontFamily!==defaultStyle.fontFamily)report('Вместо заданного шрифта используется стандартный шрифт DXF.');
}

function writeDrawingDxf(doc:DrawingDocument,context:DrawingContext,mode:DxfMode,preflight?:DxfPreflight):DxfExport {
 validateDrawingDocument(doc);const sheet=doc.sheets.find(s=>s.id===doc.activeSheetId)!;const pairs:string[]=[];const warnings=new Set<string>();
 const inspected: {entity:DrawingEntity;emitted:boolean;reasons:Set<string>}[]=[];
 let records=0;
 const put=(code:number,value:string|number)=>{
  if(typeof value==='number'&&!Number.isFinite(value))throw new Error('DXF coordinates must be finite');
  const v=String(value);
  if(/[\r\n]/.test(v))throw new Error('Invalid DXF group value');
  if(preflight){if(code===0)records++;}
  else pairs.push(String(code),v);
 };
 const hiddenLineType='BENDCORE_HIDDEN';
 const line=(a:Point2,b:Point2,lineType?:string)=>{put(0,'LINE');put(100,'AcDbEntity');put(8,'0');if(lineType)put(6,lineType);put(100,'AcDbLine');put(10,a[0]);put(20,sheet.height-a[1]);put(30,0);put(11,b[0]);put(21,sheet.height-b[1]);put(31,0);};
 const text=(value:string,x:number,y:number,width:number,rotation:number,style:TextStyle)=>{const multi=value.includes('\n');put(0,multi?'MTEXT':'TEXT');put(100,'AcDbEntity');put(8,'0');put(100,multi?'AcDbMText':'AcDbText');put(10,x);put(20,sheet.height-y);put(30,0);put(40,style.height);if(multi){put(41,Math.max(1,width));put(71,1);}else {put(41,style.widthFactor);put(51,-style.oblique);}put(50,multi?-rotation*Math.PI/180:-rotation);const encoded=encodeDxfText(value,multi);if(multi){for(let i=0;i<encoded.length-250;i+=250)put(3,encoded.slice(i,i+250));put(1,encoded.slice(Math.floor(Math.max(0,encoded.length-1)/250)*250));}else put(1,encoded);put(7,'STANDARD');};
 put(0,'SECTION');put(2,'HEADER');put(9,'$ACADVER');put(1,mode==='editable'?'AC1021':'AC1015');put(9,'$INSUNITS');put(70,4);put(9,'$MEASUREMENT');put(70,1);put(9,'$EXTMIN');put(10,0);put(20,0);put(9,'$EXTMAX');put(10,sheet.width);put(20,sheet.height);put(0,'ENDSEC');
 if(sheet.entities.some(entity=>{
  const style=resolveStyle(doc,entity);
  return style.visible&&style.printable&&!!entity.assemblyView?.hiddenPaths?.length;
 })){
  put(0,'SECTION');put(2,'TABLES');
  put(0,'TABLE');put(2,'LTYPE');put(100,'AcDbSymbolTable');put(70,1);
  put(0,'LTYPE');put(100,'AcDbSymbolTableRecord');put(100,'AcDbLinetypeTableRecord');
  put(2,hiddenLineType);put(70,0);put(3,'Hidden assembly edge');put(72,65);put(73,2);put(40,3);
  put(49,2);put(74,0);put(49,-1);put(74,0);
  put(0,'ENDTAB');put(0,'ENDSEC');
 }
 const blocks = new Map<string,()=>void>();
 const dimensionGraphics=(entity:DrawingEntity,report?:(reason:string)=>void)=>{
   if(!entity.dimension)return;
   const style=resolveStyle(doc,entity);
   try{const result=dimensionExportGeometry(entity,doc);for(const segment of result.segments)line(segment[0],segment[1]);const ds=entity.dimension.style,position=result.layout.text;text(result.layout.label,position.x,position.y,Math.max(1,result.layout.bounds.right-result.layout.bounds.x),position.rotation,{...style,height:ds.textHeight,fontFamily:ds.fontFamily,color:ds.color});if(result.approximated){
    warnings.add('Dimension arcs are tessellated to LINE segments with a 0.01mm target and a 2048-segment limit; filled arrowheads/masks become outlines.');
    report?.('Дуги в графике размера заменяются отрезками.');
   }}
   catch(error){text('⟦ошибка размера⟧',entity.x,entity.y,80,0,style);warnings.add('Dimension could not be evaluated: '+String(error));report?.('Размер не вычисляется. Вместо него выводится надпись об ошибке.');}
 };
 const entityStart=pairs.length;
 put(0,'SECTION');put(2,'ENTITIES');
 for(const entity of sheet.entities){
  const style=resolveStyle(doc,entity);
  const reasons=preflight?new Set<string>():undefined;
  const report=(reason:string)=>reasons?.add(reason);
  if(!style.visible||!style.printable){
   if(reasons){
    if(!style.visible)report('Объект скрыт.');
    if(!style.printable)report('Печать объекта отключена.');
    inspected.push({entity,emitted:false,reasons});
   }
   continue;
  }
  const start=records;
  const rad=entity.rotation*Math.PI/180;
  const world=(p:Point2):Point2=>[entity.x+p[0]*Math.cos(rad)-p[1]*Math.sin(rad),entity.y+p[0]*Math.sin(rad)+p[1]*Math.cos(rad)];
  let usesGeometryAnchor=false;
  if(entity.dimension){
   const registerDimension=(name:string,item:DrawingEntity)=>blocks.set(name,()=>dimensionGraphics(item,report));
   if(mode!=='editable'||!writeDimension(entity,sheet.height,put,doc,warnings,registerDimension)){
    dimensionGraphics(entity,report);
    warnings.add('Dimensions become static text and lines; DIMENSION semantics, associativity and exact text anchoring are not retained.');
    report('Размер заменяется линиями и текстом. Редактирование размера и привязки теряются.');
   }else if(entity.dimension.refs.some(ref=>ref.entityId)){
    report('Редактируемый размер сохраняет точки. Связи с исходными объектами теряются.');
   }
  }else if(entity.assemblyView){
   for(const [a,b] of entity.assemblyView.paths)line(world(a),world(b));
   for(const [a,b] of entity.assemblyView.hiddenPaths??[])line(world(a),world(b),hiddenLineType);
   warnings.add('Assembly drawing views become static projected lines.');
   report('Вид сборки заменяется линиями. Связь со сборкой теряется.');
  }else if(entity.kind==='geometry'){
   if(mode==='editable'&&writeCurve(entity,sheet.height,put,doc,warnings)){
    usesGeometryAnchor=true;
    if(reasons&&records===start)report('Круг или дуга не записывается из-за некорректного центра, радиуса или угла.');
   }else if(entity.geometry?.type==='line'){
    const points=entity.geometry.points||[[0,0],[entity.width,entity.height]];
    for(let i=1;i<points.length;i++)line(world(points[i-1]),world(points[i]));
    if(points.length<2)report('У линии меньше двух точек.');
    if(points.length>2)report('Ломаная заменяется отдельными отрезками.');
   }else if(entity.geometry?.type==='rect'){
    const points:Point2[]=[[0,0],[entity.width,0],[entity.width,entity.height],[0,entity.height],[0,0]];
    for(let i=1;i<points.length;i++)line(world(points[i-1]),world(points[i]));
    report('Прямоугольник заменяется отдельными отрезками.');
   }else if(entity.geometry?.type==='arc'||entity.geometry?.type==='ellipse'&&entity.width===entity.height){
    const def=defaultDimensionDefinition(entity.geometry.type==='arc'?'arc-length':'radius');
    def.refs=[{entityId:entity.id}];
    const m=evaluateDimension(def,doc);
    for(const segment of flattenCircularArc(m.center!,m.radius!,m.startAngle??0,m.endAngle??360))line(segment[0],segment[1]);
    warnings.add('Circles/arcs become tessellated LINE segments (0.01mm target, 2048-segment limit), not exact ARC/CIRCLE entities.');
    usesGeometryAnchor=true;
    report('Круг или дуга заменяется отрезками с целевой точностью 0,01 мм и пределом 2048 отрезков.');
   }else{
    warnings.add('Ellipse geometry is omitted by the LINE/TEXT/MTEXT exchange subset.');
    report(entity.geometry?.type==='ellipse'?'Некруглый эллипс не поддерживается при экспорте DXF.':'У геометрического объекта нет поддерживаемого контура.');
   }
  }else if(entity.kind==='table'&&entity.rows?.length){
   const rows=entity.rows.map(row=>row.map(cell=>cell.map(p=>p.runs.map(r=>runText(r,doc,context)).join('')).join('\n')));
   const rh=entity.height/rows.length, cols=rows[0].length;
   const grid=(local:boolean)=>{
    const point=(x:number,y:number):Point2=>local?[x,sheet.height+y]:world([x,y]);
    rows.forEach((row,ri)=>{
     const cw=entity.width/Math.max(1,row.length);
     row.forEach((value,ci)=>{
      const x=ci*cw,y=ri*rh;
      const a=point(x,y),b=point(x+cw,y),c=point(x+cw,y+rh),d=point(x,y+rh);
      line(a,b);line(b,c);line(c,d);line(d,a);
      const p=point(x+1,y+style.height);
      text(value,p[0],p[1],cw-2,local?0:entity.rotation,style);
     });
    });
   };
   const cellWidth=entity.width/cols;
   const editableGrid=mode==='editable'&&!entity.bom&&entity.rotation===0
    &&Math.abs(entity.x)<=1e9&&Math.abs(sheet.height-entity.y)<=1e9
    &&rh>0&&rh<=1e9&&cellWidth>0&&cellWidth<=1e9
    &&cols>0&&rows.length<=1000&&cols<=1000&&rows.length*cols<=10000
    &&rows.every(row=>row.length===cols&&row.every(value=>encodeDxfText(value,true).length<=250));
   if(reasons){
    const cellParagraphs=entity.rows.flat(2);
    reportTextLoss(style,cellParagraphs,editableGrid||rows.some(row=>row.some(value=>value.includes('\n'))),report);
    if(!rows.some(row=>row.length))report('В таблице нет ячеек для экспорта.');
   }
   if(editableGrid){
    const name='*T'+(blocks.size+1);
    blocks.set(name,()=>grid(true));
    put(0,'ACAD_TABLE');put(100,'AcDbEntity');put(8,'0');put(100,'AcDbBlockReference');put(2,name);
    put(10,entity.x);put(20,sheet.height-entity.y);put(30,0);
    put(100,'AcDbTable');put(11,1);put(21,0);put(31,0);put(91,rows.length);put(92,cols);
    for(const row of rows)put(141,rh);
    for(let i=0;i<cols;i++)put(142,cellWidth);
    for(const row of rows)for(const value of row){
     put(171,1);put(173,0);put(174,0);put(175,1);put(176,1);put(145,0);put(170,1);put(140,style.height);
     const encoded=encodeDxfText(value,true);
     put(301,'CELL_VALUE');put(90,4);put(1,encoded);put(300,'');put(302,encoded);put(304,'ACVALUE_END');
    }
    warnings.add('ACAD_TABLE preserves plain cell values only. Fields and formatting are flattened. Some viewers require compatible DXF.');
   }else{
    grid(false);
    if(rows.some(row=>row.length)){
     report(entity.bom
      ?'Спецификация заменяется линиями и текстом. Связи с деталями теряются.'
      :'Таблица заменяется линиями и текстом. Структура ячеек теряется.');
    }
    warnings.add(entity.bom?'BOM exported as static text and lines. Keep the native drawing for links and use CSV for parts data.':'Tables become independent text and lines; cell semantics are not retained.');
   }
  }else {
   const value=plainText(entity,doc,context);
   if(entity.annotation){
    warnings.add('Engineering symbols become static text; symbol geometry and semantic references are not retained.');
    report('Обозначение заменяется текстом. Графика обозначения и его связи теряются.');
   }
   if(entity.bomPosition)report('Номер позиции сохраняется как текст. Связь со спецификацией теряется.');
   if(reasons)reportTextLoss(style,entity.kind==='table'&&entity.rows?entity.rows.flat(2):entity.paragraphs,value.includes('\n'),report);
   if(entity.columns)report('Разбиение текста на колонки не сохраняется.');
   if(entity.arc)report('Размещение текста по дуге не сохраняется.');
   text(value,entity.x,entity.y,entity.width,entity.rotation,style);
  }
  if(reasons&&records>start&&!entity.dimension){
   if(style.frame!=='none'||style.mask)report('Рамка или маска объекта не сохраняется.');
   if(style.color!==defaultStyle.color)report('Цвет заменяется стандартным цветом DXF.');
   if(style.layer!==defaultStyle.layer)report('Объект переносится на стандартный слой DXF.');
   if(entity.reference)report('Ссылка на другой объект не сохраняется.');
   if(!usesGeometryAnchor&&anchorOffset(entity,style).some(offset=>offset!==0)){
    report('Выравнивание объекта заменяется точкой вставки.');
   }
  }
  for(const branch of entity.leaders||[]){
   const points=branch.points.map(point=>[...point] as Point2);
   const model=context.modelItems.find(item=>item.id===branch.attachment?.modelItemId);
   if(model&&points.length)points[0]=[model.pos[0],model.pos[1]];
   for(let i=1;i<points.length;i++)line(points[i-1],points[i]);
   warnings.add('Leaders become polylines of LINE entities; arrowheads, curves and associations are not retained.');
   report('Выноска заменяется отдельными отрезками.');
   if(branch.arrow!=='none'||branch.landing>0)report('Стрелка или полка выноски не сохраняется.');
   if(branch.shape!=='polyline'&&points.length>=3)report('Кривая выноски заменяется ломаной.');
   if(branch.attachment?.entityId||branch.attachment?.modelItemId)report('Привязка выноски не сохраняется.');
  }
  if(reasons)inspected.push({entity,emitted:records>start,reasons});
  if(entity.paragraphs.some(p=>p.runs.some(r=>r.field)))warnings.add('Linked fields are exported as evaluated static text.');
  if(entity.paragraphs.some(p=>p.runs.some(r=>r.format||r.script||r.stack))||style.bold||style.italic||style.frame!=='none'||style.mask||entity.arc||entity.columns)warnings.add('Rich formatting, frames, masks, columns and arc placement are flattened in DXF.');
  if(style.anchor!=='top-left'&&style.anchor!=='baseline-left')warnings.add('Text anchor alignment is reduced to an insertion point in DXF.');
 }
 if(blocks.size){
  const entities=pairs.splice(entityStart);
  put(0,'SECTION');put(2,'BLOCKS');
  for(const [name,render] of blocks){
   put(0,'BLOCK');put(100,'AcDbEntity');put(8,'0');put(100,'AcDbBlockBegin');put(2,name);put(70,1);
   put(10,0);put(20,0);put(30,0);put(3,name);put(1,'');
   render();
   put(0,'ENDBLK');put(100,'AcDbEntity');put(8,'0');put(100,'AcDbBlockEnd');
  }
  put(0,'ENDSEC');
  for(const value of entities)pairs.push(value);
 }
 if(preflight){
  for(const item of inspected){
   if(item.emitted&&item.reasons.size===0)continue;
   const issues=item.emitted?preflight.degraded:preflight.omitted;
   issues.push({entityId:item.entity.id,sheetId:sheet.id,reasons:[...item.reasons]});
  }
  for(const inactive of doc.sheets){
   if(inactive===sheet)continue;
   for(const entity of inactive.entities){
    preflight.omitted.push({entityId:entity.id,sheetId:inactive.id,reasons:['Объект находится на другом листе. В DXF записывается только активный лист.']});
   }
  }
  return {text:'',warnings:[]};
 }
 warnings.add('DXF exports the active sheet in millimetres; fonts, colors and layers use receiver defaults. TEXT baselines may differ from SVG glyph placement.');if(doc.sheets.length>1)warnings.add('Only the active sheet is exported.');put(0,'ENDSEC');put(0,'EOF');return {text:pairs.join('\r\n')+'\r\n',warnings:[...warnings]};
}

type Pair={code:number;value:string};
export function parseDrawingDxf(source:string,baseDoc?:DrawingDocument):{document:DrawingDocument;warnings:string[]} {
 if(source.length>20_000_000)throw new Error('DXF exceeds 20 MB limit');
 if(source.includes('\0')||source.startsWith('AutoCAD Binary DXF')||/^AC10\d\d/.test(source))throw new Error('Binary DXF/DWG is unsupported; provide an ASCII DXF file');
 const lines=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n');while(lines.at(-1)==='')lines.pop();if(lines.length%2)throw new Error('Malformed DXF group pair');
 const pairs:Pair[]=[];for(let i=0;i<lines.length;i+=2){if(!/^\s*\d{1,4}\s*$/.test(lines[i]))throw new Error('Invalid DXF group code');pairs.push({code:Number(lines[i]),value:lines[i+1]});}
 if(!pairs.some(p=>p.code===0&&p.value==='SECTION')||pairs.at(-1)?.code!==0||pairs.at(-1)?.value!=='EOF')throw new Error('Not a complete ASCII DXF document');
 const warnings=new Set<string>(),doc=baseDoc?cloneDrawing(baseDoc):createDrawingDocument();if(baseDoc)validateDrawingDocument(doc);
 let sheet=doc.sheets.find(s=>s.id===doc.activeSheetId)!;
 if(sheet.entities.some(e=>e.bom||e.bomPosition)){
  sheet={...sheet,id:drawingId('sheet'),name:'DXF',entities:[],scale:1};
  doc.sheets.push(sheet);doc.activeSheetId=sheet.id;
  warnings.add('Imported to a separate sheet to preserve the native BOM and its linked positions.');
 }else sheet.entities=[];
 let entities=false,found=false,width=sheet.width,height=sheet.height;let units:number|undefined;
 const records:Pair[][]=[];let record:Pair[]=[];
 for(let i=0;i<pairs.length;i++){const p=pairs[i];if(p.code===9&&p.value==='$INSUNITS')units=Number(pairs[i+1]?.value);
 if(p.code===9&&p.value==='$EXTMAX'){const x=pairs.slice(i+1,i+4).find(p=>p.code===10),y=pairs.slice(i+1,i+4).find(p=>p.code===20);if(x)width=Number(x.value);if(y)height=Number(y.value);}
 if(p.code===0&&p.value==='SECTION'){entities=pairs[i+1]?.value==='ENTITIES';if(entities)found=true;continue;}
 if(p.code===0&&p.value==='ENDSEC'){if(entities&&record.length)records.push(record);record=[];entities=false;continue;}
 if(entities&&(p.code!==2||record.length)){if(p.code===0){if(record.length)records.push(record);record=[];}record.push(p);}}
 if(!found)throw new Error('DXF has no ENTITIES section');if(units!==undefined&&units!==0&&units!==4)throw new Error('Only millimetre DXF units are supported; convert source units before import');if(units!==4)warnings.add('Missing/unitless DXF units interpreted as millimetres.');
 if(!(Number.isFinite(width)&&width>0&&width<=1e6&&Number.isFinite(height)&&height>0&&height<=1e6)){width=sheet.width;height=sheet.height;warnings.add('Invalid DXF extents ignored; original paper dimensions retained.');}sheet.width=width;sheet.height=height;
 if(!doc.styles.some(s=>s.id==='default'))doc.styles.push(defaultTextStyle());
 for(const record of records){const kind=record[0]?.value;const get=(code:number,fallback='')=>record.find(p=>p.code===code)?.value??fallback;const number=(code:number,fallback=0)=>{const value=Number(get(code,String(fallback)));if(!Number.isFinite(value)||Math.abs(value)>1e9)throw new Error(`Invalid ${kind} numeric group ${code}`);return value;};
  if(kind==='CIRCLE'||kind==='ARC'||kind==='DIMENSION'||kind==='ACAD_TABLE'){
   const read=kind==='DIMENSION'?readDimension:kind==='ACAD_TABLE'?readTable:readCurve;
   const entity=read(record,height,warnings,decodeDxfText);
   if(entity)sheet.entities.push(entity);
   else warnings.add(`Unsupported DXF entity ${kind} omitted.`);
  }else if(kind==='TEXT'||kind==='MTEXT'){
   let raw=(kind==='MTEXT'?record.filter(p=>p.code===3).map(p=>p.value).join(''):'')+get(1);if(kind==='MTEXT'&&/\\[A-OQ-TV-Za-z]|[{}]/.test(raw.replace(/\\U\+[\da-f]{4}/gi,'')))warnings.add('Unsupported MTEXT formatting retained as literal text; full CAD text formatting is not supported.');
   const value=decodeDxfText(raw,kind==='MTEXT');if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))throw new Error('DXF text contains unsupported control characters');const entity=createTextEntity('text',value);entity.name='DXF '+kind;entity.x=number(10);entity.y=height-number(20);entity.rotation=kind==='MTEXT'?-number(50)*180/Math.PI:-number(50);const textHeight=number(40,3.5);if(textHeight<=0)throw new Error('DXF text height must be positive');entity.height=textHeight*Math.max(1,value.split('\n').length)*1.2;entity.width=kind==='MTEXT'?number(41,80):Math.max(textHeight,[...value].length*textHeight*.6);entity.overrides={height:textHeight,anchor:kind==='TEXT'?'baseline-left':'top-left'};if(kind==='TEXT'){const widthFactor=number(41,1);if(widthFactor<=0)throw new Error('DXF width factor must be positive');entity.overrides.widthFactor=widthFactor;entity.overrides.oblique=-number(51);}if(entity.width<=0)throw new Error('DXF text width must be positive');sheet.entities.push(entity);
  }else if(kind==='LINE'){const x=number(10),y=height-number(20),end:Point2=[number(11)-x,height-number(21)-y];const entity=createTextEntity('geometry');Object.assign(entity,{name:'DXF LINE',x,y,width:Math.max(.1,Math.abs(end[0])),height:Math.max(.1,Math.abs(end[1])),geometry:{type:'line',points:[[0,0],end]},paragraphs:[]});sheet.entities.push(entity);
  }else warnings.add(`Unsupported DXF entity ${kind||'unknown'} omitted.`);
 }
 if(baseDoc&&!sheet.entities.length&&baseDoc.sheets.find(s=>s.id===baseDoc.activeSheetId)?.entities.length)
  throw new Error('В DXF нет поддерживаемых объектов. Исходный лист сохранён. '+[...warnings].join(' '));
 validateDrawingDocument(doc);warnings.add('Imported subset: TEXT, MTEXT, LINE, CIRCLE, ARC, supported DIMENSION and ACAD_TABLE records. Original CAD styles, references, handles and annotation semantics are not reconstructed.');return {document:doc,warnings:[...warnings]};
}
