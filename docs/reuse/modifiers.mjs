import {OcctKernel} from 'occt-old';
import assert from 'node:assert/strict';
const k=await OcctKernel.init();
const box=k.makeBox(20,20,20), edge=k.getSubShapes(box,'edge')[0];
for(const op of ['fillet','chamfer']){
 const result=k[op](box,[edge],2);
 const saved=k.fromBREP(k.toBREP(result));
 const volume=k.getVolume(saved);
 console.log(op,k.isValid(saved),volume);
 assert(k.isValid(saved));
 assert(Math.abs(volume-(op==='fillet'?8000-20*(4-Math.PI):7960))<1e-6);
}
