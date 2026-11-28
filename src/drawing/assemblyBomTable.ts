import type {AssemblyBomRow} from '../documents/assemblyBom';
import {layoutText} from './layout';
import {activeDrawingSheet, cloneDrawing, createTextEntity, textParagraphs} from './model';
import type {DrawingDocument, DrawingEntity} from './types';
import {entityBounds} from './render/layout';

export function createAssemblyBomTable(
  document: DrawingDocument, rows: readonly AssemblyBomRow[],
): {entity: DrawingEntity; exceedsSheet: boolean} {
  if (!rows.length) throw Error('В сборке пока нет вхождений.');
  const sheet = activeDrawingSheet(document);
  const entity = createTextEntity('table', '', document.styles[0].id);
  const horizontalMargin = Math.min(10, sheet.width / 10);
  const verticalMargin = Math.min(10, sheet.height / 10);
  Object.assign(entity, {
    name:'Спецификация сборки',
    x:horizontalMargin, y:verticalMargin,
    width:Math.max(96,sheet.width-horizontalMargin*2),
    overrides:{height:3.5,scaleMode:'paper',anchor:'top-left',writingMode:'horizontal',visible:true,printable:true},
  });
  return populateBomTable(document,entity,rows);
}

/** Refresh the selected native table in place, retaining its stable drawing ID. */
export function refreshAssemblyBomTable(
  document: DrawingDocument, tableId: string, rows: readonly AssemblyBomRow[],
): {entity: DrawingEntity; exceedsSheet: boolean} {
  const table = activeDrawingSheet(document).entities.find(entity => entity.id === tableId);
  if (!table || table.kind !== 'table' || !table.bom || table.locked) {
    throw Error('Выберите незаблокированную спецификацию на текущем листе.');
  }
  const current = new Map(rows.map(row => [row.sourceBodyId,row]));
  const ordered: AssemblyBomRow[] = [];
  for (const {sourceBodyId} of table.bom.rows) {
    const row = current.get(sourceBodyId);
    if (row) ordered.push(row);
    current.delete(sourceBodyId);
  }
  ordered.push(...current.values());
  return populateBomTable(document,cloneDrawing(table),ordered);
}

function populateBomTable(
  document: DrawingDocument, entity: DrawingEntity, rows: readonly AssemblyBomRow[],
): {entity: DrawingEntity; exceedsSheet: boolean} {
  const locations = (row: AssemblyBomRow) => row.placements.map(({path,quantity}) =>
    (path.length ? path.join(' / ') : 'Корень сборки') + ' × ' + quantity).join('\n');
  const nameCounts = new Map<string,number>();
  for (const {name} of rows) nameCounts.set(name,(nameCounts.get(name)??0)+1);
  const part = (row: AssemblyBomRow) => [
    row.name,
    ...(nameCounts.get(row.name)!>1 ? [row.sourceBodyId] : []),
    ...(row.available ? [] : ['Исходное тело недоступно']),
  ].join('\n');
  entity.bom = {rows:rows.map(({sourceBodyId},index) => ({sourceBodyId,position:String(index+1)}))};
  entity.rows = [
    ['Поз.','Деталь','Количество','Размещение'],
    ...rows.map((row,index) => [
      String(index+1),part(row),
      String(row.quantity),locations(row),
    ]),
  ].map(row => row.map(textParagraphs));
  // Native tables assign the same height to all rows. Use the tallest wrapped cell.
  const cellWidth = entity.width / 4 - 2;
  let rowHeight = 8;
  let tooWide = cellWidth <= 0;
  for (const row of entity.rows) {
    for (const paragraphs of row) {
      const layout = layoutText({...entity,paragraphs,width:Math.max(1,cellWidth),height:0,columns:undefined},document);
      rowHeight = Math.max(rowHeight,Math.ceil(layout.height + 1));
      tooWide ||= layout.overflow;
    }
  }
  entity.height = rowHeight * entity.rows.length;
  const sheet = activeDrawingSheet(document);
  const bounds = entityBounds(entity,document);
  return {entity,exceedsSheet:tooWide || bounds.x<0 || bounds.y<0 || bounds.right>sheet.width || bounds.bottom>sheet.height};
}
