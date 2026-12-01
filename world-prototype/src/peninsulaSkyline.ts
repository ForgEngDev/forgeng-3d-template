import type {V3} from "./contracts.ts";
import type {DistrictBlock} from "./peninsulaDistrictSurvey.ts";
import type {IslandAirport} from "./islandAir.ts";

export interface TowerGroup {
  floors:number;
  twins?:{built:boolean};
}

/** Establish walkable clusters on the lowland and south-shore collectors.
 * Adjoining blocks have to share a real street edge.
 * Access to a station and a reasonably level site break ties between groups. */
export function quarterSkyline(blocks:DistrictBlock[],stations:V3[],canFit:(b:DistrictBlock)=>boolean=()=>true){
  const skyline=new Map<DistrictBlock,TowerGroup>();
  for(const district of [3,4]){
    const candidates=blocks.filter(b=>b.district===district && b.streets.some(s=>s.width>=10) && canFit(b));
    const neighbors=new Map<string,DistrictBlock[]>();
    for(const block of candidates)for(const road of block.streets){
      const list=neighbors.get(road.id)??[];list.push(block);neighbors.set(road.id,list);
    }
    let best:DistrictBlock[]=[];
    let bestScore=-Infinity;
    for(const anchor of candidates){
      const group=[anchor],seen=new Set(group);
      for(let i=0;i<group.length;i++)for(const road of group[i].streets)for(const next of neighbors.get(road.id)??[]){
        if(seen.has(next)||Math.hypot(next.center[0]-anchor.center[0],next.center[1]-anchor.center[1])>190)continue;
        seen.add(next);group.push(next);
      }
      if(group.length<2)continue;
      const [x,z]=anchor.center,levels=anchor.corners.map(c=>c.point[1]);
      const station=Math.min(1800,...stations.map(p=>Math.hypot(x-p[0],z-p[2])));
      const score=Math.min(7,group.length)*90 + Math.max(...anchor.streets.map(r=>r.width))*3
        -(Math.max(...levels)-Math.min(...levels))*7-station*.09;
      if(score>bestScore){bestScore=score;best=group;}
    }
    const heights=district===3?[32,24,22,18,18,15,15]:[24,22,22,18,18,15];
    best.slice(0,heights.length).forEach((b,i)=>skyline.set(b,{floors:heights[i]}));
  }
  return skyline;
}

// Reserve the low approach to both ends of the game's airstrips. Expand the
// corridor by the block radius so a tower cannot sit at the near parcel edge.
export function clearTowerApproaches(block:DistrictBlock,airports:IslandAirport[]){
  const radius=Math.max(...block.corners.map(n=>Math.hypot(n.point[0]-block.center[0],n.point[2]-block.center[1])));
  return airports.every(a=>{
    const dx=block.center[0]-a.center[0],dz=block.center[1]-a.center[2],c=Math.cos(a.yaw),s=Math.sin(a.yaw);
    const beyond=Math.abs(dx*c-dz*s)-a.length/2;
    const across=Math.abs(dx*s+dz*c);
    return beyond>1250+radius || across>a.width/2+65+Math.max(0,beyond)*.11+radius;
  });
}
