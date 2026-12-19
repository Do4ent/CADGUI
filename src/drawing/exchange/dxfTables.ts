import {createTextEntity, textParagraphs} from '../model';
import type {DrawingEntity, TextParagraph} from '../types';

type Pair = {code: number; value: string};

const maxGridAxis = 1000;
const maxCells = 10000;
const maxCoordinate = 1e9;
const invalidControl = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/;
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

function groupNumber(groups: readonly Pair[], code: number, fallback = NaN): number {
  const values = groups.filter(group => group.code === code);
  if (!values.length) return fallback;
  const raw = values[0].value.trim();
  const number = Number(raw);
  return values.length === 1 && decimal.test(raw) && Math.abs(number) <= maxCoordinate ? number : NaN;
}

function readSizes(groups: readonly Pair[], code: number, count: number): number[] | undefined {
  const sizes = groups.filter(group => group.code === code).map(group => groupNumber([group], code));
  return sizes.length === count && sizes.every(size => size > 0) ? sizes : undefined;
}

function readCellText(cell: readonly Pair[]): string | undefined {
  // Recent DXF files may store both the raw value and its display text.
  const display = cell.filter(group => group.code === 302);
  if (display.length) return display.length === 1 ? display[0].value : undefined;

  // Older writers use group 2 or 3 for continuation chunks and end with group 1.
  const legacy = cell.filter(group => group.code >= 1 && group.code <= 3);
  if (legacy.length && (legacy.at(-1)?.code !== 1 || legacy.slice(0, -1).some(group => group.code === 1))) {
    return undefined;
  }
  return legacy.map(group => group.value).join('');
}

/** Import the 2D text grid from an ACAD_TABLE entity's original group pairs. */
export function readTable(
  record: readonly Pair[], height: number, warnings: Set<string>,
  decode: (text: string, multiline?: boolean) => string,
): DrawingEntity | undefined {
  const block = record.findIndex(group => group.code === 100 && group.value.trim() === 'AcDbBlockReference');
  const table = record.findIndex(group => group.code === 100 && group.value.trim() === 'AcDbTable');
  if (block < 0 || table <= block) return undefined;

  const insertion = record.slice(block + 1, table);
  const x = groupNumber(insertion, 10);
  const y = height - groupNumber(insertion, 20);
  const entityGroups = record.slice(0, table);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  if (groupNumber(insertion, 30, 0) !== 0 ||
      groupNumber(entityGroups, 210, 0) !== 0 ||
      groupNumber(entityGroups, 220, 0) !== 0 ||
      groupNumber(entityGroups, 230, 1) !== 1) {
    warnings.add('Non-planar ACAD_TABLE placement is unsupported.');
    return undefined;
  }

  const firstCell = record.findIndex((group, index) => index > table && group.code === 171);
  if (firstCell < 0) return undefined;
  const header = record.slice(table + 1, firstCell);
  const rowCount = groupNumber(header, 91);
  const columnCount = groupNumber(header, 92);
  if (!Number.isInteger(rowCount) || rowCount < 1 || rowCount > maxGridAxis ||
      !Number.isInteger(columnCount) || columnCount < 1 || columnCount > maxGridAxis ||
      rowCount * columnCount > maxCells) return undefined;

  const rowSizes = readSizes(header, 141, rowCount);
  const columnSizes = readSizes(header, 142, columnCount);
  if (!rowSizes || !columnSizes) return undefined;
  const dx = groupNumber(header, 11, 1);
  const dy = groupNumber(header, 21, 0);
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0) ||
      groupNumber(header, 31, 0) !== 0) return undefined;

  const cells: Pair[][] = [];
  for (let index = firstCell; index < record.length; index++) {
    const group = record[index];
    if (group.code === 171) cells.push([]);
    if (cells.length > rowCount * columnCount) return undefined;
    cells[cells.length - 1].push(group);
  }
  if (cells.length !== rowCount * columnCount) return undefined;
  if (cells.some(cell => groupNumber(cell, 171) !== 1 ||
      groupNumber(cell, 173, 0) !== 0 || groupNumber(cell, 175, 1) > 1 ||
      groupNumber(cell, 176, 1) > 1 || cell.some(group => group.code === 340 || group.code === 344))) {
    warnings.add('ACAD_TABLE cells with merges, blocks or linked fields are unsupported.');
    return undefined;
  }

  const rows: TextParagraph[][][] = [];
  const losses = new Set<string>();
  for (const [index, cell] of cells.entries()) {
    const raw = readCellText(cell);
    if (raw === undefined) return undefined;
    const value = decode(raw, true);
    if (value.length > 1000000 || invalidControl.test(value)) return undefined;
    if (/\\(?:[^P\\{}]|$)|[{}]/.test(raw.replace(/\\(?:U\+[\da-f]{4}|[\\{}])/gi, ''))) {
      losses.add('Unsupported ACAD_TABLE text formatting retained as literal cell text.');
    }
    const paragraphs = textParagraphs(value);
    const textHeight = groupNumber(cell, 140);
    if (textHeight > 0) {
      for (const paragraph of paragraphs) paragraph.runs[0].format = {height: textHeight};
    }
    if (index % columnCount === 0) rows.push([]);
    rows[rows.length - 1].push(paragraphs);
  }

  if (rowSizes.some(size => size !== rowSizes[0]) || columnSizes.some(size => size !== columnSizes[0])) {
    losses.add('Uneven ACAD_TABLE row heights or column widths were replaced with a uniform grid.');
  }
  losses.add('ACAD_TABLE was imported as editable text cells. Original table styles, cell alignment, rotation, autofit, value types and drawing references are not reconstructed.');
  for (const loss of losses) warnings.add(loss);

  return {
    ...createTextEntity('table'),
    name: 'DXF ACAD_TABLE',
    x, y,
    width: columnSizes.reduce((sum, size) => sum + size, 0),
    height: rowSizes.reduce((sum, size) => sum + size, 0),
    rotation: dy === 0 && dx > 0 ? 0 : -Math.atan2(dy, dx) * 180 / Math.PI,
    overrides: {anchor: 'top-left'},
    paragraphs: [],
    rows,
  };
}
