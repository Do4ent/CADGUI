import {Graph,alg} from '@dagrejs/graphlib';
import TinyQueue from 'tinyqueue';
import assert from 'node:assert/strict';
import {orderedSketchBodyFeatures} from './cutGraph.cjs';
function graph(ids,edges){
 const g=new Graph();
 ids.forEach(id=>g.setNode(id));
 edges.forEach(([a,b])=>g.setEdge(a,b));
 return g;
}
function ordered(g,ids){
 const rank=new Map(ids.map((id,i)=>[id,i]));
 const queue=new TinyQueue(g.sources(),(a,b)=>rank.get(a)-rank.get(b));
 const deps=new Map(ids.map(id=>[id,g.predecessors(id).length]));
 const out=[];
 while(queue.length){
   const id=queue.pop();out.push(id);
   for(const next of g.successors(id)){
     deps.set(next,deps.get(next)-1);
     if(!deps.get(next))queue.push(next);
   }
 }
 if(out.length!==ids.length)throw Error('cycle');
 return out;
}
const edges=[['extrude','cut'],['cut','fuse'],['revolve','fuse']];
const ids=['extrude','cut','revolve','fuse'];
const mixed=graph(ids,edges);
assert.deepEqual(ordered(mixed,ids),ids);
mixed.setEdge('fuse','extrude');
assert.throws(()=>ordered(mixed,ids),/cycle/);
assert.equal(alg.findCycles(mixed).length,1);
let seed=41;
const rand=n=>{seed=seed*16807%2147483647;return seed%n;};
let fail=0,validOrderDifferences=0;
for(let trial=0;trial<1000;trial++){
 const cuts=[], fusions=[], e=[], order=[];
 for(let i=0;i<12;i++){
   const id='op'+i;
   const source=()=>rand(4)&&i?'op'+rand(i):'external'+rand(4);
   const a=source(),b=source();
   if(a.startsWith('op'))e.push([a,id]);
   if(a!==b&&rand(2)){
     if(b.startsWith('op'))e.push([b,id]);
     fusions.push({id,bodyId:id,aBodyId:a,bBodyId:b});
   }else cuts.push({id,bodyId:id,targetBodyId:a,depth:3,sketchId:'s'});
   order.splice(rand(i+1),0,id);
 }
 const g=graph(order,e);
 const expected=orderedSketchBodyFeatures({cuts,fusions,derivedFeatureOrder:order}).map(n=>n.feature.id);
 assert.deepEqual(ordered(g,order),expected);
 const valid=graph(expected,e);assert.deepEqual(ordered(valid,expected),expected);if(alg.topsort(valid).join()!==expected.join())validOrderDifferences++;
 if(alg.topsort(g).join()!==expected.join())fail++;
}
console.log({validOrderDifferences,genericSortOrderDifferences:fail,priorityMatches:1000,mixed:'pass',cycle:'pass'});
