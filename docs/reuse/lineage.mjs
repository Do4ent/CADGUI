import { OcctKernel as Current } from 'occt-old';
import { OcctKernel as Candidate } from 'occt-wasm';
const old = await Current.init();
const kernel = await Candidate.init();
const box = old.makeBox(20,20,20);
const migrated = kernel.fromBREP(old.toBREP(box));
console.log('old box BREP read by new kernel', kernel.isValid(migrated),kernel.getVolume(migrated));
const source = kernel.makeFace(kernel.makeWire([kernel.makeCircleEdge({x:0,y:0,z:0},{x:0,y:0,z:1},2)]));
const bound = 2147483647;
const extrude = kernel.extrudeWithHistory(source,0,0,10,kernel.subShapeHashes(source,'face',bound),bound);
console.log('extrude provenance', extrude.firstShapeIndexed,extrude.lastShapeIndexed,extrude.edgeGeneratedIndexed,extrude.resultCounts);
const tool = kernel.translate(extrude.result,10,10,15);
const cut = kernel.cutWithHistory(migrated,tool,[...kernel.subShapeHashes(migrated,'face',bound),...kernel.subShapeHashes(tool,'face',bound)],bound);
console.log('cut provenance',cut.modifiedIndexed,cut.generatedIndexed,cut.deletedIndexed,kernel.subShapesIndexed(cut.result,migrated,'face'),kernel.isValid(cut.result),kernel.getVolume(cut.result));
if (!kernel.isValid(migrated) || Math.abs(kernel.getVolume(migrated)-8000)>1e-6 ||
    !kernel.isValid(cut.result) || Math.abs(kernel.getVolume(cut.result)-(8000-20*Math.PI))>1e-6 ||
    !extrude.firstShapeIndexed.length || !extrude.lastShapeIndexed.length ||
    !Object.keys(extrude.edgeGeneratedIndexed).length) throw Error('Invalid migration or lineage');
