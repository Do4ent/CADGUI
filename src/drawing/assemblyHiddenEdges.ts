export type ProjectedVertex = [number,number,number];
type Triangle = readonly [ProjectedVertex,ProjectedVertex,ProjectedVertex];
type Interval = [number,number];
type Bounds = {left:number;top:number;right:number;bottom:number};
type ProjectedTriangle = Bounds & {a:ProjectedVertex;b:ProjectedVertex;c:ProjectedVertex;determinant:number};
type TriangleNode = Bounds & {leftChild?:TriangleNode;rightChild?:TriangleNode;triangles?:ProjectedTriangle[]};

export const MAX_OCCLUSION_TRIANGLES = 100_000;
const MAX_OCCLUSION_WORK = 4_000_000;
const intervalEpsilon=1e-12;
const cross=(ax:number,ay:number,bx:number,by:number)=>ax*by-ay*bx;

function bounds(points:readonly ProjectedVertex[]):Bounds {
  return {
    left:Math.min(...points.map(p=>p[0])),top:Math.min(...points.map(p=>p[1])),
    right:Math.max(...points.map(p=>p[0])),bottom:Math.max(...points.map(p=>p[1])),
  };
}

function projectedTriangle([a,b,c]:Triangle):ProjectedTriangle|undefined {
  const determinant=cross(b[0]-a[0],b[1]-a[1],c[0]-a[0],c[1]-a[1]);
  const box=bounds([a,b,c]);
  const size=Math.max(box.right-box.left,box.bottom-box.top);
  if(!size||Math.abs(determinant)<=1e-12*size*size)return;
  if(determinant<0)return {...box,a,b:c,c:b,determinant:-determinant};
  return {...box,a,b,c,determinant};
}

function indexTriangles(triangles:ProjectedTriangle[]):TriangleNode {
  const box=triangles.reduce<Bounds>((result,next)=>({
    left:Math.min(result.left,next.left),top:Math.min(result.top,next.top),
    right:Math.max(result.right,next.right),bottom:Math.max(result.bottom,next.bottom),
  }),{left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity});
  if(triangles.length<=8)return {...box,triangles};
  if(box.right-box.left>=box.bottom-box.top)triangles.sort((a,b)=>a.left+a.right-b.left-b.right);
  else triangles.sort((a,b)=>a.top+a.bottom-b.top-b.bottom);
  const middle=Math.floor(triangles.length/2);
  return {...box,leftChild:indexTriangles(triangles.slice(0,middle)),rightChild:indexTriangles(triangles.slice(middle))};
}

function overlaps(a:Bounds,b:Bounds):boolean {
  return a.left<=b.right&&a.right>=b.left&&a.top<=b.bottom&&a.bottom>=b.top;
}

/** Clip the t interval to a half-plane evaluated at the segment's endpoints. */
function clip(interval:Interval,start:number,end:number):boolean {
  if(start<0&&end<0)return false;
  if(start<0)interval[0]=Math.max(interval[0],start/(start-end));
  if(end<0)interval[1]=Math.min(interval[1],start/(start-end));
  return interval[1]-interval[0]>intervalEpsilon;
}

function hiddenInterval(triangle:ProjectedTriangle,p:ProjectedVertex,q:ProjectedVertex):Interval|undefined {
  const {a,b,c,determinant}=triangle;
  const interval:Interval=[0,1];
  const vertices=[a,b,c,a];
  for(let index=0;index<3;index++){
    const from=vertices[index],to=vertices[index+1];
    const x=to[0]-from[0],y=to[1]-from[1];
    if(!clip(interval,cross(x,y,p[0]-from[0],p[1]-from[1]),cross(x,y,q[0]-from[0],q[1]-from[1])))return;
  }
  const ux=b[0]-a[0],uy=b[1]-a[1],vx=c[0]-a[0],vy=c[1]-a[1];
  const depth=(vertex:ProjectedVertex)=>{
    const x=vertex[0]-a[0],y=vertex[1]-a[1];
    const weightB=cross(x,y,vx,vy)/determinant;
    const weightC=cross(ux,uy,x,y)/determinant;
    return (a[2]-vertex[2])+weightB*(b[2]-a[2])+weightC*(c[2]-a[2]);
  };
  // Mesh and edge coordinates are Float32 source data. Equal-depth edges stay visible.
  const localSpan=Math.max(1,Math.abs(b[2]-a[2]),Math.abs(c[2]-a[2]),Math.abs(p[2]-a[2]),Math.abs(q[2]-a[2]));
  const worldDepth=Math.max(1,Math.abs(a[2]),Math.abs(b[2]),Math.abs(c[2]),Math.abs(p[2]),Math.abs(q[2]));
  const epsilon=1e-7*localSpan+8*Number.EPSILON*worldDepth;
  if(clip(interval,depth(p)-epsilon,depth(q)-epsilon))return interval;
}

/** Return the visible parameter intervals after merging every nearer triangle's coverage. */
export function createAssemblyEdgeOccluder(input:readonly Triangle[]):(p:ProjectedVertex,q:ProjectedVertex)=>Interval[] {
  if(input.length>MAX_OCCLUSION_TRIANGLES)throw Error('Слишком много поверхностей для скрытия рёбер');
  const triangles=input.flatMap(triangle=>{
    const projected=projectedTriangle(triangle);
    return projected?[projected]:[];
  });
  const root=indexTriangles(triangles);
  let work=0;
  const account=()=>{
    if(++work>MAX_OCCLUSION_WORK)throw Error('Скрытие рёбер превышает предел сложности. Выберите режим всех рёбер.');
  };
  return (p,q)=>{
    const box=bounds([p,q]);
    const covered:Interval[]=[];
    const stack=[root];
    while(stack.length){
      account();
      const node=stack.pop()!;
      if(!overlaps(box,node))continue;
      if(node.leftChild)stack.push(node.leftChild);
      if(node.rightChild)stack.push(node.rightChild);
      for(const triangle of node.triangles??[]){
        account();
        if(!overlaps(box,triangle))continue;
        const interval=hiddenInterval(triangle,p,q);
        if(!interval)continue;
        if(interval[0]<=intervalEpsilon&&interval[1]>=1-intervalEpsilon)return [];
        covered.push(interval);
      }
    }
    covered.sort((a,b)=>a[0]-b[0]);
    const visible:Interval[]=[];
    let start=0;
    for(const [low,high] of covered){
      if(low-start>intervalEpsilon)visible.push([start,low]);
      start=Math.max(start,high);
    }
    if(1-start>intervalEpsilon)visible.push([start,1]);
    return visible;
  };
}
