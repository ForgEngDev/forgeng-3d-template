import type {V3,XZ} from "./contracts.ts";
import type {WalkPatch} from "./cityWalkGrid.ts";

const cell=8;
const height=(p:WalkPatch,x:number,z:number)=>p.h+(x-p.x)*p.gx+(z-p.z)*p.gz;

/** Index the same polygons as the visible paving, including the soil in each tree pit. */
export function pavingContacts(patches:WalkPatch[]){
  const cells=new Map<string,number[]>();
  const index=patches.map((patch,i)=>{
    const points=patch.polygon;
    const west=Math.min(...points.map(p=>p[0])),east=Math.max(...points.map(p=>p[0]));
    const north=Math.min(...points.map(p=>p[1])),south=Math.max(...points.map(p=>p[1]));
    const sign=Math.sign(points.reduce((sum,[x,z],k)=>{
      const [u,v]=points[(k+1)%points.length];return sum+(x-west)*(v-north)-(z-north)*(u-west);
    },0));
    const edges=points.map(([x,z],k)=>{
      const [u,v]=points[(k+1)%points.length];return {x,z,nx:(v-z)*sign,nz:(x-u)*sign};
    });
    for(let j=Math.floor(north/cell);j<=Math.floor(south/cell);j++)for(let k=Math.floor(west/cell);k<=Math.floor(east/cell);k++){
      const key=k+","+j,bucket=cells.get(key);
      if(bucket)bucket.push(i);else cells.set(key,[i]);
    }
    return {patch,west,east,north,south,edges};
  });
  return (a:V3,b:V3,outward:XZ,owner:WalkPatch)=>{
    const dx=b[0]-a[0],dz=b[2]-a[2];
    const x=a[0]+outward[0]*.002,z=a[2]+outward[1]*.002;
    const west=Math.min(x,x+dx),east=Math.max(x,x+dx),north=Math.min(z,z+dz),south=Math.max(z,z+dz);
    const hits=new Set<number>();
    for(let j=Math.floor(north/cell);j<=Math.floor(south/cell);j++)for(let k=Math.floor(west/cell);k<=Math.floor(east/cell);k++)
      for(const i of cells.get(k+","+j)??[])hits.add(i);
    const intervals:{patch:WalkPatch;lo:number;hi:number}[]=[];
    for(const i of hits){
      const p=index[i];
      if(p.patch===owner||p.west>east||p.east<west||p.north>south||p.south<north)continue;
      let lo=0,hi=1;
      for(const edge of p.edges){
        const start=(x-edge.x)*edge.nx+(z-edge.z)*edge.nz;
        const delta=dx*edge.nx+dz*edge.nz;
        if(Math.abs(delta)<1e-10){if(start>1e-10){hi=-1;break;}continue;}
        const t=-start/delta;
        if(delta>0)hi=Math.min(hi,t);else lo=Math.max(lo,t);
        if(hi-lo<1e-7)break;
      }
      if(hi-lo>=1e-7)intervals.push({patch:p.patch,lo,hi});
    }
    const cuts=[0,1,...intervals.flatMap(({lo,hi})=>[lo,hi])].sort((a,b)=>a-b)
      .filter((u,i,all)=>!i||u-all[i-1]>1e-7);
    return cuts.slice(1).map((hi,i)=>{
      const lo=cuts[i],mid=(lo+hi)/2,atX=a[0]+dx*mid,atZ=a[2]+dz*mid;
      const top=height(owner,atX,atZ);
      let adjoining:WalkPatch|undefined,closest=Infinity;
      for(const span of intervals){
        if(mid<span.lo||mid>span.hi)continue;
        const delta=Math.abs(height(span.patch,atX,atZ)-top);
        if(delta<closest){adjoining=span.patch;closest=delta;}
      }
      return {lo,hi,adjoining};
    });
  };
}
