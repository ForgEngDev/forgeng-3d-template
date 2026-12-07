import {inside} from "./math.ts";
import type {WorldBuildingPart,XZ} from "./contracts.ts";

export interface WalkPatch {polygon:XZ[]; x:number; z:number; h:number; gx:number; gz:number}
const cellSize=24;
export interface CityWalkGrid {patches:Float64Array; cells:Map<string,number[]>; surveyed?:CityWalkGrid; guards?:WorldBuildingPart[]}

/** Keep the worker's exact curb/ramp planes without rebuilding the street mesh on entry. */
export function packCityWalk(patches:WalkPatch[]):CityWalkGrid {
  const data=new Float64Array(patches.reduce((n,p)=>n+6+p.polygon.length*2,0));
  const cells=new Map<string,number[]>();
  let at=0;
  for(const p of patches){
    const start=at;
    data.set([p.polygon.length,p.x,p.z,p.h,p.gx,p.gz],at);
    at+=6;
    let west=Infinity,east=-Infinity,north=Infinity,south=-Infinity;
    for(const [x,z] of p.polygon){
      data[at++]=x;data[at++]=z;
      west=Math.min(west,x);east=Math.max(east,x);north=Math.min(north,z);south=Math.max(south,z);
    }
    for(let iz=Math.floor(north/cellSize);iz<=Math.floor(south/cellSize);iz++)
      for(let ix=Math.floor(west/cellSize);ix<=Math.floor(east/cellSize);ix++){
        const key=ix+","+iz,bucket=cells.get(key);
        if(bucket)bucket.push(start);else cells.set(key,[start]);
      }
  }
  return {patches:data,cells};
}

export function walkFromGrid({patches,cells}:CityWalkGrid,includeSeams=false,cacheSize=1){
  type Patch = {offset:number;polygon:XZ[];west:number;east:number;north:number;south:number};
  const cache=new Map<string,Patch[]>();
  return (x:number,z:number,referenceHeight?:number)=>{
    const key=Math.floor(x/cellSize)+","+Math.floor(z/cellSize);
    let near=cache.get(key);
    if(!near){
      near=(cells.get(key)??[]).map(offset=>{
        const polygon:XZ[]=[];
        for(let i=0;i<patches[offset];i++){
          const j=offset+6+i*2;polygon.push([patches[j],patches[j+1]]);
        }
        return {offset,polygon,
          west:Math.min(...polygon.map(p=>p[0])),east:Math.max(...polygon.map(p=>p[0])),
          north:Math.min(...polygon.map(p=>p[1])),south:Math.max(...polygon.map(p=>p[1]))};
      });
      if(cache.size>=cacheSize)cache.delete(cache.keys().next().value!);
      cache.set(key,near);
    }
    let closest=0,distance=Infinity;
    const epsilon=1e-7;
    for(const {offset:i,polygon,west,east,north,south} of near){
      if(x<west-epsilon||x>east+epsilon||z<north-epsilon||z>south+epsilon)continue;
      // A point on two terrace triangles must still have a floor even if
      // both ray tests round it just outside their shared edge.
      if(!inside([x,z],polygon)&&!(includeSeams&&polygon.some(([ax,az],index)=>{
        const [bx,bz]=polygon[(index+1)%polygon.length],dx=bx-ax,dz=bz-az;
        return x>=Math.min(ax,bx)-epsilon&&x<=Math.max(ax,bx)+epsilon&&
          z>=Math.min(az,bz)-epsilon&&z<=Math.max(az,bz)+epsilon&&
          Math.abs((x-ax)*dz-(z-az)*dx)<=epsilon*Math.hypot(dx,dz);
      })))continue;
      const height=patches[i+3]+(x-patches[i+1])*patches[i+4]+(z-patches[i+2])*patches[i+5];
      if(referenceHeight===undefined)return height;
      const delta=Math.abs(referenceHeight-height);
      if(delta<distance){distance=delta;closest=height;}
    }
    return closest;
  };
}
