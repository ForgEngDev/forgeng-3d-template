import type {Road,V3} from "./contracts.ts";
import {WEST,NORTH,MAP_SIZE,CORE_NORTH,CORE_SIZE,Terrain} from "./terrain.ts";

export interface RoadNode {id:string;point:V3}
// Find a dry corridor, then fit a continuous vertical profile to bounded cuts and fills.
export function islandRoad(id:string,starts:RoadNode[],end:RoadNode,t:Terrain,clear:(x:number,z:number)=>boolean):Road|undefined{
  const north=t.originalSurvey?CORE_NORTH:NORTH;
  const cell=64,n=(t.originalSurvey?CORE_SIZE:MAP_SIZE)/cell,count=n*n,limit=Math.min(.079,t.settings.maxRoadGrade);
  const costs=new Float64Array(count).fill(Infinity),parents=new Int32Array(count).fill(-1);
  const sources=new Int32Array(count),height=new Float64Array(count).fill(NaN);
  const [ex,ey,ez]=end.point;
  const coord=(i:number):V3=>[WEST+(i%n+.5)*cell,height[i],north+(Math.floor(i/n)+.5)*cell];
  const sample=(x:number,z:number)=>{
    const h=t.height(x,z);
    if(!clear(x,z))return -Infinity;
    const stage=t.landscape.waterAt(x,z);
    if(Number.isFinite(stage) && stage>t.settings.water+.6)return Math.max(h,stage+4.5);
    return h>t.settings.water+1.2?h:-Infinity;
  };
  function vertex(i:number){
    const p=coord(i);
    if(Number.isNaN(p[1]))p[1]=height[i]=sample(p[0],p[2]);
    return p;
  }
  function edge(a:V3,b:V3){
    if(!Number.isFinite(b[1]))return Infinity;
    const run=Math.hypot(a[0]-b[0],a[2]-b[2]);
    if(!run)return 0;
    // The constructed road samples every 14 m at most. Survey that exact
    // station lattice, including its midpoints, before admitting an A* edge.
    const steps=2*Math.ceil(run/14);
    let cost=0,prev=a[1];
    for(let i=1;i<=steps;i++){
      const v=i/steps,h=i===steps?b[1]:sample(a[0]+(b[0]-a[0])*v,a[2]+(b[2]-a[2])*v);
      const grade=Math.abs(h-prev)*steps/run;
      if(!Number.isFinite(h)||grade>.48)return Infinity;
      cost+=run/steps*(1+grade*grade*40+Math.max(0,grade-limit)*23+8*t.landscape.wetAt(a[0]+(b[0]-a[0])*v,a[2]+(b[2]-a[2])*v));prev=h;
    }
    return cost;
  }
  const heap:{i:number;g:number;f:number}[]=[];
  function push(i:number,g:number,p:number,source:number){
    if(g>=costs[i] || !Number.isFinite(g))return;
    costs[i]=g;parents[i]=p;sources[i]=source;
    const q=coord(i),item={i,g,f:g+Math.hypot(q[0]-ex,q[2]-ez)};
    let j=heap.length;heap.push(item);
    while(j){const k=(j-1)>>1;if(heap[k].f<=item.f)break;heap[j]=heap[k];j=k;}heap[j]=item;
  }
  function pop(){
    const first=heap[0],last=heap.pop()!;
    if(heap.length){let j=0;while(j*2+1<heap.length){let k=j*2+1;
      if(k+1<heap.length&&heap[k+1].f<heap[k].f)k++;
      if(heap[k].f>=last.f)break;heap[j]=heap[k];j=k;}heap[j]=last;}
    return first;
  }
  for(const [s,start] of starts.entries()){
    if(!Number.isFinite(sample(start.point[0],start.point[2])))continue;
    const x=Math.floor((start.point[0]-WEST)/cell),z=Math.floor((start.point[2]-north)/cell);
    for(let j=z-2;j<=z+2;j++)for(let k=x-2;k<=x+2;k++){
      if(j<0||k<0||j>=n||k>=n)continue;
      const i=j*n+k;push(i,edge(start.point,vertex(i)),-1,s);
    }
  }
  let last=-1;
  while(heap.length){
    const {i,g}=pop();if(g!==costs[i])continue;
    const a=vertex(i),col=i%n,row=Math.floor(i/n);
    if(Math.hypot(ex-a[0],ez-a[2])<115 && Number.isFinite(edge(a,end.point))){last=i;break;}
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      if((!dx&&!dy)||col+dx<0||col+dx>=n||row+dy<0||row+dy>=n)continue;
      const k=i+dx+n*dy;if(costs[k]<=g)continue;
      push(k,g+edge(a,vertex(k)),i,sources[i]);
    }
  }
  if(last<0)return;
  const start=starts[sources[last]],path=[end.point];
  for(let i=last;i>=0;i=parents[i])path.push(vertex(i));
  path.push(start.point);path.reverse();
  // Round each corner only when the entire proposed chord stays on dry ground.
  const shape=[path[0]];
  for(let i=1;i<path.length-1;i++){
    const p=path[i],toward=(q:V3):V3=>{const x=p[0]+(q[0]-p[0])*.32,z=p[2]+(q[2]-p[2])*.32;return [x,sample(x,z),z];};
    const a=toward(path[i-1]),b=toward(path[i+1]);
    const previous=shape.at(-1)!;
    if(Number.isFinite(a[1]) && Number.isFinite(edge(previous,a)) &&
       Number.isFinite(edge(a,b)) && Number.isFinite(edge(b,path[i+1])))shape.push(a,b);
    else shape.push(p);
  }
  shape.push(end.point);
  const points:V3[]=[[...shape[0]]],dist=[0];
  for(let i=1;i<shape.length;i++){
    const a=shape[i-1],b=shape[i],run=Math.hypot(b[0]-a[0],b[2]-a[2]);if(run<.01)continue;
    const steps=Math.ceil(run/14);
    for(let j=1;j<=steps;j++){
      const x=a[0]+(b[0]-a[0])*j/steps,z=a[2]+(b[2]-a[2])*j/steps,h=sample(x,z);
      if(!Number.isFinite(h))return;
      points.push([x,h,z]);dist.push(dist.at(-1)!+run/steps);
    }
  }
  const total=dist.at(-1)!;if(Math.abs(start.point[1]-ey)>total*limit)return;
  // Look ahead to rising terrain, preserve both junction elevations, and keep every station above water.
  const profile=points.map(p=>p[1]);
  for(let i=profile.length-2;i>=0;i--)profile[i]=Math.max(profile[i],profile[i+1]-limit*(dist[i+1]-dist[i]));
  let maxGrade=0;
  for(let i=0;i<points.length;i++){
    const low=i?points[i-1][1]-limit*(dist[i]-dist[i-1]):start.point[1];
    const high=i?points[i-1][1]+limit*(dist[i]-dist[i-1]):start.point[1];
    points[i][1]=Math.min(ey+limit*(total-dist[i]),high,Math.max(low,ey-limit*(total-dist[i]),profile[i]));
    if(points[i][1]<=t.waterLevel(points[i][0],points[i][2])+.55)return;
    if(i)maxGrade=Math.max(maxGrade,Math.abs(points[i][1]-points[i-1][1])/(dist[i]-dist[i-1]));
  }
  const bridges:[number,number][]=[];
  for(let i=1;i<points.length-1;i++){
    const [x,,z]=points[i],water=t.landscape.waterAt(x,z);
    if(!Number.isFinite(water) || t.base(x,z)>water+2)continue;
    const a=Math.max(1,i-4),b=Math.min(points.length-2,i+4),last=bridges.at(-1);
    if(last && last[1]+2>=a)last[1]=Math.max(last[1],b);else bridges.push([a,b]);
  }
  return {id,bridges,from:start.id,to:end.id,points,width:8.2,maxGrade};
}
