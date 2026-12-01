import type {V3,World} from "./contracts.ts";
import {airportClearance} from "./islandAir.ts";
import type {Terrain} from "./terrain.ts";

const run=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const key=(p:V3)=>p.join(",");
const towards=(p:V3,q:V3,t:number):V3=>[p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1]),p[2]+t*(q[2]-p[2])];

/** Round the original survey's change of heading and grade inside the
 * acquired road corridor. Bridge bearings and every network tie stay fixed. */
export function refineLocalRoads(world:World,terrain:Terrain){
  const region=world.region;if(!region)return;
  const roads=region.roads.filter(r=>r.id.startsWith("island-link-")&&!r.motorway);
  const works=world.earthworks.filter(e=>e.kind==="road"&&!e.cutOnly&&e.id.startsWith("island-link-"));
  const formed=new Set(works.flatMap(e=>e.points.map(key)));
  const fixed=new Set(region.roads.flatMap(r=>[key(r.points[0]),key(r.points.at(-1)!)]));
  for(const e of works){fixed.add(key(e.points[0]));fixed.add(key(e.points.at(-1)!));}
  const changes=new Map<string,V3[]>();
  for(const road of roads){
    const source=road.points,spans=[...road.bridges??[],...road.tunnels??[]];
    const result:V3[]=[source[0]],indices=[0];
    let changed=false;
    for(let i=1;i<source.length-1;i++){
      const a=source[i-1],p=source[i],b=source[i+1],id=key(p);
      const incoming=run(a,p),outgoing=run(p,b);
      let arc:V3[]|undefined;
      if(formed.has(id)&&!fixed.has(id)&&Math.min(incoming,outgoing)>1&&
        !spans.some(([start,end])=>i>=start-1&&i<=end+1)){
        const cosine=((p[0]-a[0])*(b[0]-p[0])+(p[2]-a[2])*(b[2]-p[2]))/(incoming*outgoing);
        const gradeIn=(p[1]-a[1])/incoming,gradeOut=(b[1]-p[1])/outgoing;
        if(cosine<.999 || Math.abs(gradeIn-gradeOut)>.008){
          const trim=Math.min(16,.45*incoming,.45*outgoing,road.width/Math.max(.01,Math.sqrt(2-2*Math.min(1,cosine))));
          const left=towards(p,a,trim/incoming),right=towards(p,b,trim/outgoing);
          const steps=Math.max(4,2*Math.ceil(Math.acos(Math.max(-1,Math.min(1,cosine)))/.20));
          const curve=[left];
          for(let j=1;j<=steps;j++){
            const t=j/steps;
            curve.push(towards(towards(left,p,t),towards(p,right,t),t));
          }
          const limit=Math.min(.079,world.settings.maxRoadGrade);
          if(curve.every((q,j)=>q[1]>terrain.waterLevel(q[0],q[2])+.5&&
            !airportClearance(region.airports?.airports??[],q[0],q[2],road.width/2)&&
            (!j||Math.abs(q[1]-curve[j-1][1])<=limit*run(q,curve[j-1])+1e-7)))arc=curve;
        }
      }
      if(arc){indices.push(result.length+(arc.length>>1));result.push(...arc);changes.set(id,arc);changed=true;}
      else{indices.push(result.length);result.push(p);}
    }
    if(!changed)continue;
    indices.push(result.length);result.push(source.at(-1)!);
    const remap=([a,b]:[number,number]):[number,number]=>[indices[a],indices[b]];
    road.bridges=road.bridges?.map(remap);road.tunnels=road.tunnels?.map(remap);
    road.points=result;
    road.maxGrade=result.slice(1).reduce((g,p,i)=>Math.max(g,Math.abs(p[1]-result[i][1])/Math.max(.001,run(p,result[i]))),0);
  }
  // The visible road, terrain grading, driving and signs all use this survey.
  for(const e of works)e.points=e.points.flatMap(p=>changes.get(key(p))??[p]);
}
