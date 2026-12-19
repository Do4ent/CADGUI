import {Arc,Circle,Dxfier,point3d} from '@tarikjabiri/dxf';
import {createTextEntity,resolveStyle} from '../model';
import {anchorOffset} from '../render/layout';
import type {DrawingDocument,DrawingEntity} from '../types';

type Pair={code:number;value:string};

function degrees(angle:number):number {
 const remainder=angle%360;
 return remainder<0?remainder+360:remainder||0;
}

export function readCurve(
 record:readonly Pair[],height:number,warnings:Set<string>,_decode:(text:string,multiline?:boolean)=>string
):DrawingEntity|undefined {
 const kind=record[0]?.value;
 if(kind!=='CIRCLE'&&kind!=='ARC')return;
 const number=(code:number,fallback=NaN)=>{
  const raw=record.find(pair=>pair.code===code)?.value;
  if(raw===undefined)return fallback;
  const value=raw.trim()?Number(raw):NaN;
  return Math.abs(value)<=1e9?value:NaN;
 };
 const x=number(10),y=number(20),radius=number(40);
 const start=kind==='ARC'?number(50):0,end=kind==='ARC'?number(51):360;
 if(![x,y,radius,start,end].every(Number.isFinite)||radius<=0)return;

 const normal=number(230,1);
 if(number(210,0)!==0||number(220,0)!==0||!(normal===1||normal===-1)||number(30,0)!==0||number(39,0)!==0){
  warnings.add(`DXF ${kind} must lie in the XY plane with zero thickness.`);
  return;
 }

 const diameter=radius*2,paperX=x*normal,paperY=height-y;
 const entity=createTextEntity('geometry');
 Object.assign(entity,{name:`DXF ${kind}`,width:diameter,height:diameter,overrides:{anchor:'top-left'},paragraphs:[]});
 if(kind==='CIRCLE'){
  Object.assign(entity,{x:paperX-radius,y:paperY-radius,geometry:{type:'ellipse'}});
 }else{
  const span=degrees(end-start)||(end!==start?360:0);
  if(span===0)return;
  // With a -Z extrusion the DXF object X axis points along world -X.
  const paperStart=degrees(normal===1?-start:start-180);
  Object.assign(entity,{x:paperX,y:paperY,geometry:{
   type:'arc',radius,startAngle:paperStart,endAngle:paperStart-normal*span,clockwise:normal===-1
  }});
 }
 return entity;
}

export function writeCurve(
 entity:DrawingEntity,height:number,put:(code:number,value:string|number)=>void,doc:DrawingDocument,warnings:Set<string>
):boolean {
 const geometry=entity.geometry;
 if(entity.kind!=='geometry'||!geometry)return false;
 const circle=geometry.type==='ellipse'&&entity.width===entity.height;
 if(!circle&&geometry.type!=='arc')return false;

 const [anchorX,anchorY]=anchorOffset(entity,resolveStyle(doc,entity));
 const [cx,cy]=circle?[entity.width/2,entity.height/2]:geometry.points?.[0]??[0,0];
 const rotation=entity.rotation%360,angle=rotation*Math.PI/180;
 const cos=Math.cos(angle),sin=Math.sin(angle),x=cx+anchorX,y=cy+anchorY;
 const center=point3d(entity.x+x*cos-y*sin,height-(entity.y+x*sin+y*cos),0);
 const radius=circle?entity.width/2:geometry.radius??entity.width/2;
 if(![center.x,center.y,radius].every(Number.isFinite)||radius<=0){
  warnings.add('DXF circle or arc with invalid center or radius omitted.');
  return true;
 }

 let curve:Arc|Circle;
 if(circle)curve=new Circle(center,radius);
 else{
  const start=geometry.startAngle??0,end=geometry.endAngle??360;
  const raw=end-start;
  if(!Number.isFinite(raw)||raw===0){
   warnings.add('DXF arc with invalid or zero sweep omitted.');
   return true;
  }
  if(raw%360===0)curve=new Circle(center,radius);
  else{
   // DXF arcs run counterclockwise about +Z. Reversing the Y coordinate
   // reverses the sweep, so a clockwise paper arc exchanges endpoints.
   const a=degrees(-degrees(start)-rotation),b=degrees(-degrees(end)-rotation);
   if(a===b){
    warnings.add('DXF arc with coincident exported angles omitted.');
    return true;
   }
   curve=geometry.clockwise!==false?new Arc(center,radius,b,a):new Arc(center,radius,a,b);
  }
 }

 const output=new Dxfier();
 curve.dxfy(output);
 for(let i=0;i<output.lines.length;i+=2){
  const code=Number(output.lines[i]);
  // The receiving DXF container owns handle allocation.
  if(code!==5)put(code,output.lines[i+1]);
 }
 return true;
}
