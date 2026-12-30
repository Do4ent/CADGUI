import {validateSurface} from './surface';
import {validateStrip} from './sheetStrip';
import {zSheetMetrics,type ZSheetParameters} from './sheetZ';
import {planarTubeMetrics,type PlanarTubeRoute} from './tubeSweep';
import {validateSheet} from './sheetParameters';
import {validateTube} from './tubeParameters';
import type {ExactBody,ExactModelState} from './types';
export type {ExactBody,ExactModelState} from './types';
export const EXACT_KERNEL_VERSION='5.27.0' as const;
export const LEGACY_EXACT_KERNEL_VERSION='5.15.0';
export const MAX_BREP_LENGTH=10_000_000;
export const MAX_EXACT_BODIES=100;
export const MAX_EXACT_DOCUMENT_LENGTH=25_000_000;
export function createExactModelState():ExactModelState{return {version:1,kernel:'occt-wasm',kernelVersion:EXACT_KERNEL_VERSION,units:'mm',bodies:[]};}
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function keys(v:Record<string,unknown>,expected:string[]){if(Object.keys(v).length!==expected.length||expected.some(k=>!Object.hasOwn(v,k)))throw Error('Неподдерживаемые поля точной модели');}
const text=(v:unknown,max:number):v is string=>typeof v==='string'&&!!v.trim()&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v);
function validateZ(value:unknown):ZSheetParameters {
 if(!record(value))throw Error('Некорректный Z-профиль');
 const z=value as ZSheetParameters;
 zSheetMetrics(z);
 return {...z};
}
function validateRoute(value:unknown):PlanarTubeRoute {
 if(!record(value)||!Array.isArray(value.bends))throw Error('Некорректный маршрут трубы');
 const hasGap=Object.hasOwn(value,'minClearance');
 keys(value,['diameter','wall','inlet','bends',...(hasGap?['minClearance']:[])]);
 const minClearance=hasGap?value.minClearance:0;
 if(typeof minClearance!=='number')throw Error('Некорректный минимальный зазор');
 const {diameter,wall,inlet}=value;
 if(typeof diameter!=='number'||typeof wall!=='number'||typeof inlet!=='number')throw Error('Некорректные размеры трубы');
 const bends=Array.from(value.bends,bend=>{
  if(!record(bend))throw Error('Некорректный гиб трубы');
  keys(bend,['radius','angle','straight']);
  const {radius,angle,straight}=bend;
  if(typeof radius!=='number'||typeof angle!=='number'||typeof straight!=='number')throw Error('Некорректные размеры гиба');
  return {radius,angle,straight};
 });
 const route={diameter,wall,inlet,bends,...(minClearance===0?{}:{minClearance})};
 planarTubeMetrics(route);
 return route;
}
export function validateExactModelState(value:unknown):ExactModelState{
 if(!record(value))throw Error('Некорректная точная модель');keys(value,['version','kernel','kernelVersion','units','bodies']);
 const supportedKernelVersion=value.kernelVersion===EXACT_KERNEL_VERSION||value.kernelVersion===LEGACY_EXACT_KERNEL_VERSION;
 if(value.version!==1||value.kernel!=='occt-wasm'||!supportedKernelVersion||value.units!=='mm')throw Error('Неподдерживаемая версия ядра, схемы или единицы точной модели');
 if(!Array.isArray(value.bodies)||value.bodies.length>MAX_EXACT_BODIES)throw Error('Допускается до 100 точных тел');
 const ids=new Set<string>();let total=0;
 const bodies=Array.from(value.bodies,(raw):ExactBody=>{
  if(!record(raw))throw Error('Некорректное точное тело');const hasTube=Object.hasOwn(raw,'tube'),hasSheet=Object.hasOwn(raw,'sheetMetal');
  const hasSurface=Object.hasOwn(raw,'surface');
  const hasStrip=Object.hasOwn(raw,'sheetStrip'),hasZ=Object.hasOwn(raw,'sheetZ'),hasRoute=Object.hasOwn(raw,'tubeRoute');
  if([hasTube,hasSheet,hasSurface,hasStrip,hasZ,hasRoute].filter(Boolean).length>1)throw Error('Телу нельзя назначить два типа параметров');
  if(hasSurface&&value.kernelVersion!==EXACT_KERNEL_VERSION)throw Error('Для поверхности требуется актуальная версия ядра');
  if((hasSheet||hasStrip||hasZ)&&value.kernelVersion!==EXACT_KERNEL_VERSION)throw Error('Для листовой детали требуется актуальная версия ядра');
  keys(raw,['id','name','brep','color','visible',...(hasTube?['tube']:[]),...(hasSheet?['sheetMetal']:[]),...(hasSurface?['surface']:[]),...(hasStrip?['sheetStrip']:[]),...(hasZ?['sheetZ']:[]),...(hasRoute?['tubeRoute']:[])]);
  if((hasTube||hasRoute)&&value.kernelVersion!==EXACT_KERNEL_VERSION)throw Error('Для параметрической трубы требуется актуальная версия ядра');
  if(!text(raw.id,256)||!text(raw.name,200)||!text(raw.brep,MAX_BREP_LENGTH)||!/^\s*(?:DBRep_DrawableShape\s*)?CASCADE Topology V[0-9]+/.test(raw.brep)||typeof raw.color!=='string'||!/^#[\da-f]{6}$/i.test(raw.color)||typeof raw.visible!=='boolean')throw Error('Некорректные поля точного тела или формат BREP');
  if(ids.has(raw.id))throw Error('Повторный идентификатор точного тела');ids.add(raw.id);total+=raw.brep.length;
  if(total>MAX_EXACT_DOCUMENT_LENGTH)throw Error('Точная модель превышает ограничение 25 МБ');
  return {id:raw.id,name:raw.name,brep:raw.brep,color:raw.color,visible:raw.visible,...(hasTube?{tube:validateTube(raw.tube)}:{}),...(hasSheet?{sheetMetal:validateSheet(raw.sheetMetal)}:{}),
   ...(hasSurface?{surface:raw.surface==='snapshot'?'snapshot' as const:validateSurface(raw.surface)}:{}),
   ...(hasStrip?{sheetStrip:validateStrip(raw.sheetStrip)}:{}),...(hasZ?{sheetZ:validateZ(raw.sheetZ)}:{}),...(hasRoute?{tubeRoute:validateRoute(raw.tubeRoute)}:{})};
 });return {...createExactModelState(),bodies};
}
export function upsertExactBody(state:ExactModelState,body:ExactBody):ExactModelState{const next=validateExactModelState(state);const index=next.bodies.findIndex(b=>b.id===body.id);if(index<0)next.bodies.push({...body});else next.bodies[index]={...body};return validateExactModelState(next);}
export function removeExactBodies(state:ExactModelState,ids:readonly string[]):ExactModelState{const next=validateExactModelState(state);next.bodies=next.bodies.filter(b=>!ids.includes(b.id));return next;}
