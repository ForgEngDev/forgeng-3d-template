import type { Rect } from "./buildingData.ts";

export interface YardLayout { slabs: Rect[]; patio: Rect; livingPatio?: Rect; bounds: Rect }
/** A one-metre apron and a three-metre patio outside the entrance facade. */
export function yardLayout(width:number,depth:number,hallAxis:number,livingWidth?:number):YardLayout {
  const half=175, apron=1000;
  const patio={x0:width+half,x1:width+half+3000,z0:hallAxis-half,z1:depth+half};
  const livingPatio=livingWidth?{x0:-half,x1:livingWidth+half,z0:depth+half,z1:depth+half+3000}:undefined;
  const ringFront=depth+half+apron;
  const bounds={x0:-half-apron,x1:patio.x1,z0:-half-apron,z1:livingPatio?.z1??ringFront};
  const xs=[...new Set([bounds.x0,-half,width+half,width+half+apron,patio.x1,...(livingPatio?[livingPatio.x1]:[])])].sort((a,b)=>a-b);
  const zs=[...new Set([bounds.z0,-half,patio.z0,depth+half,ringFront,bounds.z1])].sort((a,b)=>a-b);
  const slabs:Rect[]=[];
  for(let i=0;i<xs.length-1;i++) for(let j=0;j<zs.length-1;j++) {
    const x=(xs[i]+xs[i+1])/2,z=(zs[j]+zs[j+1])/2;
    const inHouse=x>-half&&x<width+half&&z>-half&&z<depth+half;
    const inRing=x<width+half+apron&&z<ringFront;
    const inPatio=x>patio.x0&&x<patio.x1&&z>patio.z0&&z<patio.z1;
    const inLiving=livingPatio&&x>livingPatio.x0&&x<livingPatio.x1&&z>livingPatio.z0&&z<livingPatio.z1;
    if(!inHouse&&(inRing||inPatio||inLiving)) slabs.push({x0:xs[i],x1:xs[i+1],z0:zs[j],z1:zs[j+1]});
  }
  return {slabs,patio,livingPatio,bounds};
}
