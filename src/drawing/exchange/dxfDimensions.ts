import {defaultDimensionDefinition} from '../dimensions/defaults';
import {layoutDimension} from '../dimensions/layout';
import {createDimensionEntity} from '../dimensions/operations';
import {createDrawingDocument} from '../model';
import type {DrawingDocument, DrawingEntity, Point2} from '../types';

type Pair = {code: number; value: string};
type Put = (code: number, value: string | number) => void;
type RegisterBlock = (name: string, entity: DrawingEntity) => void;

const radians = Math.PI / 180;
const maxCoordinate = 1e9;
const planarEpsilon = 1e-8;
const importDocument = createDrawingDocument();

const subtract = (a: Point2, b: Point2): Point2 => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Point2, b: Point2) => a[0] * b[0] + a[1] * b[1];
const bounded = (value: number) => Number.isFinite(value) && Math.abs(value) <= maxCoordinate;

export function readDimension(
 record: readonly Pair[],
 height: number,
 warnings: Set<string>,
 decode: (text: string, multiline?: boolean) => string
): DrawingEntity | undefined {
 const get = (code: number) => record.find(pair => pair.code === code)?.value;
 const number = (code: number, fallback = NaN) => {
  const raw = get(code);
  const value = raw === undefined ? fallback : raw.trim() ? Number(raw) : NaN;
  return bounded(value) ? value : NaN;
 };
 const point = (code: number): Point2 | undefined => {
  const x = number(code);
  const y = number(code + 10);
  const z = number(code + 20, 0);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !(Math.abs(z) <= planarEpsilon)) return;
  return [x, height - y];
 };

 const flags = number(70);
 if (!Number.isInteger(flags) || flags < 0 || flags > 255) return;
 const type = flags & ~160; // Bit 32 owns a graphics block. Bit 128 marks user-positioned text.
 if (type !== 0 && type !== 1) return;
 if (number(210, 0) !== 0 || number(220, 0) !== 0 || number(230, 1) !== 1) {
  warnings.add('DIMENSION with a nonstandard extrusion direction is unsupported.');
  return;
 }
 if (type === 0 && number(52, 0) !== 0) {
  warnings.add('DIMENSION with oblique extension lines is unsupported.');
  return;
 }

 const a = point(13);
 const b = point(14);
 const definitionPoint = point(10);
 if (!a || !b || !definitionPoint) return;
 const delta = subtract(b, a);
 const length = Math.hypot(...delta);
 const angle = -(number(50, 0) % 360);
 if (length <= planarEpsilon || (type === 0 && !Number.isFinite(angle))) return;
 const axis: Point2 = type === 1
  ? [delta[0] / length, delta[1] / length]
  : [Math.cos(angle * radians), Math.sin(angle * radians)];
 if (Math.abs(dot(delta, axis)) <= planarEpsilon) return;

 const kind = type === 1 ? 'aligned' : Math.abs(axis[1]) <= planarEpsilon ? 'horizontal'
  : Math.abs(axis[0]) <= planarEpsilon ? 'vertical' : 'rotated';
 const dimension = defaultDimensionDefinition(kind);
 // Horizontal and vertical CADGUI dimensions always use the positive paper axes.
 const normal: Point2 = kind === 'horizontal' ? [0, 1] : kind === 'vertical' ? [-1, 0] : [-axis[1], axis[0]];
 dimension.refs = [{point: a}, {point: b}];
 dimension.axisAngle = kind === 'rotated' ? angle : 0;
 dimension.offset = dot(subtract(definitionPoint, a), normal);
 dimension.textPosition = point(11);
 if (!dimension.textPosition) delete dimension.textPosition;

 const raw = get(1);
 if (raw && raw.length > 100_000) return;
 const manualText = raw ? decode(raw, true) : '';
 if (manualText.trim() && manualText !== '<>') dimension.manualText = manualText;
 try {
  const entity = createDimensionEntity(importDocument, dimension);
  entity.name = 'DXF DIMENSION';
  if (raw && !manualText.trim()) warnings.add('Suppressed DIMENSION text is displayed as its measured value.');
  warnings.add('Imported DIMENSION uses editable point references and default styling. Original associations, dimension styles and text appearance may differ.');
  return entity;
 } catch {
  return;
 }
}

/** Emit native dimensions only when the caller can include their anonymous display blocks. */
export function writeDimension(
 entity: DrawingEntity,
 height: number,
 put: Put,
 doc: DrawingDocument,
 warnings: Set<string>,
 registerBlock?: RegisterBlock
): boolean {
 const dimension = entity.dimension;
 if (!registerBlock || !dimension || !['aligned', 'horizontal', 'vertical', 'rotated'].includes(dimension.kind)
  || dimension.frozen || dimension.assemblyEdge || dimension.groupId || dimension.inspection) return false;

 const defaults = defaultDimensionDefinition(dimension.kind);
 if (dimension.tolerance.type !== 'none'
  || Object.entries(defaults.format).some(([key, value]) => dimension.format[key as keyof typeof defaults.format] !== value)
  || dimension.format.alternateUnit !== undefined
  || Object.entries(defaults.style).some(([key, value]) => dimension.style[key as keyof typeof defaults.style] !== value)
  || (dimension.manualText?.length ?? 0) > 250
  || /[^\x20-\x7e]|[\\{}%]/.test(dimension.manualText ?? '')) return false;

 const sheet = doc.sheets.find(item => item.id === doc.activeSheetId);
 const index = sheet?.entities.indexOf(entity) ?? -1;
 if (index < 0) return false;
 let layout;
 try {
  layout = layoutDimension(entity, doc);
 } catch {
  return false;
 }
 const [a, b] = layout.measurement.points;
 const axis = layout.measurement.axis;
 if (!axis || layout.measurement.value <= planarEpsilon) return false;
 const normal: Point2 = [-axis[1], axis[0]];
 const offset = dimension.offset + dot([entity.x, entity.y], normal);
 const definitionPoint: Point2 = [
  a[0] + axis[0] * dot(subtract(b, a), axis) + normal[0] * offset,
  a[1] + axis[1] * dot(subtract(b, a), axis) + normal[1] * offset
 ];
 const position: Point2 = [layout.text.x, layout.text.y];
 if (![a, b, definitionPoint, position].every(([x, y]) => bounded(x) && bounded(height - y))) return false;

 const block = `*D${index + 1}`;
 registerBlock(block, entity);
 const point = (code: number, [x, y]: Point2) => {
  put(code, x);
  put(code + 10, height - y);
  put(code + 20, 0);
 };
 const aligned = dimension.kind === 'aligned';
 put(0, 'DIMENSION');
 put(100, 'AcDbEntity');
 put(8, '0');
 put(100, 'AcDbDimension');
 put(2, block);
 point(10, definitionPoint);
 point(11, position);
 put(70, (aligned ? 1 : 0) | 32 | (dimension.textPosition ? 128 : 0));
 put(71, 5);
 put(42, layout.measurement.value);
 put(1, dimension.manualText ?? '<>');
 put(3, 'STANDARD');
 put(100, 'AcDbAlignedDimension');
 point(13, a);
 point(14, b);
 // Supply the axis even for aligned dimensions so receivers can project the full length.
 put(50, -Math.atan2(axis[1], axis[0]) / radians);
 if (!aligned) put(100, 'AcDbRotatedDimension');

 if (dimension.refs.some(ref => ref.entityId)) warnings.add('Native DXF DIMENSION uses point references; CADGUI source associations are not retained.');
 warnings.add('Native DXF DIMENSION uses receiver defaults when regenerated; dimension formatting and appearance may differ.');
 return true;
}
