import {useEffect, useRef, useState} from 'react';
import type {RouteSegment} from './tubeRouteGeometry';

const quarterTurn = Math.PI / 2;
const fullTurn = 2 * Math.PI;
const labelHeight = 22;
type Point = {x: number; y: number};

function previewBounds(segments: RouteSegment[], diameter: number) {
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
  return {
    x: minX - margin,
    y: minY - margin,
    width: maxX - minX + 2 * margin,
    height: maxY - minY + 2 * margin,
  };
}

function segmentCommand({end, arc}: RouteSegment) {
  if (!arc) return `L ${end.x} ${-end.y}`;
  // Flipping Y to display the route reverses the SVG sweep direction.
  return `A ${arc.radius} ${arc.radius} 0 ${Number(Math.abs(arc.sweep) > Math.PI)} ${Number(arc.sweep < 0)} ${end.x} ${-end.y}`;
}

export function TubeRoutePreview({segments, diameter, conflict, clearanceLine, clearanceLabel, selected, onSelectClosest}: {
  segments: RouteSegment[];
  diameter: number;
  conflict?: [number, number];
  clearanceLine?: [Point, Point];
  clearanceLabel?: string;
  selected?: [number, number];
  onSelectClosest?: () => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({width: 300, height: 126});
  const showDimension = Boolean(clearanceLine && clearanceLabel);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !showDimension) return;
    const observer = new ResizeObserver(([{contentRect: {width, height}}]) => {
      if (width > 0 && height > labelHeight) setSize({width, height});
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, [showDimension]);

  const {start} = segments[0];
  const centerline = `M ${start.x} ${-start.y} ${segments.map(segmentCommand).join(' ')}`;
  const {x, y, width, height} = previewBounds(segments, diameter);
  const unitsPerPixel = Math.max(width / size.width, height / (size.height - labelHeight));
  // Fit the route to the area above the label, keeping one model scale on both axes.
  const viewWidth = showDimension ? size.width * unitsPerPixel : width;
  const viewHeight = showDimension ? size.height * unitsPerPixel : height;
  const viewX = x + (width - viewWidth) / 2;
  const viewY = y + (height - viewHeight + (showDimension ? labelHeight * unitsPerPixel : 0)) / 2;

  return <svg ref={svgRef} className="tube-route-preview" role="img" aria-label="Предпросмотр маршрута трубы"
    viewBox={`${viewX} ${viewY} ${viewWidth} ${viewHeight}`} fill="none">
    <g strokeWidth={diameter}>
      <path d={centerline} />
      {conflict?.map(index => {
        const segment = segments[index];
        return <path key={index} data-conflict="true"
          d={`M ${segment.start.x} ${-segment.start.y} ${segmentCommand(segment)}`} />;
      })}
    </g>
    {selected?.map(index => {
      const segment = segments[index];
      return <path key={index} data-selected="true" vectorEffect="non-scaling-stroke"
        d={`M ${segment.start.x} ${-segment.start.y} ${segmentCommand(segment)}`} />;
    })}
    {clearanceLine && clearanceLabel && <ClearanceDimension endpoints={clearanceLine} label={clearanceLabel}
      x={x + width / 2} y={viewY + viewHeight - 7 * unitsPerPixel} scale={unitsPerPixel}
      onSelect={onSelectClosest} />}
  </svg>;
}

function ClearanceDimension({endpoints, label, x, y, scale, onSelect}: {
  endpoints: [Point, Point];
  label: string;
  x: number;
  y: number;
  scale: number;
  onSelect?: () => void;
}) {
  const [first, second] = endpoints;
  const dx = second.x - first.x;
  const dy = second.y - first.y;
  const tickScale = 3 * scale / Math.hypot(dx, dy);
  const tickX = dy * tickScale;
  const tickY = dx * tickScale;
  return <g className={onSelect ? 'tube-clearance-dimension tube-clearance-selectable' : 'tube-clearance-dimension'}
    onClick={onSelect}>
    {onSelect && <line className="tube-clearance-hit-area" x1={first.x} y1={-first.y}
      x2={second.x} y2={-second.y} vectorEffect="non-scaling-stroke" />}
    <line data-testid="tube-clearance-line" x1={first.x} y1={-first.y} x2={second.x} y2={-second.y}
      vectorEffect="non-scaling-stroke" />
    {endpoints.map((point, index) => <line key={index}
      x1={point.x - tickX} y1={-point.y - tickY} x2={point.x + tickX} y2={-point.y + tickY}
      vectorEffect="non-scaling-stroke" />)}
    <text data-testid="tube-clearance-label" x={x} y={y} fontSize={12 * scale} textAnchor="middle">{label}</text>
  </g>;
}
