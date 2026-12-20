import {Colors, DxfWriter, LWPolylineFlags, point2d, point3d, Units} from '@tarikjabiri/dxf';
import {sheetMetrics, type SheetParameters} from './sheetParameters';

export function sheetDxf(parameters: SheetParameters): string {
  const {flatLength, bendCenter} = sheetMetrics(parameters);
  const {width} = parameters;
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
  writer.addLine(point3d(bendCenter, 0, 0), point3d(bendCenter, width, 0), {layerName: 'BEND'});
  return writer.stringify();
}
