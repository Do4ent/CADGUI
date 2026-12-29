import type {RouteSegment} from './tubeRouteGeometry';

const quarterTurn = Math.PI / 2;
const fullTurn = 2 * Math.PI;

function previewViewBox(segments: RouteSegment[], diameter: number) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const include = (x: number, y: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, -y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, -y);
  };

  for (const {start, end, arc} of segments) {
    include(start.x, start.y);
    include(end.x, end.y);
    if (!arc) continue;
    const startAngle = Math.atan2(start.y - arc.center.y, start.x - arc.center.x);
    // Endpoints alone miss the extrema of arcs crossing a cardinal angle.
    for (let quadrant = 0; quadrant < 4; quadrant++) {
      const angle = quadrant * quarterTurn;
      const travel = (angle - startAngle) * Math.sign(arc.sweep);
      const distance = (travel % fullTurn + fullTurn) % fullTurn;
      if (distance <= Math.abs(arc.sweep)) {
        include(arc.center.x + arc.radius * Math.cos(angle), arc.center.y + arc.radius * Math.sin(angle));
      }
    }
  }

  const margin = diameter / 2 + 0.06 * Math.max(maxX - minX, maxY - minY);
  return [minX - margin, minY - margin, maxX - minX + 2 * margin, maxY - minY + 2 * margin].join(' ');
}

function segmentCommand({end, arc}: RouteSegment) {
  if (!arc) return `L ${end.x} ${-end.y}`;
  // Flipping Y to display the route reverses the SVG sweep direction.
  return `A ${arc.radius} ${arc.radius} 0 ${Number(Math.abs(arc.sweep) > Math.PI)} ${Number(arc.sweep < 0)} ${end.x} ${-end.y}`;
}

export function TubeRoutePreview({segments, diameter, conflict}: {
  segments: RouteSegment[];
  diameter: number;
  conflict?: [number, number];
}) {
  const {start} = segments[0];
  const centerline = `M ${start.x} ${-start.y} ${segments.map(segmentCommand).join(' ')}`;
  return <svg className="tube-route-preview" role="img" aria-label="Предпросмотр маршрута трубы"
    viewBox={previewViewBox(segments, diameter)} fill="none" strokeWidth={diameter}>
    <path d={centerline} />
    {conflict?.map(index => {
      const segment = segments[index];
      return <path key={index} data-conflict="true"
        d={`M ${segment.start.x} ${-segment.start.y} ${segmentCommand(segment)}`} />;
    })}
  </svg>;
}
