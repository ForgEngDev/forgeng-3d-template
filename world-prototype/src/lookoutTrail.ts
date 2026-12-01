import type { V3 } from "./contracts.ts";
import type { Terrain } from "./terrain.ts";
import type { BuildingPart } from "../../src/scene/buildingData.ts";

// Search in walking metres. The track joins the forest at its existing endpoint.
// Testing intermediate samples prevents a coarse graph edge jumping a stream
// or a short cliff. The same surface supports the first-person controller.
export function lookoutTrail(start:V3, terrain:Terrain, clearance:(x:number,z:number)=>number) {
  const coarse=findTrail(start,terrain,clearance,24);
  return coarse.length?coarse:findTrail(start,terrain,clearance,12);
}

function findTrail(start:V3,terrain:Terrain,clearance:(x:number,z:number)=>number,step:number):V3[]{
  const west=Math.floor((Math.min(start[0],900)-76)/step)*step;
  const north=Math.floor((Math.min(start[2],-2200)-48)/step)*step;
  const cols=Math.ceil((4000-west)/step)+1,rows=Math.ceil((Math.max(start[2],60)+100-north)/step)+1;
  const count=cols*rows,cache=new Map<number,number>();
  const sample=(x:number,z:number)=>{
    const grid=Number.isInteger(x)&&Number.isInteger(z);
    const key=x+8192*z,known=grid?cache.get(key):undefined;
    if(known!==undefined)return known;
    const y=terrain.surface(x,z);
    const h=y>terrain.waterLevel(x,z)+.65 && clearance(x,z)>2.4?y:NaN;
    if(grid)cache.set(key,h);
    return h;
  };
  function grade(a:V3,b:V3,n:number){
    const run=Math.hypot(b[0]-a[0],b[2]-a[2])/n;
    if(!run)return 0;
    let prev=a[1],maximum=0;
    for(let i=1;i<=n;i++){
      const t=i/n,h=i===n?b[1]:sample(a[0]+(b[0]-a[0])*t,a[2]+(b[2]-a[2])*t);
      maximum=Math.max(maximum,Math.abs(h-prev)/run);
      if(!(maximum<=.36))return Infinity;
      prev=h;
    }
    return maximum;
  }
  const point=(id:number):V3=>{
    const x=west+(id%cols)*step,z=north+Math.floor(id/cols)*step;
    return [x,sample(x,z),z];
  };
  const cost=new Int32Array(count).fill(2147483647), parent=new Int32Array(count).fill(-1);
  const queue:number[][]=[];
  const enqueue=(id:number,g:number,from:number)=>{
    cost[id]=g;parent[id]=from;
    const p=point(id);
    const priority=g+Math.floor(Math.hypot(3392-p[0],-1308-p[2]));
    (queue[priority]??=[]).push(id);
  };
  const col=Math.floor((start[0]-west)/step),row=Math.floor((start[2]-north)/step);
  for(let j=row-1;j<=row+2;j++)for(let i=col-1;i<=col+2;i++){
    if(j<0 || j>=rows || i<0 || i>=cols)continue;
    const id=j*cols+i,p=point(id),run=Math.hypot(p[0]-start[0],p[2]-start[2]);
    if(Number.isFinite(grade(start,p,Math.max(1,Math.ceil(run)))))enqueue(id,Math.ceil(run),-1);
  }
  let best=-1,bestScore=-Infinity;
  const visited=new Uint8Array(count);
  for(let priority=0;priority<queue.length;priority++){
    for(const id of queue[priority]??[]){
      if(visited[id])continue;
      visited[id]=1;
      const a=point(id),distance=Math.hypot(3392-a[0],-1308-a[2]);
      if(distance<1900 && a[2]<80 && a[1]>start[1]+38){
        const normal=terrain.surfaceNormal(a[0],a[2]);
        const score=a[1]-.085*distance;
        if(normal[1]>.95 && score>bestScore){best=id;bestScore=score;}
        if(best===id && score>80+374*terrain.settings.relief)break;
      }
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
        if((i===0 && j===0)||id%cols+i<0||id%cols+i>=cols)continue;
        const next=id+j*cols+i;
        if(next<0||next>=count||visited[next])continue;
        const b=point(next),run=Math.hypot(i,j)*step;
        if(!(Math.abs(b[1]-a[1])<=.36*run))continue;
        const g=grade(a,b,Math.ceil(run/2));
        if(!Number.isFinite(g))continue;
        const proposal=cost[id]+Math.ceil(run*(1+9*g*g));
        if(proposal<cost[next])enqueue(next,proposal,id);
      }
    }
    if(bestScore>80+374*terrain.settings.relief)break;
  }
  if(best<0)return [];
  const path:V3[]=[];
  for(let id=best;id>=0;id=parent[id])path.push(point(id));
  path.push(start);path.reverse();
  // Pull bends into a natural footpath where the entire shortcut is traversable.
  const result=[start];
  for(let i=0;i<path.length-1;){
    let end=Math.min(i+5,path.length-1);
    while(end>i+1){
      const b=path[end],a=path[i],run=Math.hypot(b[0]-a[0],b[2]-a[2]);
      if(grade(a,b,Math.ceil(run))<.31)break;
      end--;
    }
    result.push(path[end]);i=end;
  }
  return result;
}

export function trailBlazes(path:V3[],terrain:Terrain){
  const parts:BuildingPart[]=[];
  let sinceMarker=Infinity;
  for(let i=0;i<path.length-1;i++){
    const a=path[i],b=path[i+1],dx=b[0]-a[0],dz=b[2]-a[2],run=Math.hypot(dx,dz);
    if(run<.5)continue;
    const prev=path[Math.max(0,i-1)], turn=Math.atan2(dx,dz)-Math.atan2(a[0]-prev[0],a[2]-prev[2]);
    if(sinceMarker>=90 || (sinceMarker>32 && Math.cos(turn)<.87)){
      const x=a[0]+1.7*dz/run,z=a[2]-1.7*dx/run,y=terrain.surface(x,z);
      const yaw=Math.atan2(dx,dz),id="ascent-"+i;
      for(const [suffix,lift,width,height,tint] of [
        ["post",.64,.15,1.32,"#78583b"],["white",1.12,.159,.24,"#e3dfc9"],["red",1.12,.165,.09,"#a54034"]
      ] as const){
        parts.push({id:id+suffix,kind:"paving",variant:0,center:[x,y+lift,z],size:[width,height,width],yaw,tint});
      }
      sinceMarker=0;
    }
    sinceMarker+=run;
  }
  return parts;
}
