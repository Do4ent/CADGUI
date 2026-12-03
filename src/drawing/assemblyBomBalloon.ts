import {activeDrawingSheet, createTextEntity, drawingId, resolveStyle} from './model';
import type {DrawingDocument, DrawingEntity, DrawingSheetModel, Point2} from './types';

export const BOM_BALLOON_TITLE = 'Позиция спецификации';
export const BOM_BALLOON_RELINK_TITLE = 'Перепривязать позицию спецификации';
export const BOM_BALLOON_SELECT_TITLE = 'Выбрать позиции строки спецификации';

export type BomPositionSelectionScope=
  | {kind:'row';tableId:string;sourceBodyId:string}
  | {kind:'all';tableId:string};

export function createAssemblyBomBalloon(
  document: DrawingDocument, reference: NonNullable<DrawingEntity['bomPosition']>, tip: Point2,
): DrawingEntity {
  const sheet=activeDrawingSheet(document);
  const table=sheet.entities.find(entity=>entity.id===reference.tableId);
  if(!table?.bom?.rows.some(row=>row.sourceBodyId===reference.sourceBodyId)) {
    throw Error('Строка спецификации недоступна на текущем листе');
  }
  const [x,y]=tip;
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>sheet.width||y<0||y>sheet.height) {
    throw Error('Укажите точку выноски на листе');
  }
  const entity=createTextEntity('symbol','',table.styleId);
  const diameter=Math.min(8,sheet.width,sheet.height),radius=diameter/2;
  entity.name=BOM_BALLOON_TITLE;
  entity.width=diameter;
  entity.height=diameter;
  entity.x=Math.max(0,Math.min(sheet.width-diameter,x+(x+12+diameter<=sheet.width?12:-12-diameter)));
  entity.y=Math.max(0,Math.min(sheet.height-diameter,y-12));
  const cx=entity.x+radius,cy=entity.y+radius;
  const dx=x-cx,dy=y-cy,length=Math.hypot(dx,dy);
  const landing:Point2=length>0?[cx+dx/length*radius,cy+dy/length*radius]:[cx+radius,cy];
  entity.overrides={height:Math.min(3.5,diameter*.45),scaleMode:'paper',anchor:'top-left',visible:true,printable:true};
  entity.annotation={type:'balloon',fields:{mode:'bom'}};
  entity.bomPosition={...reference};
  entity.leaders=[{id:drawingId('branch'),points:[[...tip],landing],shape:'polyline',arrow:'closed',arrowSize:2,landing:0}];
  return entity;
}

export function relinkAssemblyBomBalloon(
  document:DrawingDocument,balloonId:string,reference:NonNullable<DrawingEntity['bomPosition']>,
  sheetId=document.activeSheetId,
):DrawingDocument {
  const sheet=document.sheets.find(candidate=>candidate.id===sheetId);
  const balloon=sheet?.entities.find(entity=>entity.id===balloonId);
  if(!sheet||!balloon?.bomPosition)throw Error('Позиция спецификации отсутствует на указанном листе');
  if(balloon.locked)throw Error('Разблокируйте позицию спецификации');
  const table=sheet.entities.find(entity=>entity.id===reference.tableId);
  if(!table?.bom?.rows.some(row=>row.sourceBodyId===reference.sourceBodyId)){
    throw Error('Строка спецификации недоступна на листе позиции');
  }
  if(balloon.bomPosition.tableId===reference.tableId&&balloon.bomPosition.sourceBodyId===reference.sourceBodyId)return document;
  return {...document,activeSheetId:sheetId,sheets:document.sheets.map(candidate=>candidate===sheet
    ?{...sheet,entities:sheet.entities.map(entity=>entity===balloon?{...balloon,bomPosition:{...reference}}:entity)}
    :candidate)};
}

export function countVisibleBomPositions(document:DrawingDocument,sheet:DrawingSheetModel,tableId:string):Map<string,number> {
  const table=sheet.entities.find(entity=>entity.id===tableId);
  const counts=new Map<string,number>(table?.bom?.rows.map(row=>[row.sourceBodyId,0]));
  for(const entity of sheet.entities){
    const reference=entity.bomPosition;
    if(reference?.tableId!==tableId)continue;
    const count=counts.get(reference.sourceBodyId);
    if(count!==undefined&&resolveStyle(document,entity).visible)counts.set(reference.sourceBodyId,count+1);
  }
  return counts;
}

export function assemblyBomRowName(table:DrawingEntity,index:number):string {
  return table.rows?.[index+1]?.[1]?.[0]?.runs.map(run=>run.text).join('')??'';
}
