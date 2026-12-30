import {stripMetrics, type StripParameters} from './sheetStrip';
import {Colors, DxfWriter, LWPolylineFlags, point2d, point3d, Units} from '@tarikjabiri/dxf';
import {zSheetMetrics, type ZSheetParameters} from './sheetZ';
import {sheetMetrics, type SheetParameters} from './sheetParameters';

export function sheetDxf(parameters: SheetParameters): string {
  const {flatLength, bendCenter} = sheetMetrics(parameters);
  return flatDxf(parameters.width, flatLength, [bendCenter]);
}

export function zSheetDxf(parameters: ZSheetParameters): string {
  const {flatLength, bendCenters} = zSheetMetrics(parameters);
  return flatDxf(parameters.width, flatLength, bendCenters);
}

export function stripDxf(parameters: StripParameters): string {
  const {flatLength, bendCenters} = stripMetrics(parameters);
  return flatDxf(parameters.width, flatLength, bendCenters);
}

function flatDxf(width: number, flatLength: number, centers: number[]): string {
  const writer = new DxfWriter();
  writer.setUnits(Units.Millimeters);
  writer.addLayer('CUT', Colors.White);
  writer.addLayer('BEND', Colors.Cyan);
  writer.addLWPolyline([
    {point: point2d(0, 0)},
    {point: point2d(flatLength, 0)},
    {point: point2d(flatLength, width)},
    {point: point2d(0, width)},
  ], {layerName: 'CUT', flags: LWPolylineFlags.Closed});
  for (const bendCenter of centers) writer.addLine(point3d(bendCenter, 0, 0), point3d(bendCenter, width, 0), {layerName: 'BEND'});
  return writer.stringify();
}
