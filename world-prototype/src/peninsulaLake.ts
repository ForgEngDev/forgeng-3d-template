import type {V3,XZ} from "./contracts.ts";
import {inside} from "./math.ts";
import type {Terrain} from "./terrain.ts";

export interface LakeReserve {shore:XZ[];boundary:XZ[];focus:V3;bounds:[number,number,number,number]}

/** Find an enclosed water body in the southern catchment on this terrain.
 * Components touching the survey edge belong to the sea or the estuary. */
export function surveyPeninsulaLake(t:Terrain):LakeReserve|undefined{
  const west=2700,north=900,step=30,cols=152,rows=118;
  const wet=new Uint8Array(cols*rows);
  const water=(x:number,z:number)=>t.base(x,z)<=t.waterLevel(x,z);
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++)wet[j*cols+i]=Number(water(west+i*step,north+j*step));
  let basin:number[]=[];
  for(let start=0;start<wet.length;start++){
    if(!wet[start])continue;
    const queue=[start];wet[start]=0;let open=false;
    for(let k=0;k<queue.length;k++){
      const q=queue[k],i=q%cols,j=Math.floor(q/cols);
      if(i===0||j===0||i===cols-1||j===rows-1)open=true;
      for(const n of [i>0?q-1:-1,i<cols-1?q+1:-1,q-cols,q+cols]){
        if(wet[n]){queue.push(n);wet[n]=0;}
      }
    }
    if(!open&&queue.length>=14&&queue.length>basin.length)basin=queue;
  }
  if(!basin.length)return;
  const u=basin.reduce((s,k)=>s+k%cols,0)/basin.length,v=basin.reduce((s,k)=>s+Math.floor(k/cols),0)/basin.length;
  const closest=basin.reduce((a,b)=>Math.hypot(a%cols-u,Math.floor(a/cols)-v)<Math.hypot(b%cols-u,Math.floor(b/cols)-v)?a:b);
  const cx=west+(closest%cols)*step,cz=north+Math.floor(closest/cols)*step;
  const shore:XZ[]=[],boundary:XZ[]=[];
  for(let k=0;k<64;k++){
    const angle=k*2*Math.PI/64,dx=Math.cos(angle),dz=Math.sin(angle);
    let hi=10;
    while(hi<1800&&water(cx+dx*hi,cz+dz*hi))hi+=10;
    let lo=hi-10;
    for(let iter=0;iter<7;iter++){
      const mid=(lo+hi)/2;
      if(water(cx+dx*mid,cz+dz*mid))lo=mid;else hi=mid;
    }
    shore.push([cx+dx*hi,cz+dz*hi]);
    // Reserve at least the first 55 m. Include low wet ground until the
    // first dry terrace, so the landward edge follows the shore topography.
    let back=hi+55;
    while(back<hi+130&&t.base(cx+dx*back,cz+dz*back)<t.waterLevel(cx,cz)+4)back+=5;
    boundary.push([cx+dx*back,cz+dz*back]);
  }
  const xs=boundary.map(p=>p[0]),zs=boundary.map(p=>p[1]);
  return {shore,boundary,focus:[cx,t.waterLevel(cx,cz),cz],bounds:[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)]};
}
export function lakeReserveAt(reserve:LakeReserve|undefined,x:number,z:number){
  if(!reserve)return false;
  const [w,n,e,s]=reserve.bounds;return x>=w&&x<=e&&z>=n&&z<=s&&inside([x,z],reserve.boundary);
}
