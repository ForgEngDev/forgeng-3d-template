import type {V3,World} from "./contracts.ts";
import {airportDevelopmentClearance} from "./islandAir.ts";
import {inDistrict} from "./districtFootprint.ts";
import {employmentFrontier,metroBand,metroCentre} from "./metroZoning.ts";
import {lakeReserveAt} from "./peninsulaLake.ts";
import {Terrain} from "./terrain.ts";
import {inside} from "./math.ts";
import {corridorDistance} from "./woodland.ts";

export const growthUses=["Stambeno proširenje","Mešoviti kvart uz stanicu","Radionice i gradski servisi"] as const;
export const growthColors=["#e4cdaa","#c8b5c3","#b6b1a1"];
export interface GrowthPlan {west:number;north:number;step:number;cols:number;rows:number;uses:Uint8Array; hectares:number[]}

/** Strategic land allocations for the next phase. Trace reachable land from the
 * existing street ends. The network search cannot jump a ridge, railway or A1. */
export function planPeninsulaGrowth(w:World):GrowthPlan|undefined{
  const r=w.region,blocks=r?.peninsulaBlocks;
  if(!r||!blocks?.length)return;
  const districts=new Set(blocks.map(b=>b.district)),towns=r.settlements??[],airfields=r.airports?.airports??[];
  const points=blocks.flatMap(b=>b.polygon);
  const step=32,west=Math.floor((Math.min(...points.map(p=>p[0]))-800)/step)*step,north=Math.floor((Math.min(...points.map(p=>p[1]))-800)/step)*step;
  const cols=Math.ceil((Math.max(...points.map(p=>p[0]))+800-west)/step),rows=Math.ceil((Math.max(...points.map(p=>p[1]))+800-north)/step);
  const stations=r.islandRail?.stations.filter(s=>districts.has(s.id))??[];
  const barriers=corridorDistance([...r.roads.filter(rd=>rd.motorway||rd.id.startsWith("ring-ramp")),
    ...(r.islandRail?.lines??[]).map(l=>({points:l.points,width:25})),
    ...(r.transit?.reaches??[]).map(reach=>({points:reach.track,width:15})),...r.trails.map(path=>({points:path,width:5}))],48);
  const occupiedRoad=corridorDistance([...w.roads,...r.roads.filter(rd=>!rd.motorway)],32);
  const regional=corridorDistance(r.roads.filter(rd=>rd.id.startsWith("island-link-regional-")),142);
  const t=new Terrain(w.settings,[]).enableCache(),size=rows*cols;
  const ground=new Float32Array(size),usable=new Uint8Array(size),built=new Uint8Array(size),uses=new Uint8Array(size);
  const hemi=step/2,cellRadius=hemi*Math.SQRT2;
  for(const {polygon} of blocks){
    const xs=polygon.map(p=>p[0]),zs=polygon.map(p=>p[1]);
    const left=Math.floor((Math.min(...xs)-west)/step),right=Math.floor((Math.max(...xs)-west)/step);
    const top=Math.floor((Math.min(...zs)-north)/step),bottom=Math.floor((Math.max(...zs)-north)/step);
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      if(inside([west+(i+.5)*step,north+(j+.5)*step],polygon))built[i+j*cols]=1;
    }
  }
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const k=i+j*cols,x=west+(i+.5)*step,z=north+(j+.5)*step,h=ground[k]=t.base(x,z);
    if(h<t.waterLevel(x,z)+4||t.landscape.wetAt(x,z)>.1||lakeReserveAt(r.peninsulaLake,x,z)||
      airportDevelopmentClearance(airfields,x,z,45)||barriers(x,z)<cellRadius+3)continue;
    let dry=true;
    for(const dx of [-hemi,hemi])for(const dz of [-hemi,hemi]){
      const y=t.base(x+dx,z+dz);
      if(y<t.waterLevel(x+dx,z+dz)+3||Math.abs(h-y)>hemi*.18||t.landscape.wetAt(x+dx,z+dz)>.1||
        lakeReserveAt(r.peninsulaLake,x+dx,z+dz)||airportDevelopmentClearance(airfields,x+dx,z+dz,45))dry=false;
    }
    if(!dry)continue;
    usable[k]=1;
    if(!built[k] && (occupiedRoad(x,z)<cellRadius+2 || towns.some(c=>inDistrict(c,x,z,cellRadius))))built[k]=1;
  }
  // A regional link can start at a city junction and end kilometres away on
  // the other bank. Only actual district street junctions seed urban growth.
  const nodes=new Map<string,V3>(),prefixes=[...districts].map(id=>id+"-");
  for(const rd of r.roads){
    if(!prefixes.some(prefix=>rd.id.startsWith(prefix)))continue;
    nodes.set(rd.from,rd.points[0]);nodes.set(rd.to,rd.points.at(-1)!);
  }
  // Grid distances include changes of level; diagonal corner cutting across
  // protected cells is excluded. Existing blocks can be crossed along their
  // established network and are masked out of the resulting allocations.
  function access(seeds:V3[],radius:number){
    const costs=new Float32Array(size).fill(Infinity),queue:number[]=[];
    for(const [x,,z] of seeds){
      const i=Math.floor((x-west)/step),j=Math.floor((z-north)/step);
      for(let dj=-2;dj<=2;dj++)for(let di=-2;di<=2;di++){
        const col=i+di,row=j+dj,k=col+row*cols;
        if(col<0||row<0||col>=cols||row>=rows||!usable[k])continue;
        const ex=west+(col+.5)*step,ez=north+(row+.5)*step,d=Math.hypot(ex-x,ez-z);
        if(d>60||d>=costs[k]||barriers((ex+x)/2,(ez+z)/2)<6)continue;
        costs[k]=d;queue.push(k);
      }
    }
    for(let head=0;head<queue.length;head++){
      const k=queue[head],i=k%cols,j=Math.floor(k/cols);
      for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[-1,1],[1,-1]]){
        const ni=i+di,nj=j+dj,n=nj*cols+ni;
        if(ni<0||nj<0||ni>=cols||nj>=rows||!usable[n]||di&&dj&&(!usable[k+di]||!usable[k+dj*cols]))continue;
        const length=di&&dj?step*Math.SQRT2:step,rise=Math.abs(ground[k]-ground[n]);
        if(rise>.12*length)continue;
        const distance=costs[k]+length+3*rise;
        if(distance>=costs[n]-.01||distance>radius)continue;
        costs[n]=distance;queue.push(n);
      }
    }
    return costs;
  }
  const street=access([...nodes.values()],680),rail=access(stations.map(s=>s.access),640);
  const centre=r.sites?.length?metroCentre(r):undefined,employment=employmentFrontier(r.roads,centre);
  for(let k=0;k<size;k++){
    if(built[k]||!Number.isFinite(street[k]))continue;
    const x=west+(k%cols+.5)*step,z=north+(Math.floor(k/cols)+.5)*step;
    // A workshop can front a local street near the regional road. Completing
    // that street shortens its approach without removing its freight access.
    const p:[number,number]=[x,z],freight=regional(x,z)<120&&
      (!centre||metroBand(centre,p)==="outer"||employment("east-estuary",p));
    uses[k]=freight?3:Number.isFinite(rail[k])?2:1;
  }
  // Small isolated fragments cannot form a usable development block.
  const visited=new Uint8Array(size),hectares=[0,0,0];
  for(let k=0;k<size;k++){
    if(!uses[k]||visited[k])continue;
    const queue=[k],use=uses[k];visited[k]=1;
    for(let head=0;head<queue.length;head++){
      const n=queue[head];
      for(const next of [n%cols?n-1:-1,n%cols<cols-1?n+1:-1,n-cols,n+cols]){
        if(uses[next]===use&&!visited[next]){queue.push(next);visited[next]=1;}
      }
    }
    if(queue.length<8){for(const n of queue)uses[n]=0;}
    else hectares[use-1]+=queue.length*step*step/10000;
  }
  return {west,north,step,cols,rows,uses,hectares};
}
export function growthUseAt(plan:GrowthPlan|undefined,x:number,z:number){
  if(!plan)return 0;
  const gx=(x-plan.west)/plan.step-.5,gz=(z-plan.north)/plan.step-.5;
  if(gx<0||gz<0||gx>plan.cols-1||gz>plan.rows-1||plan.cols<2||plan.rows<2)return 0;
  const col=Math.min(Math.floor(gx),plan.cols-2),row=Math.min(Math.floor(gz),plan.rows-2),i=col+row*plan.cols;
  const u=gx-col,v=gz-row;
  const values=[plan.uses[i],plan.uses[i+1],plan.uses[i+1+plan.cols],plan.uses[i+plan.cols]];
  // growthDrawing clips each quarter-triangle at 50% use coverage. Use its
  // same interpolated boundary for taps, including the gap between three uses.
  const weights=[Math.max(0,1-u-v),Math.max(0,u-v),Math.max(0,u+v-1),Math.max(0,v-u)];
  const centre=2*Math.min(u,v,1-u,1-v);
  for(let use=growthUses.length;use>0;use--){
    let fraction=0;
    for(let k=0;k<4;k++)if(values[k]===use)fraction+=weights[k]+centre*.25;
    if(fraction>=.5)return use;
  }
  return 0;
}
