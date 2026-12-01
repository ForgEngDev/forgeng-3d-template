import type {Road,V3} from "./contracts.ts";
import {segment} from "./math.ts";

/** Test the plant's whole envelope against the road and the space occupied
 * by traffic. The hill over a tunnel and the ground under a tall viaduct
 * remain available when the plant stays entirely on that level. */
export function motorwayPlanting(roads:Road[]){
  type Edge={a:V3;b:V3;half:number;bridge:boolean;tunnel:boolean};
  const cells=new Map<string,Edge[]>(),cellSize=64;
  for(const road of roads){
    const main=!!road.motorway;
    if(!main&&!road.id?.startsWith("ring-ramp"))continue;
    // Includes the auxiliary lane, its hard shoulder and gravel verge.
    const half=road.width/2+(main?3.2+1.55:1.6),reach=half+18;
    for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i];
      const edge={a,b,half,bridge:!!road.bridges?.some(([lo,hi])=>i>lo&&i<=hi),
        tunnel:!!road.tunnels?.some(([lo,hi])=>i>lo&&i<=hi)};
      for(let j=Math.floor((Math.min(a[2],b[2])-reach)/cellSize);j<=Math.floor((Math.max(a[2],b[2])+reach)/cellSize);j++)
        for(let k=Math.floor((Math.min(a[0],b[0])-reach)/cellSize);k<=Math.floor((Math.max(a[0],b[0])+reach)/cellSize);k++){
          const key=k+","+j,bucket=cells.get(key);
          if(bucket)bucket.push(edge);else cells.set(key,[edge]);
        }
    }
  }
  return (x:number,z:number,root:number,height:number,radius:number)=>{
    const nearby=cells.get(Math.floor(x/cellSize)+","+Math.floor(z/cellSize));
    if(!nearby)return true;
    for(const edge of nearby){
      const s=segment(x,z,edge.a,edge.b);
      if(s.distance>edge.half+radius)continue;
      if(edge.tunnel&&root>s.height+7.6)continue;
      if(edge.bridge&&root+height<s.height-1.8)continue;
      return false;
    }
    return true;
  };
}
