import type {CommandKind} from '../../commands/parameterValidation';
import {rotatePrototypePoint, type PrototypeRotation} from '../../documents/prototypeRotation';

type Shape = {size: PrototypeRotation; rotation?: PrototypeRotation; innerRadius?: number};
type Path = {key: string; points: PrototypeRotation[]; bore?: boolean};

const camera = {horizontal: Math.sqrt(1/2), down: Math.sqrt(1/6), up: Math.sqrt(2/3)};
const label = 'Предпросмотр формы';

function boxPaths([width,height,depth]: PrototypeRotation): Path[] {
 const corners: PrototypeRotation[] = Array.from({length:8},(_,corner)=>[
  corner&1 ? width/2 : -width/2,
  corner&2 ? height/2 : -height/2,
  corner&4 ? depth/2 : -depth/2,
 ]);
 // Each coordinate bit changes on exactly one edge from its lower endpoint.
 return corners.flatMap((point,corner)=>[1,2,4].filter(axis=>!(corner&axis)).map(axis=>({
  key:`edge-${corner}-${axis}`,points:[point,corners[corner|axis]],
 })));
}

function roundPaths(radius: number, length: number, bore?: number): Path[] {
 // Round prototype parts lie along the local Z axis in the model viewport.
 const point=(r: number, angle: number, z: number): PrototypeRotation=>[r*Math.cos(angle),r*Math.sin(angle),z];
 const ring=(r: number,z: number)=>Array.from({length:33},(_,i)=>point(r,i*Math.PI/16,z));
 const paths: Path[] = [
  {key:'outer-start',points:ring(radius,-length/2)},
  {key:'outer-end',points:ring(radius,length/2)},
  ...[0,Math.PI/2,Math.PI,3*Math.PI/2].map(angle=>({
   key:`outer-side-${angle}`,points:[point(radius,angle,-length/2),point(radius,angle,length/2)],
  })),
 ];
 if(bore!==undefined)paths.push(
  {key:'bore-start',points:ring(bore,-length/2),bore:true},
  {key:'bore-end',points:ring(bore,length/2),bore:true},
 );
 return paths;
}

/** A fitted wireframe of the local draft shape, independent of the model viewport. */
export function PrimitivePreview({kind,shape}:{kind:CommandKind;shape?:Shape}) {
 const width=240,height=96,padding=10;
 if(!shape)return <figure style={{margin:0}}>
  <figcaption>{label}</figcaption>
  <div style={{minHeight:height,display:'grid',placeItems:'center'}}>Предпросмотр недоступен.</div>
 </figure>;
 const largest=Math.max(...shape.size);
 const size: PrototypeRotation=[shape.size[0]/largest,shape.size[1]/largest,shape.size[2]/largest];
 const paths=kind==='box'?boxPaths(size):roundPaths(size[0]/2,size[1],
  shape.innerRadius===undefined?undefined:shape.innerRadius/largest);
 const projected=paths.map(path=>({...path,points:path.points.map(point=>{
  const [x,y,z]=rotatePrototypePoint(point,shape.rotation);
  return [(x-z)*camera.horizontal,(x+z)*camera.down-y*camera.up];
 })}));
 const all=projected.flatMap(path=>path.points);
 const xs=all.map(point=>point[0]),ys=all.map(point=>point[1]);
 const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const scale=Math.min((width-2*padding)/(maxX-minX),(height-2*padding)/(maxY-minY),1e6);
 const centerX=(minX+maxX)/2,centerY=(minY+maxY)/2;
 return <figure style={{margin:0}}>
  <figcaption>{label}</figcaption>
  <svg role="img" aria-label={label} viewBox={`0 0 ${width} ${height}`}
  width="100%" height={height} fill="none" stroke="currentColor" strokeWidth={1.4}
  style={{display:'block',border:'1px solid var(--line, #8994a3)'}}
  strokeLinejoin="round" strokeLinecap="round">
  {projected.map(path=><polyline key={path.key} data-preview-path={path.key}
   strokeDasharray={path.bore?'3 2':undefined} points={path.points.map(([x,y])=>
    `${(width/2+(x-centerX)*scale).toFixed(2)},${(height/2+(y-centerY)*scale).toFixed(2)}`,
   ).join(' ')}/>)}
  </svg>
 </figure>;
}
