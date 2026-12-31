import type {Sketch,SketchSolveResult} from './types';
// The two orthonormal projections are shared by both solvers and diagnostics.
export function constraintAxes(angle = 0): [[number, number], [number, number]] {
  const radians = angle * Math.PI / 180;
  const cos = Math.abs(angle) === 90 ? 0 : Math.cos(radians);
  const sin = Math.abs(angle) === 180 ? 0 : Math.sin(radians);
  return [[cos, sin], [-sin, cos]];
}

export function projectedTerms(a: string, b: string, [u, v]: [number, number]): [string, number, number][] {
  return [[b, 0, u], [b, 1, v], [a, 0, -u], [a, 1, -v]];
}

type Equation={value:number;gradient:number[]};
/** Damped Gauss–Newton on geometric residuals. A fresh analytic Jacobian is
 * evaluated each iteration; reported DOF comes from its numerical row rank. */
export function solveNonlinearSketch(s:Sketch):SketchSolveResult{
 const frame=constraintAxes(s.constraintAngle);
 const n=s.points.length*2,index=new Map(s.points.map((p,i)=>[p.id,i*2])),initial=s.points.flatMap(p=>[p.x,p.y]);let x=[...initial],singular=false;
 const equations=(v:number[]):Equation[]=>{const rows:Equation[]=[];const linear=(terms:[string,number,number][],target:number)=>{const gradient=Array(n).fill(0);for(const[id,axis,k]of terms)gradient[index.get(id)!+axis]+=k;rows.push({gradient,value:gradient.reduce((sum,k,i)=>sum+k*v[i],0)-target});};const distance=(a:string,b:string)=>{const ia=index.get(a)!,ib=index.get(b)!,dx=v[ib]-v[ia],dy=v[ib+1]-v[ia+1],length=Math.hypot(dx,dy),gradient=Array(n).fill(0);if(length<1e-12){singular=true;return{value:length,gradient};}gradient[ia]-=dx/length;gradient[ia+1]-=dy/length;gradient[ib]+=dx/length;gradient[ib+1]+=dy/length;return{value:length,gradient};};const equal=(a:string,b:string,c:string,d:string)=>{const one=distance(a,b),two=distance(c,d);rows.push({value:one.value-two.value,gradient:one.gradient.map((v,i)=>v-two.gradient[i])});};const direction=(a:string,b:string)=>{const ia=index.get(a)!,ib=index.get(b)!,dx=v[ib]-v[ia],dy=v[ib+1]-v[ia+1],length2=dx*dx+dy*dy,gradient=Array(n).fill(0);if(length2<1e-20){singular=true;return{value:0,gradient,zero:true};}gradient[ia]=dy/length2;gradient[ia+1]=-dx/length2;gradient[ib]=-dy/length2;gradient[ib+1]=dx/length2;return{value:Math.atan2(dy,dx),gradient,zero:false};};for(const c of s.constraints){if(c.kind==='angle'){const one=direction(c.a,c.b),two=direction(c.c,c.d),raw=two.value-one.value-c.value*Math.PI/180;rows.push({value:one.zero||two.zero?1:Math.atan2(Math.sin(raw),Math.cos(raw)),gradient:two.gradient.map((v,i)=>v-one.gradient[i])});}else if(c.kind==='tangent'){const one=direction(c.center,c.point),two=direction(c.point,c.other),angle=two.value-one.value;rows.push({value:one.zero||two.zero?1:Math.cos(angle),gradient:two.gradient.map((v,i)=>-Math.sin(angle)*(v-one.gradient[i]))});}else if(c.kind==='fixed'){linear([[c.pointId,0,1]],c.x);linear([[c.pointId,1,1]],c.y);}else if(c.kind==='distance'){const row=distance(c.a,c.b);rows.push({...row,value:row.value-c.value});}else if(c.kind==='equal-length')equal(c.a,c.b,c.c,c.d);else for(const axis of c.kind==='coincident'?[0,1]:[c.kind==='horizontal'||c.kind==='dy'?1:0])linear(projectedTerms(c.a,c.b,frame[axis]),c.kind==='dx'||c.kind==='dy'?c.value:0);}if(s.geometry?.kind==='arc')equal(s.geometry.center,s.geometry.start,s.geometry.center,s.geometry.end);if(s.geometry?.kind==='mixed')for(const edge of s.geometry.segments)if(edge.kind==='arc')equal(edge.center,edge.start,edge.center,edge.end);return rows;};
 const norm=(r:Equation[])=>r.reduce((sum,e)=>sum+e.value*e.value,0),maximum=(r:Equation[])=>Math.max(0,...r.map(e=>Math.abs(e.value)));
 let rows=equations(x),lambda=1e-5;
 for(let iter=0;iter<250&&maximum(rows)>1e-8;iter++){
  const a=Array.from({length:n},()=>Array(n+1).fill(0));for(const r of rows)for(let i=0;i<n;i++){a[i][n]-=r.gradient[i]*r.value;for(let j=0;j<n;j++)a[i][j]+=r.gradient[i]*r.gradient[j];}for(let i=0;i<n;i++)a[i][i]+=lambda;
  for(let col=0;col<n;col++){let pivot=col;for(let i=col+1;i<n;i++)if(Math.abs(a[i][col])>Math.abs(a[pivot][col]))pivot=i;[a[col],a[pivot]]=[a[pivot],a[col]];const d=a[col][col];if(Math.abs(d)<1e-25)continue;for(let j=col;j<=n;j++)a[col][j]/=d;for(let i=0;i<n;i++)if(i!==col){const factor=a[i][col];for(let j=col;j<=n;j++)a[i][j]-=factor*a[col][j];}}
  const next=x.map((v,i)=>v+a[i][n]);if(next.some(v=>!Number.isFinite(v)||Math.abs(v)>1e6)){lambda*=10;continue;}const candidate=equations(next);if(norm(candidate)<norm(rows)){x=next;rows=candidate;lambda=Math.max(1e-14,lambda/4);}else lambda=Math.min(1e20,lambda*10);
 }
 const basis:number[][]=[];for(const row of rows){const a=[...row.gradient];for(let pass=0;pass<2;pass++)for(const b of basis){const d=a.reduce((sum,v,i)=>sum+v*b[i],0);for(let i=0;i<n;i++)a[i]-=d*b[i];}const length=Math.hypot(...a);if(length>1e-9)basis.push(a.map(v=>v/length));}const residual=maximum(rows),inconsistent=residual>1e-8||x.some(v=>!Number.isFinite(v)||Math.abs(v)>1e6),rank=basis.length,dof=n-rank;
 return{status:inconsistent?'inconsistent':dof?'under-constrained':'fully-constrained',dof,rank,residual,redundant:rows.length-rank,points:s.points.map((p,i)=>({id:p.id,x:x[i*2],y:x[i*2+1]})),...(inconsistent?{message:singular?'Совпадающие точки не задают направление положительного расстояния; разнесите точки':'Решатель нелинейных ограничений не сошёлся; проверьте совместимость ограничений'}:{})};
}
